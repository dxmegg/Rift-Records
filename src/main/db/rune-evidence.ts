import { db } from "../db";
import { ARENA_QUEUE_IDS, MAYHEM_QUEUE_IDS, NO_STATS_QUEUE_IDS } from "../../shared/queues";
import { realPuuid, unpackRaw } from "./payload-parse";

export const RUNE_EVIDENCE_SQL = `
  CREATE TABLE IF NOT EXISTS match_participant_runes (
    game_id INTEGER NOT NULL REFERENCES games(game_id) ON DELETE CASCADE,
    participant_id INTEGER NOT NULL,
    puuid TEXT,
    evidence TEXT NOT NULL,
    PRIMARY KEY (game_id, participant_id)
  ) WITHOUT ROWID;
`;

const EXCLUDED = [...NO_STATS_QUEUE_IDS, ...MAYHEM_QUEUE_IDS, ...ARENA_QUEUE_IDS];
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const id = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
const count = (value: unknown) => (value === 0 ? 0 : id(value));

export type RuneEvidence = {
  rune0?: number;
  rune1?: number;
  rune2?: number;
  rune3?: number;
  rune4?: number;
  rune5?: number;
  primaryStyle?: number;
  secondaryStyle?: number;
  shard0?: number;
  shard1?: number;
  shard2?: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  win?: boolean;
  championId?: number;
};

function extract(participant: Record<string, unknown>): RuneEvidence {
  const stats = record(participant.stats ?? participant);
  const perks = record(participant.perks ?? stats.perks);
  const [primary, secondary] = array(perks.styles).map(record);
  const perkAt = (style: Record<string, unknown> | undefined, slot: number) =>
    id(record(array(style?.selections)[slot]).perk);
  const shards = record(perks.statPerks);
  return {
    rune0: perkAt(primary, 0) ?? id(stats.perk0),
    rune1: perkAt(primary, 1) ?? id(stats.perk1),
    rune2: perkAt(primary, 2) ?? id(stats.perk2),
    rune3: perkAt(primary, 3) ?? id(stats.perk3),
    rune4: perkAt(secondary, 0) ?? id(stats.perk4),
    rune5: perkAt(secondary, 1) ?? id(stats.perk5),
    primaryStyle: id(primary?.style) ?? id(stats.perkPrimaryStyle),
    secondaryStyle: id(secondary?.style) ?? id(stats.perkSubStyle),
    shard0: id(shards.offense) ?? id(stats.statPerk0),
    shard1: id(shards.flex) ?? id(stats.statPerk1),
    shard2: id(shards.defense) ?? id(stats.statPerk2),
    kills: count(stats.kills),
    deaths: count(stats.deaths),
    assists: count(stats.assists),
    win:
      typeof stats.win === "boolean"
        ? stats.win
        : stats.win === 1
          ? true
          : stats.win === 0
            ? false
            : undefined,
    championId: id(participant.championId),
  };
}

export function writeRuneEvidence(
  gameId: number,
  queueId: number | null,
  payload: unknown,
  summary = false,
): number {
  if (queueId == null || EXCLUDED.includes(queueId)) return 0;
  const root = record(payload);
  const game = record(root.info ?? root);
  if (summary && game.gameId != null && Number(game.gameId) !== gameId) return 0;
  const identities = new Map(
    array(game.participantIdentities).map((value, index) => {
      const identity = record(value);
      return [id(identity.participantId) ?? index + 1, realPuuid(record(identity.player).puuid)];
    }),
  );
  const participants = array(game.participants);
  if (!participants.length) return 0;

  const save = db.prepare(`
    INSERT INTO match_participant_runes (game_id, participant_id, puuid, evidence)
    SELECT @gameId, @participantId, @puuid, @evidence
    WHERE NOT @summary OR EXISTS (
      SELECT 1 FROM match_participants mp
      WHERE mp.game_id = @gameId AND mp.participant_id = @participantId AND mp.puuid = @puuid
    )
    ON CONFLICT (game_id, participant_id) DO UPDATE SET
      puuid = excluded.puuid,
      evidence = CASE WHEN match_participant_runes.puuid = excluded.puuid
        THEN json_patch(excluded.evidence, match_participant_runes.evidence) ELSE excluded.evidence END
    WHERE match_participant_runes.puuid IS NOT excluded.puuid
      OR match_participant_runes.evidence != json_patch(excluded.evidence, match_participant_runes.evidence)
  `);
  let changed = 0;
  for (const [index, raw] of participants.entries()) {
    const participant = record(raw);
    const participantId = id(participant.participantId) ?? index + 1;
    const puuid = realPuuid(participant.puuid) ?? identities.get(participantId) ?? null;
    if (!puuid) continue;
    const evidence = JSON.stringify(extract(participant));
    if (evidence === "{}") continue;
    changed += save.run({
      gameId,
      participantId,
      puuid,
      evidence,
      summary: Number(summary),
    }).changes;
  }
  return changed;
}

export function applyRuneSummary(gameId: number, summary: unknown): number {
  const queue = db
    .prepare("SELECT queue_id FROM games WHERE game_id = ? LIMIT 1")
    .pluck()
    .get(gameId);
  if (typeof queue !== "number") return 0;
  return db.transaction(() => writeRuneEvidence(gameId, queue, summary, true))();
}

export async function backfillRuneEvidence(onProgress?: (text: string) => void): Promise<void> {
  const pageSize = 32;
  const games = db.prepare(`
    SELECT game_id, queue_id, raw_gz FROM games
    WHERE game_id > ? AND source != 'search-import'
      AND queue_id NOT IN (${EXCLUDED.join(", ")})
    ORDER BY game_id LIMIT ${pageSize}
  `);
  const summary = db
    .prepare(`
    SELECT payload FROM post_game_data WHERE game_id = ? AND kind = 'sgp_summary'
    ORDER BY recorded_at DESC LIMIT 1
  `)
    .pluck();
  const fill = db.transaction(
    (rows: { game_id: number; queue_id: number; raw_gz: Buffer | null }[]) => {
      for (const { game_id, queue_id, raw_gz } of rows) {
        writeRuneEvidence(game_id, queue_id, unpackRaw(raw_gz));
        const storedSummary = summary.get(game_id);
        if (Buffer.isBuffer(storedSummary))
          writeRuneEvidence(game_id, queue_id, unpackRaw(storedSummary), true);
      }
    },
  );
  let cursor = Number.MIN_SAFE_INTEGER;
  let done = 0;
  for (;;) {
    const rows = games.all(cursor) as Parameters<typeof fill>[0];
    if (!rows.length) break;
    fill(rows);
    done += rows.length;
    cursor = rows[rows.length - 1].game_id;
    onProgress?.(`Preparing rune history · ${done} matches`);
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}
