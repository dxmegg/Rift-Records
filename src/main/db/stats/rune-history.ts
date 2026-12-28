import { db } from "../../db";
import { ARENA_QUEUE_IDS, MAYHEM_QUEUE_IDS } from "../../../shared/queues";
import type { RuneHistoryGame, RuneHistorySetup, RuneSlots } from "../../../shared/rune-history";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
import { applyQueueFilter, EXCLUDED_STATS_SQL } from "../filters";
import { unpackRaw } from "../payload-parse";

type StoredGame = {
  game_id: number;
  game_creation: number;
  queue_id: number;
  game_version: string | null;
  raw_gz: Buffer | null;
};

type Candidate = {
  game_id: number;
  puuid: string;
  champion_id: number | null;
  primary_style: number | null;
  secondary_style: number | null;
  rune0: number | null;
  rune1: number | null;
  rune2: number | null;
  rune3: number | null;
  rune4: number | null;
  rune5: number | null;
};

type RawStats = Record<string, unknown> & {
  perks?: {
    styles?: { style?: unknown; selections?: { perk?: unknown }[] }[];
    statPerks?: { offense?: unknown; flex?: unknown; defense?: unknown };
  };
};
type RawParticipant = RawStats & { puuid?: string; participantId?: number; stats?: RawStats };
type RawRoster = {
  participants?: RawParticipant[];
  participantIdentities?: { participantId?: number; player?: { puuid?: string } }[];
};

const BATCH_SIZE = 256;
const AUGMENT_QUEUES = [...MAYHEM_QUEUE_IDS, ...ARENA_QUEUE_IDS].join(", ");

