import { db, type GameSource } from "../db";
import type { PlayerScore } from "../../shared/opScore";
import { setSetting } from "./settings";
import { invalidateAllCaches } from "./cache";
import { invalidateDashboardCache } from "./dashboard-cache";
import {
  packRaw,
  challengeRowsFromRaw,
  participantRowsFromRaw,
  TELEMETRY_COLUMNS,
  writeParticipants,
  type RawParticipantRow,
} from "./payloads";
import {
  affectsScoreChallenge,
  backfillScores,
  computeOwnerScore,
  ratingJson,
  detectRemake,
  parsePatch,
  SCORE_EXTRA_COLUMNS,
  type ScoreRow,
} from "./scoring";

// The game's owner among its participant rows. participantRowsFromRaw has
// already folded participantIdentities into each row's puuid, so one lookup
// covers both the LCU and SGP shapes.
export function findOwnerRow(
  rows: RawParticipantRow[],
  puuid: string,
  gameName?: string | null,
  tagLine?: string | null,
  restoreKnownOwner = false,
): RawParticipantRow | null {
  if (puuid) {
    const byPuuid = rows.find((r) => r.puuid === puuid);
    if (byPuuid) return byPuuid;
  }
  if (gameName && tagLine) {
    const targetName = gameName.trim().toLowerCase();
    const targetTag = tagLine.trim().toLowerCase();
    const matches = rows.filter(
      (row) =>
        (row.game_name ?? "").trim().toLowerCase() === targetName &&
        (row.tag_line ?? "").trim().toLowerCase() === targetTag,
    );
    const [match] = matches;
    if (matches.length === 1 && match && (match.puuid === null || restoreKnownOwner)) return match;
  }
  return null;
}

// player_stats and tracked_game_stats share these columns; tracked_game_stats adds the account id
export const OWNER_STAT_COLUMNS = [
  "champion_id",
  "win",
  "kills",
  "deaths",
  "assists",
  "double_kills",
  "triple_kills",
  "quadra_kills",
  "penta_kills",
  "total_damage_dealt",
  "total_damage_taken",
  "gold_earned",
  "total_heal",
  "largest_killing_spree",
  "total_damage_dealt_all",
  "true_damage_dealt",
  "cs",
  "largest_critical_strike",
  "score",
  "score_raw",
  "score_badge",
  "score_breakdown_json",
  "spell1",
  "spell2",
  "item0",
  "item1",
  "item2",
  "item3",
  "item4",
  "item5",
  "item6",
] as const;
type OwnerStatColumn = (typeof OWNER_STAT_COLUMNS)[number];
type OwnerStats = Record<OwnerStatColumn, unknown>;
type StatSource = Record<
  Exclude<
    OwnerStatColumn,
    `item${number}` | "score" | "score_raw" | "score_badge" | "score_breakdown_json"
  >,
  unknown
>;

const STAT_LIST = OWNER_STAT_COLUMNS.join(", ");
const STAT_PARAMS = OWNER_STAT_COLUMNS.map((column) => `@${column}`).join(", ");

// The owner's line as both stats tables store it
function ownerStatsOf(
  owner: StatSource,
  items: readonly unknown[],
  score: PlayerScore | null,
): OwnerStats {
  return {
    champion_id: owner.champion_id,
    win: owner.win,
    kills: owner.kills,
    deaths: owner.deaths,
    assists: owner.assists,
    double_kills: owner.double_kills,
    triple_kills: owner.triple_kills,
    quadra_kills: owner.quadra_kills,
    penta_kills: owner.penta_kills,
    total_damage_dealt: owner.total_damage_dealt,
    total_damage_taken: owner.total_damage_taken,
    gold_earned: owner.gold_earned,
    total_heal: owner.total_heal,
    largest_killing_spree: owner.largest_killing_spree,
    total_damage_dealt_all: owner.total_damage_dealt_all,
    true_damage_dealt: owner.true_damage_dealt,
    cs: owner.cs,
    largest_critical_strike: owner.largest_critical_strike,
    score: score?.score ?? null,
    score_raw: score?.raw ?? null,
    score_badge: score?.badge ?? null,
    score_breakdown_json: ratingJson(score),
    spell1: owner.spell1,
    spell2: owner.spell2,
    item0: items[0],
    item1: items[1],
    item2: items[2],
    item3: items[3],
    item4: items[4],
    item5: items[5],
    item6: items[6],
  };
}

