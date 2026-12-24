import { db } from "../db";
import { unpackRaw, writeTeamsAndBans } from "./payloads";
import { alignOwnerPuuids, rebuildParticipantsFromPayloads } from "./schema";
import { backfillScores } from "./scoring";
import { reparsedTimelines } from "./timeline";

// The repair of chosen games from their stored data: players, their augments and challenges,
// teams and bans, the timeline and the scores, rebuilt by the same functions the whole-database
// repairs use. One transaction per call; the repair job calls it in batches.

export type RebuildResult = {
  // Games rebuilt from their stored game or stored timeline
  rebuilt: number;
  timelines: number;
  skipped: Array<{ gameId: number; reason: string }>;
};

const NO_STORED_DATA = "no stored data, download again";

export function rebuildGamesFromRaw(gameIds: readonly number[]): RebuildResult {
  if (gameIds.length === 0) return { rebuilt: 0, timelines: 0, skipped: [] };
  const list = JSON.stringify(gameIds);
  const stored = db
    .prepare(
      `SELECT game_id, raw_gz FROM games
       WHERE game_id IN (SELECT value FROM json_each(?)) AND raw_gz IS NOT NULL`,
    )
    .all(list) as { game_id: number; raw_gz: Buffer }[];
  const withRaw: number[] = [];
  let timelines = 0;
  db.transaction(() => {
    for (const row of stored) {
      const raw = unpackRaw(row.raw_gz);
      // An unreadable copy counts as none: its rows stay as they are
      if (!raw) continue;
      writeTeamsAndBans(row.game_id, raw);
      withRaw.push(row.game_id);
    }
    rebuildParticipantsFromPayloads(withRaw);
    alignOwnerPuuids(withRaw);
    // A stored timeline rebuilds even when the stored game is missing
    timelines = reparsedTimelines(gameIds.length, gameIds);
    backfillScores(withRaw);
  })();
  const usable = new Set(withRaw);
  const withTimeline = new Set(
    (
      db
        .prepare(
          `SELECT game_id FROM match_timeline_status
           WHERE game_id IN (SELECT value FROM json_each(?)) AND raw_gz IS NOT NULL`,
        )
        .all(list) as { game_id: number }[]
    ).map((row) => row.game_id),
  );
  return {
    rebuilt: gameIds.filter((gameId) => usable.has(gameId) || withTimeline.has(gameId)).length,
    timelines,
    skipped: gameIds
      .filter((gameId) => !usable.has(gameId) && !withTimeline.has(gameId))
      .map((gameId) => ({ gameId, reason: NO_STORED_DATA })),
  };
}
