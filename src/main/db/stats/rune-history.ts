import { db } from "../../db";
import { ARENA_QUEUE_IDS, MAYHEM_QUEUE_IDS } from "../../../shared/queues";
import type { RuneHistoryGame, RuneHistorySetup } from "../../../shared/rune-history";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
import { applyQueueFilter, EXCLUDED_STATS_SQL } from "../filters";
import type { RuneEvidence } from "../rune-evidence";

type StoredGame = {
  game_id: number;
  game_creation: number;
  queue_id: number;
  game_version: string | null;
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
  evidence: string | null;
};

const BATCH_SIZE = 256;
const AUGMENT_QUEUES = [...MAYHEM_QUEUE_IDS, ...ARENA_QUEUE_IDS].join(", ");

function id(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function readSetup(candidate: Candidate, evidence: RuneEvidence): RuneHistorySetup {
  return {
    primaryStyle: evidence.primaryStyle ?? id(candidate.primary_style),
    secondaryStyle: evidence.secondaryStyle ?? id(candidate.secondary_style),
    runes: [
      evidence.rune0 ?? id(candidate.rune0),
      evidence.rune1 ?? id(candidate.rune1),
      evidence.rune2 ?? id(candidate.rune2),
      evidence.rune3 ?? id(candidate.rune3),
      evidence.rune4 ?? id(candidate.rune4),
      evidence.rune5 ?? id(candidate.rune5),
    ],
    shards: [evidence.shard0 ?? null, evidence.shard1 ?? null, evidence.shard2 ?? null],
  };
}

function resolveParticipants(game: StoredGame, candidates: Candidate[]): RuneHistoryGame[] {
  const participants = new Map<string, { score: number; row: RuneHistoryGame }>();
  for (const candidate of candidates) {
    const evidence = candidate.evidence ? (JSON.parse(candidate.evidence) as RuneEvidence) : {};
    const setup = readSetup(candidate, evidence);
    const score =
      new Set(setup.runes.filter((rune) => rune !== null)).size * 6 +
      Number(setup.primaryStyle !== null) +
      Number(setup.secondaryStyle !== null) +
      setup.shards.filter((shard) => shard !== null).length;
    if (score <= (participants.get(candidate.puuid)?.score ?? -1)) continue;

    participants.set(candidate.puuid, {
      score,
      row: {
        gameId: game.game_id,
        playedAt: id(game.game_creation),
        queue: game.queue_id,
        patch: game.game_version || null,
        account: candidate.puuid,
        championId: id(candidate.champion_id) ?? evidence.championId ?? null,
        win: evidence.win ?? null,
        kills: evidence.kills ?? null,
        deaths: evidence.deaths ?? null,
        assists: evidence.assists ?? null,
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
    // Both queries are bounded by match, so one game cannot be split across batches.
    const games = db.prepare(`
      SELECT g.game_id, g.game_creation, g.queue_id, g.game_version
      FROM games g
      WHERE g.game_id > ? AND ${where.join(" AND ")}
        AND EXISTS (SELECT 1 ${candidatesForGame} LIMIT 1)
      ORDER BY g.game_id
      LIMIT ${BATCH_SIZE}`);
    const candidates = db.prepare(`
      SELECT g.game_id, s.puuid, COALESCE(NULLIF(mp.champion_id, 0), NULLIF(t.champion_id, 0)) AS champion_id,
             mp.primary_style, mp.secondary_style, mp.rune0, mp.rune1, mp.rune2, mp.rune3, mp.rune4, mp.rune5,
             CASE WHEN json_valid(r.evidence) THEN r.evidence END AS evidence
      FROM json_each(?) batch
      JOIN games g ON g.game_id = batch.value
      JOIN visible_summoner s
      LEFT JOIN tracked_game_stats t ON t.game_id = g.game_id AND t.puuid = s.puuid
      LEFT JOIN match_participants mp ON mp.game_id = g.game_id AND mp.puuid = s.puuid
      LEFT JOIN match_participant_runes r ON r.game_id = g.game_id AND r.puuid = s.puuid
        AND r.participant_id = COALESCE(mp.participant_id, (
          SELECT candidate.participant_id FROM match_participant_runes candidate
          WHERE candidate.game_id = g.game_id AND candidate.puuid = s.puuid
          ORDER BY candidate.participant_id LIMIT 1
        ))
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