function insertTrackedStatement() {
  return db.prepare(
    `INSERT OR IGNORE INTO tracked_game_stats (game_id, puuid, ${STAT_LIST})
     VALUES (@game_id, @puuid, ${STAT_PARAMS})`,
  );
}

type TrackedOnlyResult = "inserted" | "duplicate" | "no-owner-row";

export function insertTrackedStatsOnly(gameId: number, puuid: string): TrackedOnlyResult {
  // Before the rows are read and scored: Repair asks this of every saved game
  const stored = db.prepare("SELECT 1 FROM tracked_game_stats WHERE game_id = ? AND puuid = ?");
  if (stored.get(gameId, puuid)) return "duplicate";

  const rows = db
    .prepare(`
      SELECT game_id, participant_id, puuid, team_id, champion_id, win,
             kills, deaths, assists,
             double_kills, triple_kills, quadra_kills, penta_kills,
             total_damage_dealt, total_damage_taken, gold_earned, total_heal,
             largest_killing_spree, total_damage_dealt_all,
             largest_critical_strike, spell1, spell2, true_damage_dealt,
             ${SCORE_EXTRA_COLUMNS}
      FROM match_participants
      WHERE game_id = ?
    `)
    .all(gameId) as Array<
    ScoreRow & {
      largest_killing_spree: number;
      total_damage_dealt_all: number;
      true_damage_dealt: number;
      cs: number;
      largest_critical_strike: number;
      spell1: number | null;
      spell2: number | null;
      item0: number | null;
      item1: number | null;
      item2: number | null;
      item3: number | null;
      item4: number | null;
      item5: number | null;
      item6: number | null;
    }
  >;

  const owner = rows.find((r) => r.puuid === puuid);
  if (!owner) return "no-owner-row";

  const gameRow = db.prepare("SELECT is_remake FROM games WHERE game_id = ?").get(gameId) as
    | { is_remake: number }
    | undefined;
  const isRemake = !!gameRow?.is_remake;

  let ownerScore: PlayerScore | null = null;
  if (!isRemake) {
    ownerScore = computeOwnerScore(rows as ScoreRow[], puuid, {
      champion_id: owner.champion_id,
      kills: owner.kills,
      deaths: owner.deaths,
      assists: owner.assists,
    });
  }

  const items = [
    owner.item0,
    owner.item1,
    owner.item2,
    owner.item3,
    owner.item4,
    owner.item5,
    owner.item6,
  ];
  const result = insertTrackedStatement().run({
    game_id: gameId,
    puuid,
    ...ownerStatsOf(owner, items, ownerScore),
  });

  return result.changes > 0 ? "inserted" : "duplicate";
}

export function insertGameFull(...args: Parameters<typeof storeGameFull>): boolean {
  return storeGameFull(...args) === "inserted";
}