function id(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function count(value: unknown): number | null {
  return value === 0 ? 0 : id(value);
}

function readSetup(candidate: Candidate, raw?: RawParticipant): RuneHistorySetup {
  const stats = raw?.stats ?? raw;
  const perks = raw?.perks ?? stats?.perks;
  const styles = Array.isArray(perks?.styles) ? perks.styles : [];
  const primary = styles[0];
  const secondary = styles[1];
  const perkAt = (style: typeof primary, slot: number) =>
    Array.isArray(style?.selections) ? id(style.selections[slot]?.perk) : null;
  const stored: RuneSlots = [
    id(candidate.rune0),
    id(candidate.rune1),
    id(candidate.rune2),
    id(candidate.rune3),
    id(candidate.rune4),
    id(candidate.rune5),
  ];
  const runes: RuneSlots =
    styles.length > 0
      ? [
          perkAt(primary, 0),
          perkAt(primary, 1),
          perkAt(primary, 2),
          perkAt(primary, 3),
          perkAt(secondary, 0),
          perkAt(secondary, 1),
        ]
      : [
          id(stats?.perk0),
          id(stats?.perk1),
          id(stats?.perk2),
          id(stats?.perk3),
          id(stats?.perk4),
          id(stats?.perk5),
        ];
  const shards = perks?.statPerks;
  return {
    primaryStyle: id(primary?.style) ?? id(stats?.perkPrimaryStyle) ?? id(candidate.primary_style),
    secondaryStyle:
      id(secondary?.style) ?? id(stats?.perkSubStyle) ?? id(candidate.secondary_style),
    runes: runes.some((rune) => rune !== null) ? runes : stored,
    shards: [
      id(shards?.offense ?? stats?.statPerk0),
      id(shards?.flex ?? stats?.statPerk1),
      id(shards?.defense ?? stats?.statPerk2),
    ],
  };
}

function resolveParticipants(game: StoredGame, candidates: Candidate[]): RuneHistoryGame[] {
  if (candidates.length === 0) return [];
  const raw: (RawRoster & { info?: RawRoster }) | null = unpackRaw(game.raw_gz);
  const roster = raw?.info?.participants ?? raw?.participants;
  const identities = raw?.info?.participantIdentities ?? raw?.participantIdentities;
  const byAccount = new Map<string, RawParticipant>();
  if (Array.isArray(roster)) {
    roster.forEach((participant, index) => {
      const participantId = participant?.participantId ?? index + 1;
      const identity = Array.isArray(identities)
        ? identities.find((entry, slot) => (entry?.participantId ?? slot + 1) === participantId)
        : undefined;
      const account = participant?.puuid || identity?.player?.puuid;
      if (account && participant) byAccount.set(account, participant);
    });
  }

  const participants = new Map<string, { score: number; row: RuneHistoryGame }>();
  for (const candidate of candidates) {
    const rawParticipant = byAccount.get(candidate.puuid);
    const setup = readSetup(candidate, rawParticipant);
    const score =
      new Set(setup.runes.filter((rune) => rune !== null)).size * 6 +
      Number(setup.primaryStyle !== null) +
      Number(setup.secondaryStyle !== null) +
      setup.shards.filter((shard) => shard !== null).length;
    if (score <= (participants.get(candidate.puuid)?.score ?? -1)) continue;

    const stats = rawParticipant?.stats ?? rawParticipant;
    participants.set(candidate.puuid, {
      score,
      row: {
        gameId: game.game_id,
        playedAt: id(game.game_creation),
        queue: game.queue_id,
        patch: game.game_version || null,
        account: candidate.puuid,
        championId: id(candidate.champion_id) ?? id(rawParticipant?.championId),
        win:
          typeof stats?.win === "boolean"
            ? stats.win
            : stats?.win === 1
              ? true
              : stats?.win === 0
                ? false
                : null,
        kills: count(stats?.kills),
        deaths: count(stats?.deaths),
        assists: count(stats?.assists),
        setup,
      },
    });
  }
  return [...participants.values()].map(({ row }) => row);
}

export function getRuneHistory(
  queue?: number,
  patch?: string,
  account?: string,
): RuneHistoryGame[] {
  return cachedQuery("getRuneHistory", [queue, patch, account], DEFAULT_TTL_MS, () => {
    const where = [
      "g.is_remake = 0",
      "g.source != 'search-import'",
      `g.queue_id NOT IN (${EXCLUDED_STATS_SQL}, ${AUGMENT_QUEUES})`,
    ];
    const params: (number | string)[] = [];
    if (patch) {
      where.push("g.game_version = ?");
      params.push(patch);
    }
    applyQueueFilter(where, params, queue);
    const accountFilter = account === "all" ? "1" : account ? "s.puuid = ?" : "s.puuid = g.puuid";
    const candidatesForGame = `
      FROM visible_summoner s
      LEFT JOIN tracked_game_stats t ON t.game_id = g.game_id AND t.puuid = s.puuid
      LEFT JOIN match_participants mp ON mp.game_id = g.game_id AND mp.puuid = s.puuid
      WHERE ${accountFilter}
        AND (s.puuid = g.puuid OR t.puuid IS NOT NULL OR mp.puuid IS NOT NULL)`;
    const accountParams = account && account !== "all" ? [account] : [];
    // Raw blobs stay in the reader, in bounded batches. Only matching local participants are read.
    const games = db.prepare(`
      SELECT g.game_id, g.game_creation, g.queue_id, g.game_version, g.raw_gz
      FROM games g
      WHERE g.game_id > ? AND ${where.join(" AND ")}
        AND EXISTS (SELECT 1 ${candidatesForGame} LIMIT 1)
      ORDER BY g.game_id
      LIMIT ${BATCH_SIZE}`);
    const candidates = db.prepare(`
      SELECT g.game_id, s.puuid, COALESCE(NULLIF(mp.champion_id, 0), NULLIF(t.champion_id, 0)) AS champion_id,
             mp.primary_style, mp.secondary_style, mp.rune0, mp.rune1, mp.rune2, mp.rune3, mp.rune4, mp.rune5
      FROM json_each(?) batch
      JOIN games g ON g.game_id = batch.value
      JOIN visible_summoner s
      LEFT JOIN tracked_game_stats t ON t.game_id = g.game_id AND t.puuid = s.puuid
      LEFT JOIN match_participants mp ON mp.game_id = g.game_id AND mp.puuid = s.puuid
      WHERE ${accountFilter}
        AND (s.puuid = g.puuid OR t.puuid IS NOT NULL OR mp.puuid IS NOT NULL)
      ORDER BY g.game_id, s.puuid IS NOT g.puuid, s.puuid, mp.participant_id`);

    return db.transaction(() => {
      const result: RuneHistoryGame[] = [];
      let after = Number.MIN_SAFE_INTEGER;
      for (;;) {
        const batch = games.all(after, ...params, ...accountParams) as StoredGame[];
        if (!batch.length) break;
        const byGame = new Map<number, Candidate[]>();
        const accounts = candidates.all(
          JSON.stringify(batch.map((game) => game.game_id)),
          ...accountParams,
        ) as Candidate[];
        for (const candidate of accounts) {
          const grouped = byGame.get(candidate.game_id) ?? [];
          grouped.push(candidate);
          byGame.set(candidate.game_id, grouped);
        }
        for (const game of batch) {
          result.push(...resolveParticipants(game, byGame.get(game.game_id) ?? []));
        }
        if (batch.length < BATCH_SIZE) break;
        after = batch[batch.length - 1].game_id;
      }
      return result.sort((a, b) => (b.playedAt ?? 0) - (a.playedAt ?? 0) || b.gameId - a.gameId);
    })();
  });
}