export function storeGameFull(
  gameData: any,
  puuid: string,
  source: GameSource,
  foreign = false,
  ownerIdentity?: { gameName: string | null; tagLine: string | null },
  // A batch caller scores the games it added itself, once the rest of their data is in, and
  // records when games last arrived once for the whole batch
  options: { batch?: boolean; restoreKnownOwner?: boolean } = {},
): TrackedOnlyResult {
  // 'search-import' and foreign=true are two views of the same fact: this
  // game was pulled from a searched player's history and must never be
  // treated as locally owned. Keep them in lockstep.
  if ((source === "search-import") !== foreign) {
    throw new Error(`insertGameFull: source ${source} disagrees with foreign=${foreign}`);
  }

  const stored = db.prepare("SELECT source FROM games WHERE game_id = ?").get(gameData.gameId) as
    | { source: GameSource }
    | undefined;
  // A game first stored from a searched player's history takes the full path below, which
  // makes it this account's own
  const adopting = !foreign && stored?.source === "search-import";
  if (stored && !adopting) {
    const fast = insertTrackedStatsOnly(gameData.gameId, puuid);
    if (fast === "no-owner-row") {
      // The games row exists but our participant row does not, which happens
      // when the game was originally imported under a different puuid, or
      // before a repair that changed ownership. Fall through to the normal
      // parse so the newly fetched Riot payload can seed the participant rows
      // and then the tracked row.
      console.log(
        `[insertGameFull] fast path missed owner row for game ${gameData.gameId}, falling back to full parse`,
      );
    } else {
      return fast;
    }
  }

  const rows = participantRowsFromRaw(gameData);
  const owner = findOwnerRow(
    rows,
    puuid,
    ownerIdentity?.gameName,
    ownerIdentity?.tagLine,
    options.restoreKnownOwner,
  );
  if (!owner) return "no-owner-row";

  const isRemake = detectRemake(gameData.gameDuration, rows) ? 1 : 0;

  const gameVersion = parsePatch(gameData.gameVersion);

  const insertGameStmt = db.prepare(`
    INSERT OR IGNORE INTO games (game_id, queue_id, game_mode, game_creation, game_duration, is_remake, puuid, game_version, source, raw_gz)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const adoptGameStmt = db.prepare(
    "UPDATE games SET puuid = ?, source = ? WHERE game_id = ? AND source = 'search-import'",
  );
  const insertStatsStmt = db.prepare(
    `INSERT OR IGNORE INTO player_stats (game_id, ${STAT_LIST}) VALUES (@game_id, ${STAT_PARAMS})`,
  );
  const insertAugmentStmt = db.prepare(`
    INSERT OR IGNORE INTO game_augments (game_id, slot, augment_id) VALUES (?, ?, ?)
  `);
  const insertTrackedStatsStmt = insertTrackedStatement();
  const ownerStats = ownerStatsOf(owner, owner.items, null);
  const participants = {
    is_remake: isRemake,
    queue_id: gameData.queueId,
    game_version: gameVersion,
  };

  const writeAugments = () => {
    for (const aug of owner.augments) {
      insertAugmentStmt.run(gameData.gameId, aug.slot, aug.augment_id);
    }
  };

  const tx = db.transaction(() => {
    const ownerPuuidForGamesRow = foreign ? "" : puuid;
    const inserted =
      !stored &&
      insertGameStmt.run(
        gameData.gameId,
        gameData.queueId,
        gameData.gameMode,
        gameData.gameCreation,
        gameData.gameDuration,
        isRemake,
        ownerPuuidForGamesRow,
        gameVersion,
        source,
        packRaw(gameData),
      ).changes > 0;
    // Shown in Diagnostics: when a match last arrived, not when it was played
    if (inserted && !options.batch) setSetting("last_game_added_at", String(Date.now()));

    if (!inserted) {
      // The game payload is shared, but its owner line is not. A second
      // tracked account must still be retained when this game was seen before.
      // writeParticipants is safe here: it deletes and replaces this game's
      // rows, so the fallback path repairs participant data in the same trip.
      writeParticipants(gameData.gameId, participants, rows, gameData);
      const adopted = adopting && adoptGameStmt.run(puuid, source, gameData.gameId).changes > 0;
      if (adopted) {
        if (!options.batch) setSetting("last_game_added_at", String(Date.now()));
        // The augments stored so far were the searched player's
        db.prepare("DELETE FROM game_augments WHERE game_id = ?").run(gameData.gameId);
        insertStatsStmt.run({ game_id: gameData.gameId, ...ownerStats });
        writeAugments();
      }
      const added = insertTrackedStatsStmt.run({ game_id: gameData.gameId, puuid, ...ownerStats });
      if (!options.batch || !(adopted || added.changes > 0)) backfillScores([gameData.gameId]);
      return adopted || added.changes > 0;
    }

    writeParticipants(gameData.gameId, participants, rows, gameData);
    insertTrackedStatsStmt.run({ game_id: gameData.gameId, puuid, ...ownerStats });
    if (!foreign) insertStatsStmt.run({ game_id: gameData.gameId, ...ownerStats });
    writeAugments();
    if (!options.batch) backfillScores([gameData.gameId]);

    return true;
  });

  const inserted = tx() as boolean;
  // Inside a caller's transaction the rows are not committed yet; that caller invalidates
  if (inserted && !db.inTransaction) invalidateAllCaches();
  return inserted ? "inserted" : "duplicate";
}

export function refreshParticipantTelemetry(gameData: any): number {
  const rows = participantRowsFromRaw(gameData);
  const update = db.prepare(`
    UPDATE match_participants SET
      ${TELEMETRY_COLUMNS.map((c) => `${c} = COALESCE(NULLIF(${c}, 0), @${c}, ${c})`).join(",\n      ")}
    WHERE game_id = @game_id AND participant_id = @participant_id AND
      (${TELEMETRY_COLUMNS.map((c) => `(@${c} IS NOT NULL AND ${c} IS NOT @${c} AND COALESCE(${c}, 0) = 0)`).join(" OR ")})
  `);
  const upsertChallenge = db.prepare(`
    INSERT OR REPLACE INTO match_participant_challenges (
      game_id, participant_id, challenge_key, value
    ) VALUES (?, ?, ?, ?)
  `);
  const savedChallengeValue = db
    .prepare(`
    SELECT value FROM match_participant_challenges
    WHERE game_id = ? AND participant_id = ? AND challenge_key = ?
  `)
    .pluck();

  let updated = 0;
  let scoresChanged = false;
  const tx = db.transaction(() => {
    for (const row of rows) {
      const result = update.run({ ...row, game_id: gameData.gameId });
      updated += result.changes;
    }
    for (const challenge of challengeRowsFromRaw(gameData, gameData.gameId)) {
      if (
        affectsScoreChallenge(challenge.challenge_key) &&
        savedChallengeValue.get(
          challenge.game_id,
          challenge.participant_id,
          challenge.challenge_key,
        ) !== challenge.value
      ) {
        scoresChanged = true;
      }
      upsertChallenge.run(
        challenge.game_id,
        challenge.participant_id,
        challenge.challenge_key,
        challenge.value,
      );
    }
    if (updated > 0 || scoresChanged) backfillScores([gameData.gameId]);
  });
  tx();
  if (updated > 0 || scoresChanged) invalidateDashboardCache();
  return updated;
}

// A game whose owner is correct but whose tracked_game_stats row is missing
// is the shape left behind by a partial LCU payload: the participants table
// gets one row (the owner), player_stats gets one row, and tracked_game_stats
// gets nothing. Repair fixes it, but Repair is O(all games) and rewrites
// every derived row — too heavy to run at every launch for a problem that is
// usually a handful of games. This narrows the work to exactly the missing
// rows so it can run on startup without cost. If the participant row is
// missing, the same-shaped player_stats row is copied instead of skipped.
// The same holds for a second saved account in a game another account stored: the history
// walk already knows the game and never fetches it again.
export function backfillMissingTrackedRows(): number {
  const missing = db
    .prepare(`
      SELECT g.game_id, g.puuid
      FROM games g
      WHERE g.puuid != ''
        AND g.puuid IN (SELECT puuid FROM summoner)
        AND g.source != 'search-import'
        AND NOT EXISTS (
          SELECT 1 FROM tracked_game_stats tgs
          WHERE tgs.game_id = g.game_id AND tgs.puuid = g.puuid
        )
      UNION
      SELECT g.game_id, mp.puuid
      FROM summoner s
      JOIN match_participants mp ON mp.puuid = s.puuid
      JOIN games g ON g.game_id = mp.game_id
      WHERE mp.puuid != g.puuid
        AND g.source != 'search-import'
        AND NOT EXISTS (
          SELECT 1 FROM tracked_game_stats tgs
          WHERE tgs.game_id = g.game_id AND tgs.puuid = mp.puuid
        )
    `)
    .all() as { game_id: number; puuid: string }[];

  if (missing.length === 0) return 0;

  let added = 0;
  const tx = db.transaction(() => {
    for (const row of missing) {
      const result = insertTrackedStatsOnly(row.game_id, row.puuid);
      if (result === "inserted") added++;
      else if (result === "no-owner-row") {
        // The owner's participant row is genuinely missing — the game was
        // written before reconcileOwnerPuuids ran, or the payload never had it.
        // player_stats already holds everything tracked_game_stats needs for
        // this game (same column list, one row per game, keyed on the owner's
        // line), so copy it across rather than skip the game.
        const copied = db
          .prepare(
            `INSERT OR IGNORE INTO tracked_game_stats (game_id, puuid, ${STAT_LIST})
             SELECT game_id, ?, ${STAT_LIST} FROM player_stats WHERE game_id = ?`,
          )
          .run(row.puuid, row.game_id);
        if (copied.changes > 0) added++;
      }
    }
  });
  tx();

  if (added > 0) {
    console.log(`[backfill-tracked] created ${added} missing tracked_game_stats row(s)`);
  }
  return added;
}
