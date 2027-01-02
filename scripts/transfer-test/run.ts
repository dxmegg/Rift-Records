// Run by scripts/check-transfer.mjs inside Electron's Node, each database in its own folder of
// RR_TEST_DIR. Seeds a small database, then checks that export → import into an empty database,
// snapshot → restore, and account deletion keep exactly what they should.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import zlib from "node:zlib";
import Database from "better-sqlite3";
import { BrowserWindow, dialog, ipcMain } from "electron";
import { writeRuneEvidence } from "../../src/main/db/rune-evidence";
import { resolveGamePlatform } from "../../src/main/db/timeline";
import { registerIpcHandlers } from "../../src/main/ipc-handlers";
import { jobs, setOutsideWriter, writeBlocker } from "../../src/main/jobs";
import { standoutStat } from "../../src/shared/lastGame";
import { changeDbFolder, ensureDbFolderAvailable } from "../../src/main/storage";
import {
  initDatabase,
  closeDatabase,
  openReadOnly,
  getDbPath,
  db,
  insertGameFull,
  gameExists,
  getAllKnownGameIds,
  getKnownGameIdsForPuuid,
  backfillMissingTrackedRows,
  setRiotSyncState,
  upsertSummoner,
  updateParticipantNames,
  refreshParticipantTelemetry,
  writeExportTo,
  importData,
  deleteSavedSummoner,
  mergeDuplicateAccounts,
  reconcileOwnerPuuids,
  repairPuuids,
  getSetting,
  listGamesMissingFullData,
  listDownloadTargets,
  markIgnoredGame,
  getIgnoredGameIds as getIgnoredIds,
  scanMissingData,
  countMissing,
  inspectGame,
  setSetting,
  recalculateAllScores,
  checkScoreBackfill,
  fixStoredPositions,
  repairDerivedScores,
  saveLiveGameData,
  getChampionStatsAll,
  getChampionAllyStats,
  getTrendsData,
  getTrendsAugments,
  getScoreSpread,
  getScoreParts,
  getLastGame,
  getChampionSkillOrders,
  getChampionItemStats,
  getTeammateDetail,
  getTeammateStats,
  getTeammateChampions,
  getTeammateGroup,
  getTeammateGroups,
} from "../../src/main/db";
import { ARENA_QUEUE_IDS, MAYHEM_QUEUE_IDS } from "../../src/shared/queues";
import {
  computeMatchScoreBreakdowns,
  computeMatchScores,
  readRating,
} from "../../src/shared/opScore";
import { checkForUpdate, downloadAndInstall } from "../../src/main/updater";
import { rebuildGamesFromRaw } from "../../src/main/db/rebuild-games";
import { getLastHomeSession } from "../../src/main/db/home-session";
import { SESSION_GAP_MS } from "../../src/shared/session";
import {
  getMatchAnnotations,
  getMatchTags,
  saveMatchAnnotations,
} from "../../src/main/db/match-annotations";
import {
  deletePersonalGoal,
  mergePersonalGoals,
  PERSONAL_GOALS_KEY,
  savePersonalGoal,
} from "../../src/main/db/personal-goals";
import { rebuildParticipantsFromPayloads, SCHEMA_VERSION } from "../../src/main/db/schema";
import { storeGameFull } from "../../src/main/db/ingest";
import { countUnresolvedRiotGames } from "../../src/main/db/transfer";
import { saveGameExtra } from "../../src/main/db/live-stats";
import {
  deleteGame,
  deleteGamePreview,
  getMatchParticipants,
  getMatchDetail,
  getMatchHistory,
  getMatchSummary,
  isDeletedGame,
} from "../../src/main/db/matches";
import {
  SCORE_ROW_COLUMNS,
  ratingJson,
  scoreInputsFromRows,
  type ScoreRow,
} from "../../src/main/db/scoring";
import { getOwnedItemDetail, getOwnedItemStats } from "../../src/main/db/stats/items";
import {
  getAugmentDetail,
  getAugmentStatsAll,
  getAugmentStatsWithChampions,
} from "../../src/main/db/stats/augments";
import { runRepairTool } from "../../src/main/repair-job";
import {
  getAccountSnapshot,
  listAccountsWithData,
  restoreSummonerFull,
  saveAccountSnapshot,
} from "../../src/main/db/summoner";
import { getChampionData, loadItemData } from "../../src/main/dragon";
import { getTimeline, insertTimeline, writeTimeline } from "../../src/main/db/timeline";
import { fillTimelineDeaths, getDeathSummary } from "../../src/main/db/deaths";
import { savePostGameData } from "../../src/main/db/live-stats";
import { participantRowsFromRaw } from "../../src/main/db/payload-parse";
import { parseTimeline } from "../../src/main/timeline";
import { cacheDragonAsset } from "../../src/main/dragon-assets";
import {
  createBackup,
  getRecoveryReport,
  initDatabaseWithRecovery,
  listBackups,
  renewQuickCheck,
  restoreBackup,
} from "../../src/main/backup";
import {
  getBackupDir,
  getDataDir,
  getDbDir,
  getLocations,
  setLocations,
} from "../../src/main/paths";
import { reads } from "../../src/main/db/reads";
import { invalidateAllCaches } from "../../src/main/db/cache";
import { completedItemIds, TIER_MIN_GAMES } from "../../src/shared/tiers";
import type { AccountComparisonFilter, OwnedBuildComparisonFilter } from "../../src/shared/api";
import {
  analyzeRuneHistory,
  percent,
  runePerformance,
  runeSetupKey,
  storedRuneSelection,
} from "../../src/shared/rune-history";
import { getCachedDashboard, setCachedDashboard } from "../../src/main/db/dashboard-cache";
import {
  ladderMatch,
  ladderRecordPatch,
  markLadderUpload,
  markRawLadderAttempt,
  markRawLadderDenied,
  pendingLadderGames,
  pendingRawLadderGames,
  rawLadderGame,
} from "../../src/main/db/ladder";
import { ladderAwaits, sendLadderLive, sendPendingLadderGames } from "../../src/main/ladder";
import { collectItemRaw, collectTimelineRaw, ladderRawPatch } from "../../src/main/db/ladder-raw";
import { recordItemCatalog } from "../../src/shared/completed-item";
import { normalizeLiveSnapshot } from "../../src/shared/live-snapshot";
import { autoFetchTimelineQuiet } from "../../src/main/lcu/historyService";
import { noteGameflowPhase } from "../../src/main/lcu/connection";
import { LADDER_BASE_URL } from "../../src/shared/ladder";

const base = process.env.RR_TEST_DIR as string;
const ALICE = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
const BOB = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb";

async function openDb(name: string): Promise<void> {
  closeDatabase();
  // paths.ts reads the root on every call, so this moves the database to a fresh folder
  process.env.RR_TEST_DIR = path.join(base, name);
  fs.mkdirSync(process.env.RR_TEST_DIR, { recursive: true });
  await initDatabase();
}

function game(gameId: number, owner: string, other: string, ownerName = "Player0") {
  return {
    gameId,
    queueId: 450,
    gameMode: "ARAM",
    gameCreation: 1_760_000_000_000 + gameId,
    gameDuration: 1500,
    gameVersion: "15.20.1.123",
    participants: Array.from({ length: 10 }, (_, i) => ({
      participantId: i + 1,
      puuid: i === 0 ? owner : i === 5 ? other : `p${gameId}-${i}`,
      riotIdGameName: i === 0 ? ownerName : `Player${i}`,
      riotIdTagline: "EUNE",
      teamId: i < 5 ? 100 : 200,
      championId: 10 + i,
      win: i < 5,
      kills: i,
      deaths: 3,
      assists: 7,
      goldEarned: 9000 + i,
      totalDamageDealtToChampions: 20000 + i * 100,
      timeCCingOthers: i === 0 ? gameId % 4 : 5,
      enemyMissingPings: i,
      spell1Casts: 40 + i,
      challenges: { kda: 2.5 + i, snowballsHit: i },
    })),
  };
}

async function seed(): Promise<void> {
  for (const [puuid, name] of [
    [ALICE, "Alice"],
    [BOB, "Bob"],
  ]) {
    restoreSummonerFull({
      puuid,
      game_name: name,
      tag_line: "EUNE",
      summoner_id: null,
      account_id: null,
      profile_icon: 1,
      updated_at: 1,
      platform: "eun1",
      summoner_level: 100,
      ranked_solo_json: null,
      ranked_flex_json: null,
      mastery_json: null,
      last_seen: 1,
      // Account data (schema v36) must survive an export and import
      ...(puuid === ALICE && {
        mastery_full_json: '[{"championId":1,"level":7,"points":900}]',
        challenges_json: '{"level":"GOLD","points":5000,"percentile":0.2}',
        honor_json: '{"level":2,"checkpoint":1}',
        riot_data_at: 10,
        client_data_at: 20,
      }),
    });
  }
  // 1001, 1002 and 1004 belong to Alice alone; 1003 is Bob's, with Alice in it
  assert.ok(insertGameFull(game(1001, ALICE, "x1"), ALICE, "lcu"));
  assert.ok(insertGameFull(game(1002, ALICE, "x2"), ALICE, "riot-sync"));
  assert.ok(insertGameFull(game(1003, BOB, ALICE), BOB, "lcu"));
  assert.ok(insertGameFull(game(1003, BOB, ALICE), ALICE, "lcu"));
  // Simulate older stored data that used a different PUUID in the raw payload.
  assert.ok(insertGameFull(game(1004, ALICE, "x4", "Alice"), ALICE, "riot-sync"));
  db.prepare("UPDATE games SET raw_gz = ? WHERE game_id = 1004").run(
    zlib.gzipSync(JSON.stringify(game(1004, "riot-api-id-of-alice", "x4", "Alice"))),
  );
  // Fetched after the game was stored, so none of it is in the stored payload
  refreshParticipantTelemetry({
    gameId: 1001,
    participants: Array.from({ length: 10 }, (_, i) => ({
      participantId: i + 1,
      dangerPings: 3 + i,
      summoner1Casts: 5,
      totalHealsOnTeammates: 1200 + i,
      totalDamageShieldedOnTeammates: 800,
      challenges: { kda: 9, damagePerMinute: 1000 + i },
      missions: { Missions_SnowballsHit: 4 },
      totalTimeSpentDead: 60 + i,
    })),
  });
  db.prepare("UPDATE games SET favorite = 1 WHERE game_id = 1002").run();
  db.prepare("INSERT INTO settings (key, value) VALUES ('test_key', 'x')").run();
  db.prepare("INSERT INTO ignored_games (game_id) VALUES (999)").run();
  // What the app does at startup: owner rows moved to the account's id, scores from full rows
  reconcileOwnerPuuids();
  await recalculateAllScores();
  // A scope narrows the account list to one queue; without one every saved game counts
  const aliceGames = (scope?: { queue: number; timePeriod?: "24h" }) =>
    listAccountsWithData(scope).find((a) => a.puuid === ALICE)?.gameCount ?? 0;
  assert.equal(listAccountsWithData()[0].uniqueGameCount, 4);
  // 1003 has a row for both accounts and still counts once
  assert.equal(getMatchSummary({ account: "all" }).games, 4);
  // 1003: the second account played another champion, which the champion views keep
  assert.ok(getChampionStatsAll(undefined, undefined, "all").some((c) => c.champion_id === 15));
  // Hiding the account a shared game was recorded for leaves it to the other one
  setSetting("hidden_accounts", JSON.stringify([BOB]));
  assert.ok(getChampionAllyStats(15, undefined, undefined, ALICE).length > 0);
  setSetting("hidden_accounts", "[]");
  const scope = { queue: 450, fromMs: 1_760_000_001_002, untilMs: 1_760_000_001_003 };
  assert.deepEqual(
    getMatchHistory(10, 0, { ...scope, lean: true }).matches.map((m) => m.game_id),
    [1002],
  );
  assert.equal(getMatchSummary(scope).games, 1);
  assert.equal(aliceGames({ queue: 450 }), aliceGames());
  assert.equal(aliceGames({ queue: 2400 }), 0);
  // The seeded games are months old, so a short period leaves none
  assert.equal(aliceGames({ queue: 450, timePeriod: "24h" }), 0);
  db.prepare(
    "INSERT INTO riot_sync_state (puuid, platform, last_sync_at, last_match_id, complete) VALUES (?, 'eun1', 5, 'EUN1_1002', 1)",
  ).run(ALICE);
  const insertFrame = db.prepare(
    "INSERT INTO match_timeline_frames (game_id, frame_index, timestamp_ms, participant_id, gold) VALUES (?, ?, ?, 1, ?)",
  );
  // Game 1001 keeps its raw timeline, so an export leaves its frames and events out and an import
  // parses them again; 1003 has none, so its rows travel in the file
  const rawTimeline = {
    info: {
      frames: [0, 1].map((frame) => ({
        timestamp: frame * 60000,
        participantFrames: { 1: { participantId: 1, totalGold: 500 + frame } },
        events:
          frame === 1
            ? [{ type: "CHAMPION_KILL", timestamp: 90000, killerId: 1, victimId: 6 }]
            : [],
      })),
    },
  };
  writeTimeline(1001, parseTimeline(rawTimeline), zlib.gzipSync(JSON.stringify(rawTimeline)), 1);
  writeTimeline(1001, parseTimeline(rawTimeline), zlib.gzipSync(JSON.stringify(rawTimeline)), 1);
  // A second write replaces the first one instead of adding to it
  assert.deepEqual(
    db.prepare("SELECT COUNT(*) AS n FROM match_timeline_frames WHERE game_id = 1001").get(),
    { n: 2 },
  );
  for (const gameId of [1003]) {
    // More than one import batch of frames (5000), so the batches meet the timeline status
    const frameCount = 5001;
    db.prepare(
      "INSERT INTO match_timeline_status (game_id, fetched_at, frame_count, event_count, fetch_error, raw_gz) VALUES (?, 1, ?, 1, NULL, NULL)",
    ).run(gameId, frameCount);
    db.transaction(() => {
      for (let frame = 0; frame < frameCount; frame++) {
        insertFrame.run(gameId, frame, frame * 60000, 500 + frame);
      }
    })();
    db.prepare(
      "INSERT INTO match_timeline_events (game_id, event_index, timestamp_ms, event_type, killer_id, victim_id) VALUES (?, 0, 90000, 'CHAMPION_KILL', 1, 6)",
    ).run(gameId);
    db.prepare(
      "INSERT INTO live_stat_peaks (game_id, puuid, champion_id, stat, peak, final, recorded_at) VALUES (?, ?, 10, 'ad', 300, 280, 1)",
    ).run(gameId, ALICE);
    db.prepare(
      "INSERT INTO live_game_data (game_id, puuid, duration_s, payload, recorded_at) VALUES (?, ?, 1500, ?, 1)",
    ).run(gameId, ALICE, zlib.gzipSync('{"live":1}'));
    db.prepare(
      "INSERT INTO post_game_data (game_id, puuid, kind, payload, recorded_at) VALUES (?, ?, 'eog', ?, 1)",
    ).run(gameId, ALICE, zlib.gzipSync('{"eog":1}'));
  }
}

const tables = () =>
  (
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[]
  ).map((t) => t.name);

// Order-independent: rows are compared as a sorted set
const hash = (rows: unknown[]) =>
  crypto
    .createHash("sha256")
    .update(JSON.stringify(rows.map((row) => JSON.stringify(row)).sort()))
    .digest("hex")
    .slice(0, 16);

// Row counts of every table, plus the contents of what an import can only get from the file
// (an import rebuilds the rest from the game payloads, so those are compared by count)
function fingerprint(): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  // What the online ranking was sent stays with the computer: an import only marks its games there
  for (const name of tables().filter((table) => table !== "ladder_uploads")) {
    result[name] = (db.prepare(`SELECT COUNT(*) AS n FROM ${name}`).get() as { n: number }).n;
  }
  result.challengeRows = hash(
    db
      .prepare(
        "SELECT * FROM match_participant_challenges ORDER BY game_id, participant_id, challenge_key",
      )
      .all(),
  );
  result.telemetry = hash(
    db
      .prepare(
        `SELECT game_id, participant_id, enemy_missing_pings, danger_pings, spell1_casts, summoner1_casts,
           total_heal_on_teammates, total_damage_shielded_on_teammates, puuid, score
         FROM match_participants ORDER BY game_id, participant_id`,
      )
      .all(),
  );
  for (const table of [
    "tracked_game_stats",
    "player_stats",
    "summoner",
    "ignored_games",
    "riot_sync_state",
    "match_timeline_status",
    "match_timeline_frames",
    "match_timeline_events",
    "live_stat_peaks",
    "live_game_data",
    "post_game_data",
  ]) {
    result[`${table}Rows`] = hash(db.prepare(`SELECT * FROM ${table}`).all());
  }
  result.favorites = hash(
    db.prepare("SELECT game_id, favorite, source FROM games ORDER BY 1").all(),
  );
  return result;
}

// Rewrites an export as the previous format: v6 header, none of the newer record types
function asV6(file: string, out: string, drop: string[]): void {
  const lines = zlib.gunzipSync(fs.readFileSync(file)).toString("utf8").split("\n");
  const kept = lines
    .filter((line) => line && !drop.includes(JSON.parse(line).type))
    .map((line) =>
      JSON.parse(line).type === "header" ? line.replace(/"version":\d+/, '"version":6') : line,
    );
  fs.writeFileSync(out, zlib.gzipSync(kept.join("\n") + "\n"));
}

// ---- games still missing full data ----
await openDb("missing");
assert.ok(insertGameFull({ ...game(7001, ALICE, "m1"), queueId: 900 }, ALICE, "lcu"));
assert.ok(insertGameFull({ ...game(7002, ALICE, "m2"), queueId: 450 }, ALICE, "lcu"));
assert.ok(insertGameFull({ ...game(7003, ALICE, "m3"), queueId: 3270 }, ALICE, "lcu"));
const missingIds = () =>
  listGamesMissingFullData()
    .map((g) => g.game_id)
    .sort();
// Custom Mayhem is never asked for, the history service does not hold it
assert.deepEqual(missingIds(), [7001, 7002]);
assert.deepEqual(
  listGamesMissingFullData(undefined, { limit: 1, tried: new Set(), round: new Set([7002]) }).map(
    (stored) => stored.game_id,
  ),
  [7001],
);
db.prepare(
  "INSERT INTO match_timeline_status (game_id, fetched_at, frame_count, event_count, fetch_error, raw_gz) VALUES (7001, 1, 5, 0, NULL, NULL)",
).run();
// The service has no challenges for this mode, so its timeline is all there is to wait for
assert.deepEqual(missingIds(), [7002]);
assert.deepEqual(
  listGamesMissingFullData("someone-else").map((g) => g.game_id),
  [],
);
// The downloader's run and its plan count from one list
const targets = (source: "sgp-single" | "lcu-timeline", filter?: { queueId: number }) => {
  const { games, setAside } = listDownloadTargets(ALICE, source, "missing", filter);
  return { ids: games.map((g) => g.game_id).sort(), setAside: setAside.length };
};
assert.deepEqual(targets("sgp-single"), { ids: [7002], setAside: 0 });
// The League client can still hold a custom Mayhem timeline
assert.deepEqual(targets("lcu-timeline"), { ids: [7002, 7003], setAside: 0 });
assert.deepEqual(targets("lcu-timeline", { queueId: 3270 }), { ids: [7003], setAside: 0 });
markIgnoredGame(7002);
assert.deepEqual(targets("sgp-single"), { ids: [], setAside: 1 });
// A game set aside but outside the targets is not counted as set aside
assert.deepEqual(targets("sgp-single", { queueId: 900 }), { ids: [], setAside: 0 });
db.prepare("DELETE FROM ignored_games WHERE game_id = 7002").run();
// The scanner agrees with the downloader on what a gap is
const scan = scanMissingData(ALICE);
const check = (id: string) => scan.checks.find((c) => c.id === id);
assert.equal(scan.games, 3);
assert.deepEqual(
  [check("timeline")?.expected, check("timeline")?.games.map((g) => g.gameId)],
  [2, [7002]],
);
assert.deepEqual(
  [check("challenges")?.expected, check("challenges")?.games.map((g) => g.gameId)],
  [1, [7002]],
);
assert.equal(check("participants")?.missing, 0);
assert.equal(check("raw")?.missing, 0);
assert.equal(scanMissingData("someone-else").games, 0);
// A download's games only: an empty list checks none, not the whole database
assert.equal(scanMissingData(ALICE, { gameIds: [] }).games, 0);
assert.equal(scanMissingData(ALICE, { gameIds: [7002, 7003, 999] }).games, 2);
assert.equal(
  scanMissingData(ALICE, { gameIds: [7002] }).checks.some((c) => c.id === "accounts"),
  false,
);
assert.deepEqual(
  [
    countMissing({ puuid: ALICE, gameIds: [7002] }).timeline,
    countMissing({ puuid: ALICE, gameIds: [7001] }).timeline,
  ],
  [1, 0],
);
// The views' queue scopes apply, and the consistency checks find what disagrees
assert.equal(scanMissingData(ALICE, { queue: 900 }).games, 1);
db.prepare(
  "INSERT INTO match_teams (game_id, team_id, win) VALUES (7002, 100, 0), (7002, 200, 1)",
).run();
db.prepare("UPDATE games SET game_duration = 0 WHERE game_id = 7003").run();
const consistency = scanMissingData(ALICE, {
  knownChampions: [10, 11, 12, 13, 14, 15, 16, 17, 18],
});
const found = (id: string) => consistency.checks.find((c) => c.id === id);
assert.deepEqual(
  [found("team-win")?.expected, found("team-win")?.games.map((g) => g.gameId)],
  [1, [7002]],
);
assert.deepEqual(
  found("duration")?.games.map((g) => g.gameId),
  [7003],
);
assert.equal(found("champions")?.missing, 3);
assert.equal(found("your-win")?.missing, 0);
assert.deepEqual([found("accounts")?.unit, found("accounts")?.missing], ["accounts", 0]);
assert.equal(
  scanMissingData(ALICE).checks.some((c) => c.id === "champions"),
  false,
);
// One game in full: its rows per table and each check's verdict
const inspected = inspectGame(7002, []);
assert.equal(inspected?.tables.find((t) => t.name === "match_participants")?.rows, 10);
assert.equal(inspected?.checks.find((c) => c.id === "team-win")?.state, "missing");
assert.equal(inspected?.checks.find((c) => c.id === "bans")?.state, "n/a");
assert.equal(inspectGame(424242, []), null);

// ---- match annotations migrate, filter, and transfer without leaking into raw games ----
await openDb("annotations-source");
db.exec("DROP TABLE match_tags; DROP TABLE match_notes; PRAGMA user_version = 41");
await openDb("annotations-source");
assert.equal(db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
await seed();
const privateNote = "Review the last fight.";
assert.deepEqual(saveMatchAnnotations(1002, { note: privateNote, tags: [" Warmup ", "warmup"] }), {
  note: privateNote,
  tags: ["Warmup"],
});
saveMatchAnnotations(1003, { note: "", tags: ["warmup"] });
saveMatchAnnotations(1004, { note: "", tags: ["Warmup"] });
assert.deepEqual(getMatchTags(), [{ key: "warmup", name: "Warmup" }]);
assert.equal(getMatchHistory(1, 0, { account: ALICE, tag: " WARMUP " }).total, 3);
assert.equal(
  getMatchHistory(1, 1, { account: ALICE, tag: "warmup" }).matches[0].has_annotations,
  1,
);
assert.equal(getMatchSummary({ account: BOB, tag: "warmup" }).games, 1);
assert.deepEqual(
  getMatchHistory(1, 0, { account: ALICE, tag: "warmup", favorites: true }).matches.map(
    (match) => match.game_id,
  ),
  [1002],
);
assert.throws(() => saveMatchAnnotations(1002, { note: "", tags: ["bad,tag"] }), /Invalid/);
assert.equal(getMatchAnnotations(1002).note, privateNote);
db.exec("SAVEPOINT history_refresh");
{
  const filters = { account: ALICE, tag: "warmup", sort: "score" };
  const before = getMatchHistory(2, 0, filters);
  const known = before.matches.map((match) => match.game_id);
  const [leaving, staying] = known;
  assert.equal(known.length, 2);
  assert.deepEqual(getMatchHistory(2, 0, filters, undefined, { known, changed: [999999] }), {
    matches: [],
    order: known,
    total: 3,
  });
  saveMatchAnnotations(leaving, { note: "", tags: [] });
  const { matches: fresh, total } = getMatchHistory(2, 0, filters);
  const order = fresh.map((match) => match.game_id);
  assert.equal(total, 2);
  assert.ok(order.includes(staying));
  assert.ok(!order.includes(leaving));
  assert.deepEqual(getMatchHistory(2, 0, filters, undefined, { known, changed: [leaving] }), {
    matches: fresh.filter((match) => match.game_id !== staying),
    total,
    order,
  });
  assert.deepEqual(
    getMatchHistory(2, 0, filters, undefined, { known, changed: [leaving, staying] }),
    { matches: fresh, total, order },
  );
}
db.exec("ROLLBACK TO history_refresh; RELEASE history_refresh");
const annotationsFile = path.join(base, "export-annotations.json.gz");
assert.deepEqual(await writeExportTo(annotationsFile), { games: 4 });
db.prepare("UPDATE games SET queue_id = ? WHERE game_id = 1002").run(MAYHEM_QUEUE_IDS[0]);
const partialAnnotationsFile = path.join(base, "export-annotations-mayhem.json.gz");
assert.deepEqual(await writeExportTo(partialAnnotationsFile, undefined, true), { games: 1 });
await openDb("annotations-partial");
db.exec(`
  CREATE TRIGGER reject_match_note BEFORE INSERT ON match_notes
  BEGIN SELECT RAISE(ABORT, 'annotation write failed'); END
`);
assert.equal((await importData(partialAnnotationsFile)).imported, 0);
assert.equal(db.prepare("SELECT game_id FROM games WHERE game_id = 1002 LIMIT 1").get(), undefined);
db.exec("DROP TRIGGER reject_match_note");
assert.equal((await importData(partialAnnotationsFile)).imported, 1);
assert.deepEqual(getMatchAnnotations(1002), { note: privateNote, tags: ["Warmup"] });
assert.deepEqual(getMatchAnnotations(1003), { note: "", tags: [] });
await openDb("annotations-restored");
assert.equal((await importData(annotationsFile)).imported, 4);
assert.deepEqual(getMatchAnnotations(1002), { note: privateNote, tags: ["Warmup"] });
assert.equal(
  zlib
    .gunzipSync(db.prepare("SELECT raw_gz FROM games WHERE game_id = 1002").pluck().get() as Buffer)
    .toString()
    .includes(privateNote),
  false,
);
saveMatchAnnotations(1002, { note: "", tags: [] });
await importData(annotationsFile);
assert.deepEqual(getMatchAnnotations(1002), { note: "", tags: [] });
assert.deepEqual(deleteGamePreview(1003).tables.match_tags, 1);
assert.equal(deleteGame(1003).tables.match_tags, 1);
await importData(annotationsFile);
assert.deepEqual(getMatchAnnotations(1003), { note: "", tags: [] });

// ---- export → import ----
await openDb("source");
await seed();
const exportedReceipt = {
  requestId: "f1b08a5a-8bae-4ee6-aab5-f91db6e2766b",
  result: "created",
} as const;
markLadderUpload(1001, "recorded", Date.now(), exportedReceipt);
const exportedReceiptRows = () =>
  db
    .prepare(
      "SELECT game_id, done_at, result FROM ladder_upload_receipts WHERE request_id = ? LIMIT 2",
    )
    .all(exportedReceipt.requestId);
const expectedReceiptRows = exportedReceiptRows();
assert.equal(expectedReceiptRows.length, 1);
const original = fingerprint();
assert.equal(original.games, 4);
const exportFile = path.join(base, "export.json.gz");
assert.deepEqual(await writeExportTo(exportFile), { games: 4 });

await openDb("imported");
const imported = await importData(exportFile);
assert.equal(imported.imported, 4);
assert.deepEqual(exportedReceiptRows(), expectedReceiptRows);
await importData(exportFile);
assert.deepEqual(exportedReceiptRows(), expectedReceiptRows);
assert.deepEqual(fingerprint(), original);
// A favorite added after the export survives importing it again, in both formats
const oldFavorites = path.join(base, "export-v4-favorite.json");
fs.writeFileSync(
  oldFavorites,
  JSON.stringify({ version: 4, games: [{ gameId: 1001, _ownerPuuid: ALICE }] }),
);
for (const file of [exportFile, oldFavorites]) {
  db.prepare("UPDATE games SET favorite = 1 WHERE game_id = 1001").run();
  await importData(file);
  assert.deepEqual(db.prepare("SELECT favorite FROM games WHERE game_id = 1001").get(), {
    favorite: 1,
  });
}
db.prepare("UPDATE games SET favorite = 0 WHERE game_id = 1001").run();

// ---- a whole timeline already stored is kept, a damaged one is rewritten ----
const gold = (gameId: number) =>
  (
    db
      .prepare("SELECT gold FROM match_timeline_frames WHERE game_id = ? AND frame_index = 0")
      .get(gameId) as { gold: number } | undefined
  )?.gold;
db.prepare(
  "UPDATE match_timeline_frames SET gold = 1 WHERE game_id = 1001 AND frame_index = 0",
).run();
db.prepare("DELETE FROM match_timeline_frames WHERE game_id = 1003 AND frame_index = 0").run();
const percents: number[] = [];
await importData(exportFile, (p) => percents.push(p.percent as number));
assert.equal(gold(1001), 1);
assert.equal(gold(1003), 500);
assert.equal(percents.at(-1), 100);
assert.deepEqual(
  percents,
  [...percents].sort((a, b) => a - b),
);

// a newer timeline in the file replaces the stored one
db.prepare("UPDATE match_timeline_status SET fetched_at = 0 WHERE game_id = 1001").run();
await importData(exportFile);
assert.equal(gold(1001), 500);

// A replacement that reaches a full batch before the file fails must leave the saved timeline intact.
db.prepare("UPDATE match_timeline_status SET fetched_at = 0 WHERE game_id = 1003").run();
db.prepare(
  "UPDATE match_timeline_frames SET gold = 7 WHERE game_id = 1003 AND frame_index = 0",
).run();
db.prepare("UPDATE match_timeline_events SET event_type = 'SAVED' WHERE game_id = 1003").run();
const savedTimeline = () => ({
  status: db.prepare("SELECT * FROM match_timeline_status WHERE game_id = 1003").get(),
  firstGold: gold(1003),
  frames: db
    .prepare("SELECT COUNT(*) AS n FROM match_timeline_frames WHERE game_id = 1003")
    .pluck()
    .get(),
  events: db.prepare("SELECT * FROM match_timeline_events WHERE game_id = 1003").all() as {
    event_type: string;
  }[],
});
const oldTimeline = savedTimeline();
const backupLines = zlib.gunzipSync(fs.readFileSync(exportFile)).toString().trimEnd().split("\n");
// A raw timeline is written once: 1001's frames come back from it, 1003 has none and sends its rows
const framesOf = (gameId: number) =>
  backupLines.filter(
    (line) => line.startsWith('{"type":"timelineFrame"') && line.includes(`"game_id":${gameId},`),
  ).length;
assert.equal(JSON.parse(backupLines[0]).version, 9);
assert.equal(framesOf(1001), 0);
assert.equal(framesOf(1003), 5001);
const firstEvent = backupLines.findIndex((line) => JSON.parse(line).type === "timelineEvent");
assert.ok(firstEvent > 5000);
const brokenTimelineFile = path.join(base, "broken-timeline.json.gz");
fs.writeFileSync(
  brokenTimelineFile,
  zlib.gzipSync([...backupLines.slice(0, firstEvent), "{broken"].join("\n")),
);
await assert.rejects(importData(brokenTimelineFile), /Invalid JSON on backup line/);
assert.deepEqual(savedTimeline(), oldTimeline);

const incompleteTimelineFile = path.join(base, "incomplete-timeline.json.gz");
fs.writeFileSync(
  incompleteTimelineFile,
  zlib.gzipSync(
    backupLines
      .filter((line) => {
        const row = JSON.parse(line);
        return row.type !== "timelineEvent" || row.data.game_id !== 1003;
      })
      .join("\n"),
  ),
);
assert.equal((await importData(incompleteTimelineFile)).skippedTimelines, 1);
assert.deepEqual(savedTimeline(), oldTimeline);
const emptyTimelineFile = path.join(base, "empty-timeline.json.gz");
const emptyTimeline = backupLines.flatMap((line) => {
  const row = JSON.parse(line);
  if (row.data?.game_id !== 1003) return [line];
  if (row.type === "timelineFrame" || row.type === "timelineEvent") return [];
  if (row.type === "timelineStatus") {
    Object.assign(row.data, { frame_count: 0, event_count: 0, raw_gz: null });
    return [JSON.stringify(row)];
  }
  return [line];
});
fs.writeFileSync(emptyTimelineFile, zlib.gzipSync(emptyTimeline.join("\n")));
assert.equal((await importData(emptyTimelineFile)).skippedTimelines, 1);
assert.deepEqual(savedTimeline(), oldTimeline);
// A raw timeline that does not unpack builds nothing and leaves the saved one alone
const brokenRawFile = path.join(base, "broken-raw-timeline.json.gz");
const brokenRaw = backupLines.flatMap((line) => {
  const row = JSON.parse(line);
  if (row.data?.game_id !== 1003) return [line];
  if (row.type === "timelineFrame" || row.type === "timelineEvent") return [];
  if (row.type === "timelineStatus") {
    Object.assign(row.data, { frame_count: 0, event_count: 0, raw_gz: "AAAA" });
    return [JSON.stringify(row)];
  }
  return [line];
});
fs.writeFileSync(brokenRawFile, zlib.gzipSync(brokenRaw.join("\n")));
assert.equal((await importData(brokenRawFile)).skippedTimelines, 1);
assert.deepEqual(savedTimeline(), oldTimeline);
assert.equal((await importData(exportFile)).skippedTimelines, 0);
assert.equal(gold(1003), 500);
assert.deepEqual(savedTimeline().events, [
  { ...oldTimeline.events[0], event_type: "CHAMPION_KILL" },
]);

// ---- a repeated import scores only what the file changed ----
db.prepare("UPDATE player_stats SET score = 12.34 WHERE game_id = 1001").run();
await importData(exportFile);
const storedScore = () =>
  db.prepare("SELECT score FROM player_stats WHERE game_id = 1001").pluck().get();
assert.equal(storedScore(), 12.34);
// a counter that differs from the file's does bring the game back to the formula
db.prepare(
  "INSERT OR REPLACE INTO match_participant_challenges VALUES (1001, 1, 'kda', 999)",
).run();
await importData(exportFile);
assert.notEqual(storedScore(), 12.34);
// the same for telemetry the score reads: a stored value the file corrects brings the game back
const healed = db
  .prepare(
    "SELECT participant_id FROM match_participants WHERE game_id = 1001 AND total_heal_on_teammates > 0 LIMIT 1",
  )
  .pluck()
  .get();
assert.ok(healed, "seed has a healer to test with");
db.prepare("UPDATE player_stats SET score = 12.34 WHERE game_id = 1001").run();
db.prepare(
  "UPDATE match_participants SET total_heal_on_teammates = 0 WHERE game_id = 1001 AND participant_id = ?",
).run(healed);
await importData(exportFile);
assert.notEqual(storedScore(), 12.34);

// ---- a Mayhem-only export counts only what it writes ----
db.prepare("UPDATE games SET queue_id = ? WHERE game_id = 1001").run(MAYHEM_QUEUE_IDS[0]);
const mayhemFile = path.join(base, "export-mayhem.json.gz");
assert.deepEqual(await writeExportTo(mayhemFile, undefined, true), { games: 1 });
const [header] = zlib.gunzipSync(fs.readFileSync(mayhemFile)).toString("utf8").split("\n", 1);
assert.deepEqual(JSON.parse(header).totals, {
  game: 1,
  challenges: 10,
  telemetry: 10,
  timelineStatus: 1,
  timelineFrame: 0,
  timelineEvent: 0,
});
db.prepare("UPDATE games SET queue_id = 450 WHERE game_id = 1001").run();

// ---- an export that can't be written fails instead of hanging ----
await assert.rejects(writeExportTo(path.join(base, "no-such-folder", "export.json.gz")), {
  code: "ENOENT",
});

// ---- the previous export format still imports ----
const v6File = path.join(base, "export-v6.json.gz");
asV6(exportFile, v6File, ["trackedAccount", "challenges", "telemetry"]);
await openDb("from-v6");
await importData(v6File);
assert.equal((db.prepare("SELECT COUNT(*) AS n FROM games").get() as { n: number }).n, 4);

// ---- a game the import can't store doesn't stop the rest ----
const lines = zlib.gunzipSync(fs.readFileSync(exportFile)).toString("utf8").split("\n");
const withoutGame = lines.filter(
  (line) => !line.startsWith('{"type":"game"') || !line.includes('"gameId":1003,'),
);
assert.equal(withoutGame.length, lines.length - 1);
const partialFile = path.join(base, "export-partial.json.gz");
fs.writeFileSync(partialFile, zlib.gzipSync(withoutGame.join("\n")));
await openDb("partial");
assert.equal((await importData(partialFile)).imported, 3);
assert.equal(
  (
    db
      .prepare("SELECT COUNT(*) AS n FROM match_participant_challenges WHERE game_id = 1003")
      .get() as { n: number }
  ).n,
  0,
);

// ---- this computer's settings stay out of the file, and an older file doesn't set them ----
await openDb("local-source");
setSetting("auto_start", "true");
setSetting("hide_remakes", "true");
const localFile = path.join(base, "export-local.json.gz");
await writeExportTo(localFile);
const localLines = zlib.gunzipSync(fs.readFileSync(localFile)).toString("utf8").split("\n");
assert.ok(!localLines.some((line) => line.includes('"auto_start"')));
const oldFile = path.join(base, "export-local-old.json.gz");
const oldSetting = '{"type":"setting","data":{"key":"auto_start","value":"true"}}';
fs.writeFileSync(
  oldFile,
  zlib.gzipSync([localLines[0], oldSetting, ...localLines.slice(1)].join("\n")),
);
const oldJson = path.join(base, "export-local-v4.json");
fs.writeFileSync(
  oldJson,
  JSON.stringify({ version: 4, games: [], settings: [{ key: "auto_start", value: "true" }] }),
);
await openDb("local-imported");
setSetting("auto_start", "false");
setSetting("ladder_since", "1");
await assert.rejects(importData(path.join(base, "missing.json.gz")));
assert.equal(getSetting("ladder_since"), "1", "a failed import keeps the games waiting");
for (const file of [oldFile, oldJson]) await importData(file);
assert.equal(getSetting("ladder_since"), "1", "an import leaves the consent time alone");
assert.equal(getSetting("auto_start"), "false");
assert.equal(getSetting("hide_remakes"), "true");
// Consent to error reporting never travels with a file
await openDb("consent-source");
const consent = ["report_enabled", "report_notice_seen", "report_install_id", "ladder_token"];
for (const key of consent) setSetting(key, "x");
const consentFile = path.join(base, "export-consent.json.gz");
await writeExportTo(consentFile);
await openDb("consent-imported");
await importData(consentFile);
assert.deepEqual(
  consent.map((key) => getSetting(key)),
  [null, null, null, null],
);

// An import adds to the hidden accounts of this computer, it never shows one again
setSetting("hidden_accounts", '["here"]');
fs.writeFileSync(
  oldJson,
  JSON.stringify({
    version: 4,
    games: [],
    settings: [{ key: "hidden_accounts", value: '["file"]' }],
  }),
);
await importData(oldJson);
assert.equal(getSetting("hidden_accounts"), '["here","file"]');

// ---- an older file never erases account data nor rolls a newer account back ----
await openDb("stale-summoner");
const current = {
  puuid: ALICE,
  game_name: "New",
  tag_line: "EUNE",
  summoner_id: null,
  account_id: null,
  profile_icon: 2,
  updated_at: 100,
  platform: "eun1",
  summoner_level: 200,
  ranked_solo_json: '{"tier":"GOLD"}',
  ranked_flex_json: null,
  mastery_json: null,
  last_seen: 100,
  mastery_full_json: "[]",
  riot_data_at: 90,
};
restoreSummonerFull(current);
restoreSummonerFull({
  ...current,
  game_name: "Old",
  profile_icon: 1,
  updated_at: 1,
  ranked_solo_json: '{"tier":"IRON"}',
  ranked_flex_json: '{"tier":"IRON"}',
  last_seen: 1,
  mastery_full_json: undefined,
  riot_data_at: undefined,
});
const stale = () =>
  db
    .prepare(
      "SELECT game_name, profile_icon, ranked_solo_json, ranked_flex_json, mastery_full_json, riot_data_at, updated_at FROM summoner WHERE puuid = ? LIMIT 1",
    )
    .get(ALICE);
const kept = {
  game_name: "New",
  profile_icon: 2,
  ranked_solo_json: '{"tier":"GOLD"}',
  // Filled from the old file: this database had nothing there
  ranked_flex_json: '{"tier":"IRON"}',
  mastery_full_json: "[]",
  riot_data_at: 90,
  updated_at: 100,
};
assert.deepEqual(stale(), kept);
// A newer file wins, but a value it lacks leaves the stored one
restoreSummonerFull({ ...current, game_name: null, updated_at: 200, mastery_full_json: undefined });
assert.deepEqual(stale(), { ...kept, updated_at: 200 });

// A mastery list the client failed to give arrives empty and leaves the saved one
for (const list of [[{ championId: 1, level: 7, points: 900 }], []]) {
  saveAccountSnapshot({ puuid: ALICE, topMasteryChampions: list });
  assert.equal(getAccountSnapshot(ALICE)?.topMasteryChampions[0]?.points, 900);
}

// ---- Repair keeps an account whole when a stored game knows it by another id ----
await openDb("repair-ids");
await seed();
// Fetched later, so the stored game does not hold it
db.prepare(
  "UPDATE match_participants SET danger_pings = 77 WHERE game_id = 1004 AND puuid = ?",
).run(ALICE);
assert.equal(repairPuuids().discoveredAccounts, 2);
assert.deepEqual(
  db
    .prepare(
      `SELECT g.puuid, mp.danger_pings FROM games g
       JOIN match_participants mp ON mp.game_id = g.game_id AND mp.puuid = g.puuid
       WHERE g.game_id = 1004`,
    )
    .get(),
  { puuid: ALICE, danger_pings: 77 },
);
// The same Riot ID saved for another server does not take the game over
db.prepare(
  "INSERT INTO summoner (puuid, game_name, tag_line, updated_at, platform) VALUES ('alice-na', 'Alice', 'EUNE', 1, 'na1')",
).run();
repairPuuids();
assert.deepEqual(
  db
    .prepare(
      "SELECT g.puuid, mp.puuid AS player FROM games g JOIN match_participants mp USING (game_id) WHERE game_id = 1004 AND participant_id = 1",
    )
    .get(),
  { puuid: ALICE, player: ALICE },
);

// A stranger in a game that lost its owner's row is not taken for another account
db.prepare(
  "UPDATE match_participants SET puuid = 'stranger', game_name = NULL WHERE game_id = 1002 AND participant_id = 1",
).run();
db.prepare("UPDATE games SET raw_gz = NULL WHERE game_id = 1002").run();
const accountCount = db.prepare("SELECT COUNT(*) FROM summoner").pluck();
const accountsBefore = accountCount.get();
repairPuuids();
assert.equal(accountCount.get(), accountsBefore);
// Nor does a game move between two accounts that both played in it: Bob is listed first
const ownerOf1003 = db.prepare("SELECT puuid FROM games WHERE game_id = 1003").pluck();
db.prepare("UPDATE games SET puuid = ? WHERE game_id = 1003").run(ALICE);
repairPuuids();
assert.equal(ownerOf1003.get(), ALICE);
db.prepare("UPDATE games SET puuid = ? WHERE game_id = 1003").run(BOB);

// The repair job leaves every player's score in place, though it writes their rows again
const scoredPlayers = () =>
  db.prepare("SELECT COUNT(*) FROM match_participants WHERE score IS NOT NULL").pluck().get();
await recalculateAllScores();
const scoredBefore = scoredPlayers();
assert.ok(Number(scoredBefore) > 0);
assert.equal((await runRepairTool("repair", null)).ok, true);
assert.equal(scoredPlayers(), scoredBefore);
// 1003 is Bob's; Alice's champion there keeps its augments and deaths under all accounts
db.prepare(
  "INSERT INTO match_participant_augments (game_id, participant_id, slot, augment_id) VALUES (1003, 6, 1, 77)",
).run();
assert.equal(getAugmentStatsAll(15, undefined, undefined, "all").length, 1);
const bobGameDeaths = getDeathSummary({ account: "all", days: null, championId: 15 });
assert.equal(bobGameDeaths.games + bobGameDeaths.withoutTimeline, 1);

// ---- merging accounts moves what still names the removed one ----
for (const [hidden, left] of [
  [[ALICE, BOB], [BOB]],
  [[ALICE, "alice-old"], [ALICE]],
  [["alice-old"], []],
]) {
  await openDb(`merge-${hidden.join("-")}`);
  await seed();
  db.prepare(
    `INSERT INTO summoner (puuid, game_name, tag_line, updated_at, platform, ranked_solo_json, summoner_level)
     VALUES ('alice-old', 'Alice', 'EUNE', 1, 'eun1', '{"tier":"GOLD"}', 5)`,
  ).run();
  setSetting("active_account", "alice-old");
  setSetting("hidden_accounts", JSON.stringify(hidden));
  db.prepare(
    `INSERT INTO live_stat_peaks (game_id, puuid, stat, peak, final, recorded_at)
     VALUES (1002, 'alice-old', 'armor', 300, 200, 1)`,
  ).run();
  assert.equal(mergeDuplicateAccounts().merged, 1);
  assert.equal(getSetting("active_account"), ALICE);
  assert.deepEqual(JSON.parse(getSetting("hidden_accounts") ?? ""), left);
  assert.equal(
    db.prepare("SELECT puuid FROM live_stat_peaks WHERE game_id = 1002").pluck().get(),
    ALICE,
  );
  // A value the kept account lacks comes from the removed one; its own values stay
  assert.deepEqual(
    db.prepare("SELECT ranked_solo_json, summoner_level FROM summoner WHERE puuid = ?").get(ALICE),
    { ranked_solo_json: '{"tier":"GOLD"}', summoner_level: 100 },
  );
}

// ---- a game owned by an unsaved account goes to the saved one that played it ----
await openDb("orphan-source");
await importData(exportFile);
// Bob is no longer saved, while the main stats of his game already show Alice
db.prepare("DELETE FROM summoner WHERE puuid = ?").run(BOB);
db.prepare("UPDATE player_stats SET champion_id = 15 WHERE game_id = 1003").run();
const orphanFile = path.join(base, "export-orphan.json.gz");
await writeExportTo(orphanFile);
await openDb("orphan-imported");
await importData(orphanFile);
assert.deepEqual(
  db
    .prepare(
      "SELECT g.puuid, p.champion_id FROM games g JOIN player_stats p USING (game_id) WHERE game_id = 1003",
    )
    .get(),
  { puuid: ALICE, champion_id: 15 },
);

// ---- snapshot → delete an account → restore ----
await openDb("imported");
const snapshot = await createBackup("manual");
assert.equal(snapshot.games, 4);

const deleted = deleteSavedSummoner(ALICE);
assert.deepEqual(deleted, { deletedGames: 3, deletedTrackedRows: 4 });
assert.equal(db.prepare("SELECT 1 FROM summoner WHERE puuid = ?").get(ALICE), undefined);
for (const name of tables()) {
  const columns = (db.pragma(`table_info(${name})`) as { name: string }[]).map((c) => c.name);
  // ladder_uploads only remembers ids, so a deleted match is never sent twice
  if (!columns.includes("game_id") || name === "ignored_games" || name === "ladder_uploads")
    continue;
  const left = db
    .prepare(`SELECT COUNT(*) AS n FROM ${name} WHERE game_id IN (1001, 1002, 1004)`)
    .get() as { n: number };
  assert.equal(left.n, 0, `${name} still holds rows of a deleted game`);
}
assert.equal((db.prepare("SELECT COUNT(*) AS n FROM games").get() as { n: number }).n, 1);
assert.ok(
  (
    db.prepare("SELECT COUNT(*) AS n FROM match_participants WHERE game_id = 1003").get() as {
      n: number;
    }
  ).n === 10,
  "Bob's game keeps its players",
);

assert.deepEqual(await restoreBackup(snapshot.file), { games: 4 });
assert.deepEqual(fingerprint(), original);

// ---- compressed and pre-compression snapshots ----
assert.match(snapshot.file, /-manual-4g\.db\.gz$/);
const inBackups = (file: string) => path.join(getBackupDir(), file);
const files = () => listBackups().map((backup) => backup.file);
const legacy = "matches-2020-01-01T00-00-00-manual.db";
const plain = zlib.gunzipSync(fs.readFileSync(inBackups(snapshot.file)));
const putLegacy = () => fs.writeFileSync(inBackups(legacy), plain);
putLegacy();
assert.deepEqual(
  listBackups().map((backup) => backup.games),
  [4, 4],
);
assert.deepEqual(await restoreBackup(legacy), { games: 4 });
assert.deepEqual(fingerprint(), original);

const dead = inBackups("matches-2020-01-01T00-00-00-auto.db.part");
fs.writeFileSync(dead, "cut off");
const monthly = await createBackup("monthly");
assert.ok(!fs.existsSync(dead));
assert.deepEqual(files().sort(), [legacy, snapshot.file, monthly.file].sort()); // the plain .db stays

// Called off: nothing changes
deleteSavedSummoner(ALICE);
assert.equal(await restoreBackup(snapshot.file, async () => false), null);
assert.equal((db.prepare("SELECT COUNT(*) AS n FROM games").get() as { n: number }).n, 1);

// The "before restore" snapshot shares the slot of the file being restored, which stays because it
// holds over twice the games
const restored = await restoreBackup(snapshot.file, async () => {
  await createBackup("pre-restore");
  return true;
});
assert.deepEqual(restored, { games: 4 });
assert.deepEqual(fingerprint(), original);
assert.ok(files().includes(snapshot.file));
assert.equal(files().length, 4); // pre-restore, the fuller manual one, monthly and the plain .db

// ---- recovery from a damaged database, from either kind of snapshot ----
// The one-game "before restore" snapshot is the newest whenever a second ticks over before it
for (const file of files()) if (file.includes("-pre-restore-")) fs.rmSync(inBackups(file));
for (const kind of [".db.gz", ".db"]) {
  if (kind === ".db") {
    putLegacy();
    for (const file of files()) if (file !== legacy) fs.rmSync(inBackups(file));
  }
  closeDatabase();
  const dbFile = path.join(getDbDir(), "matches.db");
  fs.writeFileSync(dbFile, "not a database".repeat(1000));
  fs.rmSync(`${dbFile}-wal`, { force: true });
  await initDatabaseWithRecovery();
  const report = getRecoveryReport();
  assert.ok(report?.restoredFrom?.endsWith(kind), JSON.stringify(report));
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM games").get() as { n: number }).n, 4);
}

// A deleted file with snapshots on disk is restored, not started empty
closeDatabase();
for (const suffix of ["", "-wal", "-shm"]) {
  fs.rmSync(path.join(getDbDir(), `matches.db${suffix}`), { force: true });
}
await initDatabaseWithRecovery();
assert.equal(getRecoveryReport()?.problem, "missing");
assert.equal((db.prepare("SELECT COUNT(*) AS n FROM games").get() as { n: number }).n, 4);

// The background check leaves a recent result alone. Without a clean answer (no thread can start in
// this test) the next start checks for itself.
for (const [hoursAgo, checksAtStart] of [
  [1, false],
  [5, true],
] as const) {
  setSetting("last_quick_check", String(Date.now() - hoursAgo * 3_600_000));
  await renewQuickCheck();
  closeDatabase();
  let checkedAtStart = false;
  await initDatabaseWithRecovery(undefined, () => (checkedAtStart = true));
  assert.equal(checkedAtStart, checksAtStart, `checked ${hoursAgo} h ago`);
  assert.equal(getRecoveryReport(), null);
}

// A scheduled copy of a damaged database is refused, so it can't push out a good one
db.exec("CREATE TABLE damaged (n); INSERT INTO damaged VALUES (NULL)");
db.unsafeMode(true).pragma("writable_schema = ON");
db.exec(
  "UPDATE sqlite_master SET sql = 'CREATE TABLE damaged (n NOT NULL)' WHERE name = 'damaged'",
);
db.pragma("writable_schema = OFF");
db.unsafeMode(false);
const goodFiles = files();
for (const reason of ["auto", "monthly"] as const) {
  await assert.rejects(createBackup(reason), /integrity check failed/, reason);
}
assert.deepEqual(files(), goodFiles);
db.exec("DROP TABLE damaged");

// A snapshot taken with automatic backups off doesn't switch them off again
setSetting("auto_backup", "false");
const switchedOff = await createBackup("manual");
setSetting("auto_backup", "true");
await restoreBackup(switchedOff.file);
assert.equal(getSetting("auto_backup"), "true");

// ...and an account hidden after the snapshot stays hidden
const beforeHiding = await createBackup("manual");
setSetting("hidden_accounts", '["hidden-later"]');
await restoreBackup(beforeHiding.file);
assert.equal(getSetting("hidden_accounts"), '["hidden-later"]');
setSetting("hidden_accounts", "");

// ---- a v33 database comes up to v34 with every row ----
await openDb("v33");
await seed();
// v34 drops an event's raw_json only where raw_gz holds the same timeline
db.prepare("UPDATE match_timeline_status SET raw_gz = ? WHERE raw_gz IS NULL").run(
  zlib.gzipSync("{}"),
);
// A v33 summoner has no account data columns: the upgrade adds them empty
const ACCOUNT_DATA = [
  "mastery_full_json",
  "challenges_json",
  "honor_json",
  "riot_data_at",
  "client_data_at",
];
db.exec(`UPDATE summoner SET ${ACCOUNT_DATA.map((c) => `${c} = NULL`).join(", ")}`);
const beforeUpgrade = fingerprint();
for (const column of ACCOUNT_DATA) db.exec(`ALTER TABLE summoner DROP COLUMN ${column}`);
// Back to the v33 layout: challenges in a table of their own, timelines with rowids and raw_json
db.exec(`
  CREATE TABLE v33_challenges AS SELECT * FROM match_participant_challenges;
  DROP VIEW match_participant_challenges;
  DELETE FROM match_challenge_values;
  DELETE FROM match_challenge_names;
  CREATE TABLE match_participant_challenges (
    game_id INTEGER NOT NULL, participant_id INTEGER NOT NULL, challenge_key TEXT NOT NULL, value REAL,
    PRIMARY KEY (game_id, participant_id, challenge_key),
    FOREIGN KEY (game_id) REFERENCES games(game_id) ON DELETE CASCADE
  );
  INSERT INTO match_participant_challenges SELECT * FROM v33_challenges;
  DROP TABLE v33_challenges;
  CREATE TABLE v33_frames AS SELECT * FROM match_timeline_frames;
  DROP TABLE match_timeline_frames;
  ALTER TABLE v33_frames RENAME TO match_timeline_frames;
  CREATE TABLE v33_events AS SELECT *, '{"type":"CHAMPION_KILL"}' AS raw_json FROM match_timeline_events;
  DROP TABLE match_timeline_events;
  ALTER TABLE v33_events RENAME TO match_timeline_events;
  PRAGMA user_version = 33;
`);
// The monthly slot, so the backup taken ahead of the upgrade leaves it alone
const oldSnapshot = await createBackup("monthly");
await openDb("v33");
assert.equal(db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
const shape = (name: string) =>
  db.prepare("SELECT type, sql FROM sqlite_master WHERE name = ?").get(name) as {
    type: string;
    sql: string;
  };
assert.equal(shape("match_participant_challenges").type, "view");
for (const table of ["match_timeline_frames", "match_timeline_events"]) {
  assert.match(shape(table).sql, /WITHOUT ROWID/);
}
assert.ok(
  !(db.pragma("table_info(match_timeline_events)") as { name: string }[]).some(
    (c) => c.name === "raw_json",
  ),
);
assert.deepEqual(fingerprint(), beforeUpgrade);
assert.ok(listBackups().some((backup) => backup.reason === "pre-migration-34"));
assert.equal(getSetting("vacuum_pending"), null);
// Writing a known counter again replaces its value and keeps its name's id
const names = () => db.prepare("SELECT id, name FROM match_challenge_names ORDER BY id").all();
const namesBefore = names();
db.prepare("INSERT OR REPLACE INTO match_participant_challenges VALUES (1001, 1, 'kda', 42)").run();
assert.deepEqual(names(), namesBefore);
assert.equal(
  db
    .prepare(
      "SELECT value FROM match_participant_challenges WHERE game_id = 1001 AND participant_id = 1 AND challenge_key = 'kda'",
    )
    .pluck()
    .get(),
  42,
);

// No room to upgrade an older snapshot: refused before anything is asked or replaced
const statfs = fs.statfsSync;
fs.statfsSync = (() => ({ bavail: -1e12, bsize: 1 })) as unknown as typeof fs.statfsSync;
let asked = false;
await assert.rejects(
  restoreBackup(oldSnapshot.file, async () => (asked = true)),
  /Nothing was changed/,
);
fs.statfsSync = statfs;
assert.equal(asked, false);
assert.equal(db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
assert.deepEqual(await restoreBackup(oldSnapshot.file), { games: 4 });
assert.deepEqual(fingerprint(), beforeUpgrade);

// ---- Rift Rating upgrades an old schema which genuinely lacks all three breakdown columns ----
for (const version of [6, 36]) {
  const name = `rating-v${version}`;
  await openDb(name);
  await seed();
  for (const table of ["player_stats", "tracked_game_stats", "match_participants"]) {
    db.exec(`ALTER TABLE ${table} DROP COLUMN score_breakdown_json`);
    db.exec(`UPDATE ${table} SET score = 7.3 WHERE game_id = 1001`);
  }
  if (version === 6) db.exec("DELETE FROM player_stats WHERE game_id = 1001");
  db.pragma(`user_version = ${version}`);
  await openDb(name);
  assert.equal(db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
  for (const table of ["player_stats", "tracked_game_stats", "match_participants"]) {
    const row = db
      .prepare(`SELECT score, score_breakdown_json FROM ${table} WHERE game_id = 1001 LIMIT 1`)
      .get() as { score: number; score_breakdown_json: string | null } | undefined;
    assert.ok(row, `v${version} ${table}`);
    if (version === 6) assert.ok(row.score_breakdown_json, `rebuild v6 ${table}`);
    else assert.deepEqual(row, { score: 73, score_breakdown_json: null });
  }
}

// A failed v37 snapshot stops the upgrade without triggering corruption recovery.
await openDb("rating-backup-error");
await seed();
db.pragma("user_version = 36");
const backupPath = path.join(getDbDir(), "not-a-backup-directory");
fs.writeFileSync(backupPath, "occupied");
setLocations({ backupDir: backupPath });
closeDatabase();
await assert.rejects(() => initDatabaseWithRecovery(), { code: "MIGRATION_FAILED" });
assert.equal(getRecoveryReport(), null);
assert.equal(db.pragma("user_version", { simple: true }), 36);
assert.equal(db.prepare("SELECT COUNT(*) FROM games LIMIT 1").pluck().get(), 4);

// ---- Arena placement stays consistent across stored history, details, and participants ----
await openDb("arena-result");
await seed();
const arenaGameIds: number[] = [];
for (const [teams, size, queue, cutoff] of [
  [4, 2, 1700, 2],
  [6, 3, 1740, 3],
  [8, 2, 1750, 4],
]) {
  const arenaId = 7020 + teams;
  const baseGame = game(arenaId, ALICE, BOB);
  const arena = {
    ...baseGame,
    gameMode: "CHERRY",
    queueId: queue,
    participants: Array.from({ length: teams * size }, (_, i) => {
      const placement = Math.floor(i / size) + 1;
      return {
        ...baseGame.participants[i % 10],
        puuid: i === (cutoff - 1) * size ? ALICE : i === cutoff * size ? BOB : `arena-p${i}`,
        participantId: i + 1,
        playerSubteamId: placement,
        playerSubteamPlacement: placement,
        win: placement > cutoff,
        ...(i === 0 ? {} : { damageSelfMitigated: i === 1 ? 0 : 1000 }),
      };
    }),
  };
  assert.ok(insertGameFull(arena, ALICE, "lcu"));
  assert.ok(insertGameFull(arena, BOB, "lcu"));
  assert.equal(getMatchDetail(arenaId)?.stats?.win, 1, `ingest ${teams}×${size}`);
  assert.equal(getMatchDetail(arenaId, BOB)?.stats?.win, 0);
  arenaGameIds.push(arenaId);
}
for (const table of ["player_stats", "tracked_game_stats", "match_participants"]) {
  db.exec(`UPDATE ${table} SET win = 1 - win`);
}
setSetting("score_formula_version", "old");
assert.ok(await checkScoreBackfill());
for (const arenaId of arenaGameIds) {
  const detail = getMatchDetail(arenaId);
  assert.ok(detail);
  assert.equal(detail.stats?.win, 1);
  assert.equal(getMatchDetail(arenaId, BOB)?.stats?.win, 0);
  assert.deepEqual(
    detail.participants.slice(0, 3).map((p) => p.damageSelfMitigated),
    [null, 0, 1000],
  );
  const inputRows = db
    .prepare(
      `SELECT game_id, ${SCORE_ROW_COLUMNS} FROM match_participants WHERE game_id = ? ORDER BY participant_id LIMIT 18`,
    )
    .all(arenaId) as ScoreRow[];
  assert.deepEqual(
    scoreInputsFromRows(inputRows)
      .slice(0, 3)
      .map((p) => p.damageSelfMitigated),
    [null, 0, 1000],
  );
  assert.equal(detail.participants.find((p) => p.puuid === ALICE)?.win, true);
  assert.equal(detail.participants.find((p) => p.puuid === BOB)?.win, false);
}
assert.equal(getMatchHistory(10, 0, { queue: ARENA_QUEUE_IDS, result: "win" }).total, 3);
// A lean list is the same games without what needs the stored payload
{
  const lean = getMatchHistory(10, 0, { queue: ARENA_QUEUE_IDS, lean: true }).matches;
  const full = getMatchHistory(10, 0, { queue: ARENA_QUEUE_IDS }).matches;
  // Stats-only rows drop payload and breakdown work, not games or the figures whole-history reads use
  const slim = getMatchHistory(10, 0, { queue: ARENA_QUEUE_IDS, statsOnly: true }).matches;
  const figures = (m: (typeof slim)[number]) =>
    [m.game_id, m.win, m.kills, m.deaths, m.assists, m.score, m.total_damage_dealt].join();
  assert.deepEqual(slim.map(figures), full.map(figures));
  assert.deepEqual(
    lean.map((m) => m.game_id),
    full.map((m) => m.game_id),
  );
  assert.ok(lean.every((m) => m.rune_ids === null && m.cs === 0));
}
assert.equal(
  getMatchHistory(10, 0, { queue: ARENA_QUEUE_IDS, account: BOB, result: "loss" }).total,
  3,
);

// A committed Live update invalidates an already cached dashboard for that history.
const liveId = 7030;
assert.ok(insertGameFull(game(liveId, ALICE, BOB), ALICE, "lcu"));
const livePayload = {
  snapshot: {
    fetchedAt: 0,
    state: "in-game" as const,
    gameflowPhase: "InProgress",
    game: null,
    me: null,
    players: [],
    events: [],
    raw: {},
  },
  series: [],
};
setCachedDashboard("live-test", reads.getHomeDashboard(ALICE, "full", undefined));
assert.ok(getCachedDashboard("live-test"));
// A checkpoint keeps the cache, the save at game end clears it
saveLiveGameData(liveId, ALICE, livePayload);
assert.ok(getCachedDashboard("live-test"));
saveLiveGameData(liveId, ALICE, livePayload, true);
assert.equal(getCachedDashboard("live-test"), undefined);

// The Timeline identity comes from participantId and PUUID, not roster order.
{
  const roster = Array.from({ length: 10 }, (_, i) => ({
    participantId: i + 1,
    puuid: `sample-${i}`,
    riotId: "",
    championId: i === 0 ? 200 : i + 1,
    teamId: i < 5 ? 100 : 200,
  }));
  const samples = new Map<string, Record<string, number>>();
  const frames = [
    {
      timestamp: 60_000,
      participantFrames: Object.fromEntries(
        roster.map(({ participantId }) => [
          participantId,
          {
            participantId,
            currentGold: participantId === 10 ? 1800 : 0,
            championStats: {
              healthMax: 2000,
              armor: 50,
              healthRegen: 32,
              abilityHaste: 500,
              powerMax: participantId === 1 ? 25000 : 800,
            },
          },
        ]),
      ),
    },
  ];
  const sample = (puuid: string) => {
    const stats = {};
    samples.set(puuid, stats);
    return stats;
  };
  collectTimelineRaw({ participants: roster.toReversed(), frames }, roster, sample);
  assert.equal(samples.size, 10);
  assert.deepEqual(samples.get("sample-9"), {
    raw_maxHealth: 2000,
    raw_armor: 50,
    raw_healthRegenRate: 3.2,
    raw_resourceMax: 800,
    raw_effectiveHpPhysical: 3000,
    raw_gold: 1800,
  });
  assert.equal(samples.get("sample-0")?.raw_gold, 0);
  assert.equal(samples.get("sample-0")?.raw_resourceMax, undefined);
  const identified = new Map(samples);
  samples.clear();
  collectTimelineRaw({ frames }, roster, sample);
  assert.equal(samples.size, 0);
  collectTimelineRaw({ frames }, roster, sample, true);
  assert.deepEqual(samples, identified);
  for (const invalid of [{ puuid: "" }, { participantId: 11 }, { participantId: 1.5 }]) {
    samples.clear();
    collectTimelineRaw(
      { frames },
      [{ ...roster[0], ...invalid }, ...roster.slice(1)],
      sample,
      true,
    );
    assert.equal(samples.size, 0);
  }

  const live = normalizeLiveSnapshot(
    {
      gameData: { gameTime: 180 },
      allPlayers: roster.map((p) => ({
        riotId: `${p.puuid}#TEST`,
        puuid: p.puuid,
        team: p.teamId === 100 ? "ORDER" : "CHAOS",
        items: [{ itemID: 1001, price: 1, count: 1 }],
      })),
    },
    { gameId: 1, queueId: 450, phase: "InProgress", roster: [] },
    0,
  );
  const itemSamples = new Map<string, Record<string, number>>();
  collectItemRaw(
    {
      snapshot: live,
      series: [],
      itemLog: roster.flatMap(({ puuid }) => [
        { p: `${puuid}#TEST`, t: 60, id: 1001, d: 1 },
        { p: `${puuid}#TEST`, t: 90, id: 1001, d: -1 },
        { p: `${puuid}#TEST`, t: 90, id: 3001, d: 1 },
        { p: `${puuid}#TEST`, t: 120, id: 3001, d: -1 },
        { p: `${puuid}#TEST`, t: 120, id: 1001, d: 1 },
      ]),
    },
    roster,
    new Map([
      [1001, 300],
      [3001, 2700],
    ]),
    (puuid) => {
      const stats = {};
      itemSamples.set(puuid, stats);
      return stats;
    },
  );
  assert.equal(itemSamples.size, 10);
  assert.equal(itemSamples.get("sample-9")?.raw_itemValue, 2700);
}

// Both source shapes report independent CC counters. Only an explicit zero normalizes to zero.
const ccRows = participantRowsFromRaw({
  participants: [
    { timeCCingOthers: 6, totalTimeCCDealt: 35 },
    { stats: { timeCCingOthers: 8, totalTimeCrowdControlDealt: 42 } },
    {
      stats: { timeCCingOthers: 0, totalTimeCrowdControlDealt: 0 },
      timeCCingOthers: 9,
      totalTimeCCDealt: 47,
    },
    {},
  ],
});
assert.deepEqual(
  ccRows.map((row) => [row.time_cc_others, row.total_cc_dealt]),
  [
    [6, 35],
    [8, 42],
    [0, 0],
    [null, null],
  ],
);

// ---- a game stored from a searched player's history becomes Alice's own once she fetches it ----
await openDb("adopt-foreign");
await seed();
// Bob picked augment 111, Alice 222
const searched = game(3001, BOB, ALICE);
const withoutTelemetry = searched.participants.map(
  ({ timeCCingOthers: _cc, ...participant }) => participant,
);
Object.assign(withoutTelemetry[0], { playerAugment1: 111 });
Object.assign(withoutTelemetry[5], { playerAugment1: 222 });
const sparseMatch = { ...searched, participants: withoutTelemetry };
assert.equal(getMatchDetail(3001), null);
assert.ok(insertGameFull(sparseMatch, BOB, "search-import", true));
assert.equal(gameExists(3001, true), false);
assert.equal(getAllKnownGameIds().has(3001), false);
assert.equal(getKnownGameIdsForPuuid(ALICE).has(3001), false);
assert.ok(getMatchDetail(3001)?.participants.length);
assert.equal(getMatchDetail(3001)?.stats, undefined);
const storedPayload = () =>
  db.prepare("SELECT raw_gz FROM games WHERE game_id = 3001 LIMIT 1").pluck().get();
const payloadBeforeAdoption = storedPayload();
db.prepare(
  "UPDATE match_participants SET time_cc_others = 10, total_cc_dealt = 40, total_heal_on_teammates = 20, total_damage_shielded_on_teammates = 30 WHERE game_id = 3001",
).run();
const ownMatch = {
  ...sparseMatch,
  participants: withoutTelemetry.map((participant, index) => {
    const value = index === 0 ? 0 : index === 1 ? 7 : undefined;
    return {
      ...participant,
      timeCCingOthers: value,
      totalTimeCCDealt: value == null ? undefined : value * 2,
      totalHealsOnTeammates: value,
      totalDamageShieldedOnTeammates: value,
    };
  }),
};
const savedTelemetry = () =>
  db
    .prepare(
      "SELECT time_cc_others, total_cc_dealt, total_heal_on_teammates, total_damage_shielded_on_teammates FROM match_participants WHERE game_id = 3001 AND participant_id IN (1, 2, 6) ORDER BY participant_id",
    )
    .raw()
    .all();
assert.ok(insertGameFull(ownMatch, ALICE, "lcu"));
assert.equal(gameExists(3001, true), true);
assert.equal(getAllKnownGameIds().has(3001), true);
assert.equal(getKnownGameIdsForPuuid(ALICE).has(3001), true);
assert.deepEqual(storedPayload(), payloadBeforeAdoption);
const expectedTelemetry = [
  [0, 0, 0, 0],
  [7, 14, 7, 7],
  [10, 40, 20, 30],
];
assert.deepEqual(savedTelemetry(), expectedTelemetry);
assert.equal(rebuildParticipantsFromPayloads([3001]).normalized, 1);
assert.deepEqual(savedTelemetry(), expectedTelemetry);
assert.deepEqual(db.prepare("SELECT augment_id FROM game_augments WHERE game_id = 3001").all(), [
  { augment_id: 222 },
]);
assert.deepEqual(db.prepare("SELECT puuid, source FROM games WHERE game_id = 3001").get(), {
  puuid: ALICE,
  source: "lcu",
});
assert.equal(
  (db.prepare("SELECT COUNT(*) AS n FROM player_stats WHERE game_id = 3001").get() as { n: number })
    .n,
  1,
);

// An EOG block can enrich a partial match, but only the match roster determines rating ranks.
await openDb("eog-lobby");
for (const [gameId, complete, hasEog] of [
  [3211, true, false],
  [3212, false, true],
] as const) {
  const match = { ...game(gameId, ALICE, BOB), gameEndedInSurrender: !complete };
  if (!complete) match.participants.pop();
  assert.ok(insertGameFull(match, ALICE, "lcu"));
  if (hasEog) {
    savePostGameData(gameId, ALICE, "eog", {
      experienceEarned: 200,
      currentLevel: 42,
      previousLevel: 41,
      teams: [{ players: [{ puuid: ALICE, stats: { baronKills: 0 } }] }],
    });
  }
  await recalculateAllScores();
  const players = getMatchParticipants(gameId);
  const detail = getMatchDetail(gameId);
  assert.ok(detail);
  assert.equal(detail.surrender, !complete);
  assert.ok(!("raw_gz" in detail.game));
  assert.deepEqual(detail.participants, players);
  assert.deepEqual(detail.accountXp, hasEog ? { earned: 200, level: 42, levelBefore: 41 } : null);
  assert.equal(players.length, complete ? 10 : 9);
  const own = players.find((player) => player.puuid === ALICE);
  assert.ok(own);
  assert.deepEqual(own.eog, hasEog ? { baronKills: 0 } : null);
  const rating = readRating(own.score_breakdown_json);
  assert.ok(rating);
  assert.equal(rating.lobbyRank?.size, complete ? 10 : undefined);
  if (!complete) assert.equal(rating.badge, null);
}
for (const raw of [
  Buffer.from("invalid gzip"),
  zlib.gzipSync('{"participants":{}}'),
  zlib.gzipSync('{"info":{"participants":[null]}}'),
]) {
  db.prepare("UPDATE games SET raw_gz = ? WHERE game_id = 3212").run(raw);
  const damagedDetail = getMatchDetail(3212);
  assert.ok(damagedDetail);
  assert.equal(damagedDetail.surrender, false);
  assert.equal(damagedDetail.participants.length, 9);
  assert.equal(damagedDetail.accountXp?.earned, 200);
}
const fullDashboard = reads.getDashboardData({ account: ALICE, queue: 450 }, "full");
const homeSummary = reads.getHomeDashboard(ALICE, "full", 450).summary;
assert.equal(fullDashboard.killParticipation, 7 / 10);
assert.equal(fullDashboard.damageShare, 20_000 / 101_000);
assert.equal(homeSummary.totalGames, fullDashboard.totalGames);
assert.equal(homeSummary.teamAvgScore, fullDashboard.teamAvgScore);

const olderPayload = game(3213, ALICE, BOB);
Object.assign(olderPayload.participants[0], { spell1Casts: 0 });
assert.ok(insertGameFull(olderPayload, ALICE, "lcu"));
refreshParticipantTelemetry({
  gameId: 3213,
  participants: [{ participantId: 1, summoner1Casts: 11, totalHealsOnTeammates: 0 }],
});
savePostGameData(3213, ALICE, "eog", {
  teams: [
    {
      players: [
        { puuid: ALICE, stats: { spell1Casts: 30, dangerPings: 4, totalHealsOnTeammates: 500 } },
      ],
    },
  ],
});
const laterStats = db
  .prepare(`
  SELECT spell1_casts, summoner1_casts, danger_pings, total_heal_on_teammates
  FROM match_participants WHERE game_id = 3213 AND participant_id = 1
`)
  .raw();
assert.deepEqual(laterStats.get(), [0, 11, 4, 0]);
Object.assign(olderPayload.participants[0], { summoner1Casts: 3, totalHealsOnTeammates: 10 });
db.prepare("UPDATE games SET raw_gz = ? WHERE game_id = 3213").run(
  zlib.gzipSync(JSON.stringify(olderPayload)),
);
assert.equal(rebuildGamesFromRaw([3213]).rebuilt, 1);
// A repair replaces a stored zero with what the payload holds, other saved values stay
assert.deepEqual(laterStats.get(), [0, 11, 4, 10]);
// A renamed account keeps its row, though the stored game holds another id and the old name
upsertSummoner({ puuid: ALICE, gameName: "Player0", tagLine: "EUNE", platform: "EUN1" }, "lcu");
Object.assign(olderPayload.participants[0], { puuid: "old-id", riotIdGameName: "OldName" });
db.prepare("UPDATE games SET raw_gz = ? WHERE game_id = 3213").run(
  zlib.gzipSync(JSON.stringify(olderPayload)),
);
assert.equal(rebuildGamesFromRaw([3213]).rebuilt, 1);
assert.equal(
  db
    .prepare("SELECT puuid FROM match_participants WHERE game_id = 3213 AND participant_id = 1")
    .pluck()
    .get(),
  ALICE,
);

// ---- a file that breaks off halfway still gets the repairs after its games ----
const whole = zlib.gunzipSync(fs.readFileSync(exportFile));
const cutFile = path.join(base, "export-cut.json.gz");
fs.writeFileSync(cutFile, zlib.gzipSync(whole).subarray(0, -16));
await openDb("cut");
setSetting("puuid_reconciled_v1", "0");
await assert.rejects(importData(cutFile));
// Set again by reconcileOwnerPuuids, which only the repairs after the import run
assert.equal(getSetting("puuid_reconciled_v1"), "1");

// ---- an import that only renames an existing account still matches owners ----
await openDb("rename");
await importData(exportFile);
const renamedLines = zlib.gunzipSync(fs.readFileSync(exportFile)).toString("utf8").split("\n");
const renamedFile = path.join(base, "export-renamed.json.gz");
const renamedAt = renamedLines.findIndex(
  (line) => line.startsWith('{"type":"summoner"') && line.includes(ALICE),
);
assert.ok(renamedAt >= 0);
renamedLines[renamedAt] = renamedLines[renamedAt].replace(
  /"game_name":"[^"]*"/,
  '"game_name":"Renamed"',
);
fs.writeFileSync(renamedFile, zlib.gzipSync(renamedLines.join("\n")));
// A stale row that only matches the new name: owner matching has to run to rewrite it
const aliceTag = (
  db.prepare("SELECT tag_line FROM summoner WHERE puuid = ?").get(ALICE) as {
    tag_line: string | null;
  }
).tag_line;
const staleRow = db
  .prepare("SELECT rowid AS id FROM match_participants WHERE puuid = ? LIMIT 1")
  .get(BOB) as { id: number };
db.prepare("UPDATE match_participants SET game_name = 'Renamed', tag_line = ? WHERE rowid = ?").run(
  aliceTag,
  staleRow.id,
);
setSetting("puuid_reconciled_v1", "1");
assert.equal((await importData(renamedFile)).imported, 0);
assert.equal(
  (
    db.prepare("SELECT puuid FROM match_participants WHERE rowid = ?").get(staleRow.id) as {
      puuid: string;
    }
  ).puuid,
  ALICE,
);

// ---- a file with only a new tracked row for a stored game hands the game to its owner ----
await openDb("tracked-only");
await importData(exportFile);
const exportLines = zlib.gunzipSync(fs.readFileSync(exportFile)).toString("utf8").split("\n");
// The export keeps a second account's row only for a game another account owns
const trackedLine = exportLines.find((line) => line.startsWith('{"type":"trackedAccount"'));
assert.ok(trackedLine);
const trackedRow = JSON.parse(trackedLine).data as { game_id: number; puuid: string };
const trackedFile = path.join(base, "export-tracked.json.gz");
fs.writeFileSync(trackedFile, zlib.gzipSync([exportLines[0], trackedLine].join("\n")));
db.prepare("DELETE FROM tracked_game_stats WHERE game_id = ? AND puuid = ?").run(
  trackedRow.game_id,
  trackedRow.puuid,
);
db.prepare("UPDATE games SET puuid = 'unsaved-owner' WHERE game_id = ?").run(trackedRow.game_id);
assert.equal((await importData(trackedFile)).imported, 0);
assert.equal(
  (
    db.prepare("SELECT puuid FROM games WHERE game_id = ?").get(trackedRow.game_id) as {
      puuid: string;
    }
  ).puuid,
  trackedRow.puuid,
);

// ---- timelines go in 40 rows per statement, with the tail one by one ----
const timelineOf = (frames: number, events: number) => ({
  info: {
    frames: Array.from({ length: frames }, (_, frame) => ({
      timestamp: frame * 60000,
      participantFrames: { 1: { participantId: 1, totalGold: 500 + frame } },
      events:
        frame === 0
          ? Array.from({ length: events }, (_, n) => ({
              type: "CHAMPION_KILL",
              timestamp: 1000 + n,
              killerId: 1,
              victimId: 6,
            }))
          : [],
    })),
  },
});
const rowCounts = () =>
  db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM match_timeline_frames WHERE game_id = 1001) AS frames,
              (SELECT COUNT(*) FROM match_timeline_events WHERE game_id = 1001) AS events`,
    )
    .get();
for (const [frames, events] of [
  [41, 80],
  [80, 41],
  [3, 0],
]) {
  const raw = timelineOf(frames, events);
  writeTimeline(1001, parseTimeline(raw), zlib.gzipSync(JSON.stringify(raw)), 1);
  assert.deepEqual(rowCounts(), { frames, events });
  // Written again, the rows replace the earlier ones
  writeTimeline(1001, parseTimeline(raw), zlib.gzipSync(JSON.stringify(raw)), 1);
  assert.deepEqual(rowCounts(), { frames, events });
}

// ---- favorites survive a second import of the same file ----
const favorites = () => db.prepare("SELECT game_id, favorite FROM games ORDER BY 1").all();
const favoritesBefore = favorites();
assert.ok(favoritesBefore.some((game) => (game as { favorite: number }).favorite === 1));
await importData(exportFile);
assert.deepEqual(favorites(), favoritesBefore);

// ---- Folder replacement preserves commits present only in the old destination's WAL ----
for (const outcome of ["success", "backup-error", "rename-error", "interrupted"]) {
  await openDb(`folder-${outcome}`);
  closeDatabase();
  const destination = path.join(getDataDir(), "matches.db");
  const source = path.join(path.dirname(getDataDir()), "source");
  fs.mkdirSync(source);
  setLocations({ dbDir: source, backupDir: source });
  await initDatabase();
  assert.ok(insertGameFull(game(4001, ALICE, BOB), ALICE, "lcu"));

  const walFixture = path.join(source, "wal-fixture.db");
  const writer = new Database(walFixture);
  writer.pragma("journal_mode = WAL");
  writer.pragma("wal_autocheckpoint = 0");
  writer.exec("CREATE TABLE games (game_id INTEGER PRIMARY KEY)");
  writer.pragma("wal_checkpoint(TRUNCATE)");
  writer.exec("INSERT INTO games VALUES (4999)");
  fs.copyFileSync(walFixture, destination);
  fs.copyFileSync(`${walFixture}-wal`, `${destination}-wal`);
  writer.close();

  if (outcome === "success") {
    // A backup starts while the question is open, and a writer while the move waits for that backup
    const backup = Database.prototype.backup;
    let writing: string | null = null;
    Database.prototype.backup = async function (file, options) {
      const done = await backup.call(this, file, options);
      // Long enough for the move to reach its checks
      await new Promise((resolve) => setTimeout(resolve, 300));
      writing = "Other job";
      return done;
    };
    setOutsideWriter(() => writing);
    const ask = dialog.showMessageBox;
    let running: Promise<unknown> | undefined;
    dialog.showMessageBox = async () => {
      running = createBackup("manual");
      return { response: 2, checkboxChecked: false };
    };
    try {
      assert.deepEqual(await changeDbFolder(new BrowserWindow(), true), {
        status: "error",
        message: "The database cannot be moved while Other job is running",
      });
      await running;
    } finally {
      dialog.showMessageBox = ask;
      Database.prototype.backup = backup;
      setOutsideWriter(() => null);
    }
  }

  const rename = fs.renameSync;
  const openIds = (file: string) => {
    const connection = new Database(file, { readonly: true, fileMustExist: true });
    try {
      return connection.prepare("SELECT game_id FROM games").pluck().all();
    } finally {
      connection.close();
    }
  };
  if (outcome === "rename-error" || outcome === "interrupted") {
    fs.renameSync = (from, to) => {
      if (
        from === `${destination}.part` ||
        (outcome === "interrupted" && from === `${destination}.old`)
      ) {
        throw new Error("test: replacement rename failed");
      }
      rename(from, to);
    };
  }
  if (outcome === "backup-error") {
    const backup = Database.prototype.backup;
    Database.prototype.backup = function (file, options) {
      if (this.name === destination) return Promise.reject(new Error("test: old backup failed"));
      return backup.call(this, file, options);
    };
    try {
      assert.deepEqual(await changeDbFolder(new BrowserWindow(), true), {
        status: "error",
        message: "test: old backup failed",
      });
    } finally {
      Database.prototype.backup = backup;
    }
  } else {
    try {
      const result = await changeDbFolder(new BrowserWindow(), true);
      assert.equal(result.status, outcome === "success" ? "ok" : "error");
    } finally {
      fs.renameSync = rename;
    }
  }

  if (outcome === "success") {
    const preserved = fs
      .readdirSync(path.dirname(destination))
      .filter((name) => name.startsWith("matches.db.old-"));
    assert.equal(preserved.length, 1);
    assert.deepEqual(openIds(path.join(path.dirname(destination), preserved[0])), [4999]);
    assert.deepEqual(openIds(destination), [4001]);
  } else {
    assert.equal(getLocations().dbDir, source);
    if (outcome === "interrupted") {
      assert.equal(fs.existsSync(destination), false);
      assert.deepEqual(openIds(`${destination}.old`), [4999]);
      setLocations({});
      assert.equal(ensureDbFolderAvailable(), true);
      assert.equal(fs.existsSync(`${destination}.old`), false);
    }
    assert.deepEqual(openIds(destination), [4999]);
    assert.equal(fs.existsSync(`${destination}.part`), false);
  }
}

// ---- Recent form: the 30 latest games, oldest first ----
await openDb("recent-form");
await seed();
for (let gameId = 2001; gameId <= 2032; gameId++) {
  assert.ok(insertGameFull(game(gameId, ALICE, "x"), ALICE, "lcu"));
}
const recent = getTrendsData(undefined, ALICE).streaks.recentGames;
assert.deepEqual(
  recent.map((g) => g.gameId),
  Array.from({ length: 30 }, (_, i) => 2003 + i),
);
assert.deepEqual(recent[29], {
  gameId: 2032,
  championId: 10,
  playedAt: 1_760_000_000_000 + 2032,
  win: true,
  kills: 0,
  deaths: 3,
  assists: 7,
  score: recent[29].score,
});
// The data behind the month charts and the session squares
const trends = getTrendsData(undefined, ALICE);
// The six parts of the range: all seeded games fall into the first, a week reaches none
assert.equal(trends.combatSeries.length, 1);
assert.deepEqual(getTrendsData(undefined, ALICE, "7d").combatSeries, []);
assert.equal(trends.recentSessions[0].results.length, trends.recentSessions[0].games);
// The ranked session lists cover the whole range, each sorted by its own measure
const { best, mostGames, longest } = trends.sessionRanks;
assert.ok(mostGames.length > 0 && mostGames.length <= 10);
assert.ok(mostGames.every((s, i) => i === 0 || mostGames[i - 1].games >= s.games));
assert.ok(longest.every((s, i) => i === 0 || longest[i - 1].duration >= s.duration));
assert.ok(best.every((s) => s.games >= 3));
assert.ok(
  best.every((s, i) => i === 0 || best[i - 1].wins / best[i - 1].games >= s.wins / s.games),
);
assert.ok(trends.damageByResult.dealt.win >= 0);
// CC time is the owner's average per game; games without CC count as zero, not as missing
assert.equal(
  trends.combatEconomy?.ccTime,
  db
    .prepare("SELECT AVG(time_cc_others) FROM match_participants WHERE puuid = ?")
    .pluck()
    .get(ALICE),
);
assert.equal(getTrendsData(undefined, ALICE, "7d").combatEconomy?.ccTime, 0);

// The date range applies to it too: these games are older than a week
assert.deepEqual(getTrendsData(undefined, ALICE, "7d").streaks.recentGames, []);

// Days in a row across both clock changes (29 March and 25 October 2026): 23 and 25 hours apart
await openDb("day-streak");
await seed();
const zone = process.env.TZ;
process.env.TZ = "Europe/Warsaw";
for (const [i, day] of ["03-28", "03-29", "03-30", "10-24", "10-25", "10-26", "10-27"].entries()) {
  const played = {
    ...game(2101 + i, ALICE, "x"),
    gameCreation: Date.parse(`2026-${day}T12:00:00Z`),
  };
  played.participants[0].win = i < 5;
  assert.ok(insertGameFull(played, ALICE, "lcu"));
}
const dayTrends = getTrendsData(undefined, ALICE, "all");
assert.equal(dayTrends.summaryStats.longestActiveStreak, 4);
assert.deepEqual(dayTrends.streaks.currentStreak, { type: "L", count: 2 });
if (zone === undefined) delete process.env.TZ;
else process.env.TZ = zone;

// ---- Records uses the same eligible games for multikill totals and averages ----
await openDb("records-tutorials");
await seed();
const tutorialQueues = [2000, 2010, 2020];
for (const queueId of tutorialQueues) {
  const tutorial = { ...game(queueId, BOB, "untracked"), queueId };
  assert.ok(insertGameFull(tutorial, BOB, "lcu"));
}
const setDoubles = db.prepare("UPDATE tracked_game_stats SET double_kills = ? WHERE game_id = ?");
assert.equal(setDoubles.run(2, 1001).changes, 1);
for (const queueId of tutorialQueues) assert.equal(setDoubles.run(10, queueId).changes, 1);
const aramRecords = reads.getRecords(450, "all");
const allRecords = reads.getRecords(undefined, "all");
assert.ok(aramRecords.totalGames > 0);
assert.equal(allRecords.totalGames, aramRecords.totalGames);
assert.equal(allRecords.multikillTotals?.doubles, 2);
assert.equal(reads.getRecords(tutorialQueues, "all").totalGames, 0);

// ---- Home sessions keep one row per match and preserve each account's result ----
await openDb("home-session");
await seed();
const sessionStart = 1_800_000_000_000;
const sessionQueue = MAYHEM_QUEUE_IDS[0];
const sessionDuration = 1500;
const addSessionGame = (id: number, at: number, account: string, other = "untracked") => {
  const played = { ...game(id, account, other), queueId: sessionQueue, gameCreation: at };
  assert.ok(insertGameFull(played, account, "lcu", false, undefined, { batch: true }));
  return played;
};
for (let id = 10000; id < 10099; id++) addSessionGame(id, sessionStart, ALICE);
const sharedGame = addSessionGame(10099, sessionStart, ALICE, BOB);
assert.ok(insertGameFull(sharedGame, BOB, "lcu", false, undefined, { batch: true }));
const boundary = sessionStart - SESSION_GAP_MS - sessionDuration * 1000;
addSessionGame(9999, boundary, BOB);
addSessionGame(9998, boundary - SESSION_GAP_MS - sessionDuration * 1000 - 1, BOB);
db.prepare("UPDATE games SET is_remake = 1 WHERE game_id = 10000").run();
const sessionScore = db.prepare(
  "UPDATE tracked_game_stats SET score = ? WHERE game_id = ? AND puuid = ?",
);
sessionScore.run(100, 10000, ALICE); // Remake stays out of averages even if it has a score.
sessionScore.run(81, 10099, ALICE);
sessionScore.run(60, 10099, BOB);
db.prepare("UPDATE tracked_game_stats SET kills = 40 WHERE game_id = 10099 AND puuid = ?").run(BOB);
const lastSession = getLastHomeSession("all", sessionQueue);
assert.equal(lastSession.truncated, false);
assert.deepEqual(
  lastSession.games.map((game) => game.game_id),
  [...Array.from({ length: 100 }, (_, index) => 10099 - index), 9999],
);
assert.deepEqual(lastSession.totals, {
  games: 101,
  wins: 100,
  losses: 0,
  playedSec: 101 * sessionDuration,
  ratedGames: 1,
  avgScore: 81,
});
assert.equal(lastSession.games[0].puuid, ALICE);
assert.deepEqual(
  lastSession.accounts.map(({ puuid, totals }) => [
    puuid,
    totals.games,
    totals.wins,
    totals.losses,
    totals.ratedGames,
  ]),
  [
    [ALICE, 100, 99, 0, 1],
    [BOB, 2, 1, 1, 1],
  ],
);
assert.deepEqual(getLastHomeSession(BOB, sessionQueue).totals, lastSession.accounts[1].totals);
const fullSessionDashboard = reads.getHomeDashboard("all", "full", sessionQueue);
assert.deepEqual(fullSessionDashboard.lastSession, lastSession);
assert.equal(
  fullSessionDashboard.summary.recentForm.find((game) => game.game_id === 9999)?.puuid,
  BOB,
);
assert.equal(fullSessionDashboard.records.mostKills?.gameId, 10099);
assert.equal(fullSessionDashboard.records.mostKills?.puuid, BOB);
assert.equal(reads.getHomeDashboard("all", "7d", sessionQueue).lastSession, undefined);
setSetting("hide_remakes", "true");
assert.equal(getLastHomeSession("all", sessionQueue).totals.games, 100);
setSetting("hidden_accounts", JSON.stringify([ALICE]));
const visibleSession = getLastHomeSession("all", sessionQueue);
assert.deepEqual(
  visibleSession.games.map((game) => game.puuid),
  [BOB, BOB],
);
assert.deepEqual(
  visibleSession.accounts.map(({ puuid }) => puuid),
  [BOB],
);
assert.equal(visibleSession.totals.avgScore, 60);
assert.equal(getLastHomeSession(ALICE, sessionQueue).totals.avgScore, null);

// A short game on another account can finish while an earlier game still runs.
setSetting("hidden_accounts", "[]");
const overlapStart = sessionStart + 7 * 86_400_000;
addSessionGame(10100, overlapStart, ALICE);
addSessionGame(10101, overlapStart + 10 * 60_000, BOB);
addSessionGame(10102, overlapStart + 3 * 3_600_000, BOB);
const duration = db.prepare("UPDATE games SET game_duration = ? WHERE game_id = ?");
duration.run(4 * 3600, 10100);
duration.run(5 * 60, 10101);
const overlapSession = getLastHomeSession("all", sessionQueue);
assert.deepEqual(
  overlapSession.games.map((game) => game.game_id),
  [10102, 10101, 10100],
);
assert.equal(overlapSession.endMs, overlapStart + 4 * 3_600_000);
assert.deepEqual(
  getLastHomeSession(BOB, sessionQueue).games.map((game) => game.game_id),
  [10102],
);

// Own accounts on opposite teams: a group counts the account on its side, not the game's owner.
await openDb("group-own-side");
await seed();
for (const id of [13_000, 13_001]) {
  const played = game(id, ALICE, BOB);
  played.participants[6].puuid = "duo-a";
  played.participants[7].puuid = "duo-b";
  assert.ok(insertGameFull(played, ALICE, "lcu"));
}
const [duo] = getTeammateGroups(undefined, "full", "all");
const duoDetail = getTeammateGroup(duo.id, undefined, "full", "all");
assert.deepEqual(
  duoDetail?.games.map((entry) => entry.account),
  [BOB, BOB],
);

// Home's recent-form chart excludes remakes while Last Game follows the visible match list.
await openDb("home-preview-remakes");
await seed();
const previewQueue = MAYHEM_QUEUE_IDS[0];
const previewNow = 1_800_000_000_000;
const previewBaseId = 12_000;
for (let index = 0; index < 25; index++) {
  const played = {
    ...game(previewBaseId + index, ALICE, "x"),
    queueId: previewQueue,
    gameCreation: previewNow - index * 1_000,
  };
  assert.ok(insertGameFull(played, ALICE, "lcu"));
  db.prepare("UPDATE games SET is_remake = 1 WHERE game_id = ?").run(played.gameId);
}
for (let index = 0; index < 24; index++) {
  const played = {
    ...game(previewBaseId + 25 + index, ALICE, "x"),
    queueId: previewQueue,
    gameCreation: previewNow - (25 + index) * 1_000,
  };
  assert.ok(insertGameFull(played, ALICE, "lcu"));
}
setSetting("hide_remakes", "false");
const visibleHomeMatches = getMatchHistory(48, 0, { account: ALICE, queue: previewQueue }).matches;
const homeChartGames = reads
  .getHomeDashboard(ALICE, "full", previewQueue)
  .summary.recentForm.slice(0, 24);
assert.equal(visibleHomeMatches.filter((match) => match.is_remake).length, 25);
assert.equal(homeChartGames.length, 24);
const missingHomeMatch = homeChartGames.find(
  (match) => !visibleHomeMatches.some((visible) => visible.game_id === match.game_id),
);
assert.ok(missingHomeMatch, "24th non-remake chart game is outside the 48 visible matches");
assert.equal(visibleHomeMatches[0].is_remake, 1, "Last Game can remain a remake");
const exactHomeMatch = getMatchDetail(missingHomeMatch.game_id, missingHomeMatch.puuid);
assert.equal(exactHomeMatch?.game.game_id, missingHomeMatch.game_id);
assert.equal(exactHomeMatch?.viewPuuid, missingHomeMatch.puuid);

// ---- Patch comparison uses the same scoped sample on both sides ----
await openDb("patch-comparison");
await seed();
const addPatchGame = (
  id: number,
  patch: string,
  owner: string,
  other = "untracked",
  won = true,
  queue = MAYHEM_QUEUE_IDS[0],
  duration = 1500,
) => {
  const played = {
    ...game(id, owner, other),
    queueId: queue,
    gameVersion: `${patch}.1`,
    gameDuration: duration,
  };
  played.participants[0].win = won;
  assert.ok(insertGameFull(played, owner, "lcu", false, undefined, { batch: true }));
  return played;
};
const sharedPatchGame = addPatchGame(11001, "16.1", ALICE, BOB);
assert.ok(insertGameFull(sharedPatchGame, BOB, "lcu", false, undefined, { batch: true }));
addPatchGame(11002, "16.1", BOB, "untracked", false);
addPatchGame(11003, "16.2", ALICE);
addPatchGame(11004, "16.2", BOB);
addPatchGame(11005, "16.2", ALICE, "untracked", false, 450);
addPatchGame(11006, "16.2", ALICE, "untracked", false, MAYHEM_QUEUE_IDS[0], 120);
addPatchGame(11007, "16.9", ALICE);
addPatchGame(11008, "16.10", BOB);
addPatchGame(11009, "16.11", ALICE, "untracked", false, MAYHEM_QUEUE_IDS[0], 120);
addPatchGame(11010, "16.12", ALICE, "untracked", false, 450);
const searchedPatch = {
  ...game(11011, ALICE, "untracked"),
  queueId: MAYHEM_QUEUE_IDS[0],
  gameVersion: "16.13.1",
};
assert.ok(insertGameFull(searchedPatch, ALICE, "search-import", true, undefined, { batch: true }));
const patchScore = db.prepare(
  "UPDATE tracked_game_stats SET score = ? WHERE game_id = ? AND puuid = ?",
);
patchScore.run(81, 11001, ALICE);
patchScore.run(60, 11001, BOB);
const patchFilters = { account: "all", queue: MAYHEM_QUEUE_IDS[0] };
assert.deepEqual(reads.getPatchComparisonPatches("all", patchFilters.queue), [
  "16.10",
  "16.9",
  "16.2",
  "16.1",
]);
assert.deepEqual(reads.getPatchComparisonPatches(ALICE, patchFilters.queue), [
  "16.9",
  "16.2",
  "16.1",
]);
setSetting("hidden_queues", String(patchFilters.queue));
invalidateAllCaches();
assert.deepEqual(reads.getPatchComparisonPatches("all"), ["16.12", "16.2", "15.20"]);
assert.deepEqual(reads.getPatchComparisonPatches("all", patchFilters.queue), [
  "16.10",
  "16.9",
  "16.2",
  "16.1",
]);
const pair = reads.getPatchComparison({ ...patchFilters, patches: ["16.1", "16.2"] });
assert.deepEqual(
  pair.map(({ games, wins, ratedGames, avgScore }) => [games, wins, ratedGames, avgScore]),
  [
    [2, 1, 1, 81],
    [2, 2, 0, null],
  ],
);
assert.deepEqual(
  [pair[0].firstPlayed, pair[0].lastPlayed],
  [game(11001, ALICE, BOB).gameCreation, game(11002, BOB, "untracked").gameCreation],
);
assert.deepEqual(
  reads.getPatchComparison({ ...patchFilters, patches: ["16.2", "16.1"] }),
  [...pair].reverse(),
);
assert.deepEqual(
  reads
    .getPatchComparison({ ...patchFilters, queue: 450, patches: ["16.1", "16.2"] })
    .map((row) => [row.games, row.wins]),
  [
    [0, 0],
    [1, 0],
  ],
);
const [bobPatch] = reads.getPatchComparison({
  ...patchFilters,
  account: BOB,
  patches: ["16.1", "16.2"],
});
assert.deepEqual([bobPatch.games, bobPatch.wins, bobPatch.avgScore], [2, 0, 60]);
const [championBefore, championAfter] = reads.getPatchComparison({
  ...patchFilters,
  patches: ["16.1", "16.2"],
  championId: 15,
});
assert.deepEqual([championBefore.games, championBefore.wins, championBefore.avgScore], [1, 0, 60]);
assert.deepEqual(championAfter, {
  patch: "16.2",
  games: 0,
  wins: 0,
  ratedGames: 0,
  avgScore: null,
  firstPlayed: null,
  lastPlayed: null,
});
const recentShared = Date.now() - 3 * 86_400_000;
const olderSolo = recentShared - 7 * 86_400_000;
const patchDate = db.prepare("UPDATE games SET game_creation = ? WHERE game_id = ?");
patchDate.run(recentShared, 11001);
patchDate.run(olderSolo, 11002);
const accountFilter: AccountComparisonFilter = {
  accounts: [ALICE, BOB],
  queue: patchFilters.queue,
  range: "all",
  patch: "16.1",
};
const accountStats = reads.getAccountComparison(accountFilter);
const accountSignature = ({ rows, sharedGames }: typeof accountStats) => [
  ...rows.map(({ games, wins, ratedGames, avgScore }) => [games, wins, ratedGames, avgScore]),
  sharedGames,
];
assert.deepEqual(accountSignature(accountStats), [[1, 1, 1, 81], [2, 0, 1, 60], 1]);
assert.equal(accountStats.rows[1].firstPlayed, olderSolo);
assert.equal(accountStats.rows[1].lastPlayed, recentShared);
for (const [filters, expected] of [
  [{ range: "7d" }, [[1, 1, 1, 81], [1, 0, 1, 60], 1]],
  [{ patch: "16.2" }, [[1, 1, 0, null], [1, 1, 0, null], 0]],
  [{ queue: 450, patch: "16.2" }, [[1, 0, 0, null], [0, 0, 0, null], 0]],
  [{ championId: 15 }, [[0, 0, 0, null], [1, 0, 1, 60], 0]],
  [{ accounts: [BOB, ALICE] }, [[2, 0, 1, 60], [1, 1, 1, 81], 1]],
] as const) {
  assert.deepEqual(
    accountSignature(
      reads.getAccountComparison({ ...accountFilter, ...filters } as AccountComparisonFilter),
    ),
    expected,
  );
}
assert.throws(
  () => reads.getAccountComparison({ ...accountFilter, accounts: [ALICE, ALICE] }),
  /Invalid/,
);
assert.throws(
  () => reads.getAccountComparison({ ...accountFilter, accounts: [ALICE, "untracked"] }),
  /visible/,
);
setSetting("hidden_accounts", JSON.stringify([BOB]));
assert.throws(() => reads.getAccountComparison(accountFilter), /visible/);
invalidateAllCaches();
assert.deepEqual(
  reads.getPatchComparison({ ...patchFilters, patches: ["16.1", "16.2"] }).map((row) => row.games),
  [1, 1],
);
assert.throws(
  () => reads.getPatchComparison({ ...patchFilters, patches: ["16.2", "16.2"] }),
  /Invalid/,
);
setSetting("hidden_accounts", "[]");
closeDatabase();
openReadOnly(getDbPath());
assert.deepEqual(reads.getAccountComparison(accountFilter), accountStats);

// ---- Personal goals count local calendar days and survive backup and merge ----
await openDb("personal-goals");
await seed();
const goalQueue = MAYHEM_QUEUE_IDS[0];
const goalStart = new Date(2026, 5, 6).getTime();
const goalEnd = new Date(2026, 5, 8).getTime();
const goalInput = {
  metric: "games",
  target: 3,
  account: "all",
  queue: goalQueue,
  championId: null,
  lastDay: "2026-06-07",
};
const actualNow = Date.now;
try {
  Date.now = () => goalStart + 3600000;
  assert.throws(
    () => savePersonalGoal(undefined, { ...goalInput, account: "not-saved" }),
    /available account/,
  );
  assert.throws(
    () => savePersonalGoal(undefined, { ...goalInput, lastDay: "2026-06-05" }),
    /last day/,
  );
  assert.throws(
    () => savePersonalGoal(undefined, { ...goalInput, lastDay: "2026-06-31" }),
    /valid/,
  );
  savePersonalGoal(undefined, goalInput);
  savePersonalGoal(undefined, { ...goalInput, metric: "wins", championId: 10 });
  savePersonalGoal(undefined, { ...goalInput, account: BOB, championId: 15 });
} finally {
  Date.now = actualNow;
}
const addGoalGame = (
  id: number,
  when: number,
  other = "untracked",
  queue = goalQueue,
  duration = 1500,
) => {
  const played = {
    ...game(id, ALICE, other),
    queueId: queue,
    gameCreation: when,
    gameDuration: duration,
  };
  assert.ok(insertGameFull(played, ALICE, "lcu", false, undefined, { batch: true }));
  return played;
};
const sharedGoalGame = addGoalGame(11201, goalStart, BOB);
assert.ok(insertGameFull(sharedGoalGame, BOB, "lcu", false, undefined, { batch: true }));
addGoalGame(11202, goalEnd - 1);
addGoalGame(11203, goalStart - 1);
addGoalGame(11204, goalEnd);
addGoalGame(11205, goalStart + 1, "untracked", 450);
addGoalGame(11206, goalStart + 1, "untracked", goalQueue, 90);
const goals = reads.getPersonalGoals().goals;
const goalProgress = () => reads.getPersonalGoals().goals.map(({ progress }) => progress);
assert.deepEqual(goalProgress(), [2, 2, 1]);
assert.deepEqual([goals[0].startsAt, goals[0].endsAt], [goalStart, goalEnd]);
const goalSettings = getSetting(PERSONAL_GOALS_KEY);
assert.ok(goalSettings);
const inconsistentGoal = { ...goals[0], startsAt: goalStart - 2 * 86_400_000 };
assert.equal(
  mergePersonalGoals(
    goalSettings,
    JSON.stringify({ version: 1, goals: [inconsistentGoal], deleted: [] }),
  ),
  goalSettings,
);
setSetting("hidden_accounts", JSON.stringify([BOB]));
assert.deepEqual(goalProgress(), [2, 2, null]);
setSetting("hidden_accounts", "[]");
const goalsBackup = path.join(base, "goals.json.gz");
await writeExportTo(goalsBackup);
addGoalGame(11207, goalStart + 120000);
const laterGoalsBackup = path.join(base, "goals-later.json.gz");
await writeExportTo(laterGoalsBackup);

await openDb("personal-goals-restored");
await importData(goalsBackup);
assert.deepEqual(goalProgress(), [2, 2, 1]);
await importData(laterGoalsBackup);
assert.deepEqual(goalProgress(), [3, 3, 1]);
savePersonalGoal(goals[0].id, { ...goalInput, target: 7 });
deletePersonalGoal(goals[1].id);
await importData(goalsBackup);
assert.deepEqual(
  reads.getPersonalGoals().goals.map(({ id, target }) => [id, target]),
  [
    [goals[0].id, 7],
    [goals[2].id, 3],
  ],
);
closeDatabase();
openReadOnly(getDbPath());
assert.deepEqual(goalProgress(), [3, 1]);

// ---- Own build cores are compared in complete final inventories on one patch ----
await openDb("owned-build-comparison");
await seed();
const addBuildGame = (
  id: number,
  owner: string,
  slots: (number | null)[],
  { patch = "16.2", queue = MAYHEM_QUEUE_IDS[0], won = true, other = "untracked" } = {},
) => {
  const played = game(id, owner, other);
  played.queueId = queue;
  played.gameVersion = `${patch}.1`;
  Object.assign(
    played.participants[0],
    { win: won },
    Object.fromEntries(slots.map((item, i) => [`item${i}`, item])),
  );
  // The other player has the same champion and a full opposing build.
  Object.assign(played.participants[5], {
    championId: 10,
    item0: 3157,
    item1: 3089,
    item2: 0,
    item3: 0,
    item4: 0,
    item5: 0,
  });
  assert.ok(insertGameFull(played, owner, "lcu", false, undefined, { batch: true }));
};
addBuildGame(11101, ALICE, [3031, 223095, 3031, 220013, 0, 0], { other: BOB });
addBuildGame(11102, BOB, [3089, 3157, 0, 0, 0, 0], { won: false });
addBuildGame(11103, ALICE, [3157, 3095, 3089, 3031, 0, 0]);
addBuildGame(11104, ALICE, [3095, 3031, null, 0, 0, 0]);
addBuildGame(11105, ALICE, [3095, 3031, 0, 0, 0, 0], { patch: "16.1" });
addBuildGame(11106, ALICE, [3157, 3089, 0, 0, 0, 0], { queue: 450 });
addBuildGame(11107, "untracked", [3157, 3089, 0, 0, 0, 0]);
addBuildGame(11108, ALICE, [3095, 1036, 0, 0, 0, 0]);
const buildItems = {
  1036: { name: "Long Sword", price: 350 },
  3031: { name: "Infinity Edge", from: [1036] },
  3095: { name: "Stormrazor" },
  223095: { name: "Stormrazor" },
  3089: { name: "Deathcap" },
  3157: { name: "Hourglass" },
};
const buildCompleted = completedItemIds(buildItems);
const buildCatalog = Object.fromEntries(
  Object.entries(buildItems).map(([id, item]) => [
    id,
    { name: item.name, completedId: buildCompleted[Number(id)] },
  ]),
);
const buildFilter: OwnedBuildComparisonFilter = {
  ...patchFilters,
  patch: "16.2",
  championId: 10,
  cores: [
    [3095, 3031],
    [3157, 3089],
  ],
};
const buildComparison = reads.getOwnedBuildComparison(buildFilter, buildCatalog);
assert.deepEqual([buildComparison.scopedGames, buildComparison.eligibleGames], [5, 4]);
assert.deepEqual(
  buildComparison.items.map(({ id }) => id),
  [3089, 3157, 3031, 3095],
);
assert.deepEqual(buildComparison.groups, {
  onlyA: { games: 1, wins: 1 },
  onlyB: { games: 1, wins: 0 },
  both: { games: 1, wins: 1 },
});
assert.equal(
  reads.getOwnedBuildComparison({ ...buildFilter, account: BOB }, buildCatalog).groups.onlyB.games,
  2,
);
assert.throws(
  () =>
    reads.getOwnedBuildComparison(
      {
        ...buildFilter,
        cores: [
          [3095, 3031],
          [3031, 3095],
        ],
      },
      buildCatalog,
    ),
  /different build cores/,
);
addBuildGame(11109, ALICE, [3031, 3095, 0, 0, 0, 0], { other: BOB, queue: 420 });
db.prepare(`
  UPDATE match_participants SET team_position = CASE puuid WHEN ? THEN 'TOP' ELSE 'MIDDLE' END
  WHERE game_id = 11109 AND champion_id = 10
`).run(ALICE);
for (const [role, group] of [
  ["TOP", "onlyA"],
  ["MIDDLE", "onlyB"],
] as const) {
  const result = reads.getOwnedBuildComparison({ ...buildFilter, queue: 420, role }, buildCatalog);
  assert.equal(result.eligibleGames, 1, role);
  assert.equal(result.groups[group].games, 1, role);
}
setSetting("hidden_accounts", JSON.stringify([BOB]));
invalidateAllCaches();
assert.equal(reads.getOwnedBuildComparison(buildFilter, buildCatalog).groups.onlyB.games, 0);
assert.equal(
  reads.getOwnedBuildComparison({ ...buildFilter, account: BOB }, buildCatalog).eligibleGames,
  0,
);

// ---- Augments tab: the owner's own augments of Mayhem games, in the range and the one before ----
await openDb("trends-augments");
await seed();
const DAY = 86_400_000;
const mayhemGame = (gameId: number, daysAgo: number, augments: number[], other = "x") => {
  const g = game(gameId, ALICE, other);
  g.queueId = MAYHEM_QUEUE_IDS[0];
  g.gameCreation = Date.now() - daysAgo * DAY;
  // Two doubles in every game, a pentakill and a spree of 5 only in the first
  Object.assign(g.participants[0], {
    doubleKills: 2,
    pentaKills: gameId === 3001 ? 1 : 0,
    largestKillingSpree: gameId === 3001 ? 5 : 3,
    // Flash + Ghost in one order, then the other; the last game has no spells recorded
    ...(gameId === 3003
      ? {}
      : { summoner1Id: gameId === 3001 ? 4 : 6, summoner2Id: gameId === 3001 ? 6 : 4 }),
  });
  augments.forEach((id, i) => {
    (g.participants[0] as Record<string, unknown>)[`playerAugment${i + 1}`] = id;
  });
  return g;
};
// Augment 11 is taken twice this week and once the week before; 12 only this week; 13 only before
for (const [id, daysAgo, augments] of [
  [3001, 1, [11, 12]],
  [3002, 3, [11]],
  [3003, 9, [11, 13]],
] as const) {
  assert.ok(insertGameFull(mayhemGame(id, daysAgo, [...augments]), ALICE, "lcu"));
}
const week = getTrendsAugments(undefined, ALICE, "7d");
assert.equal(week.games, 2);
assert.equal(week.previousGames, 1);
const picksOf = (id: number) => week.rows.find((r) => r.augmentId === id);
assert.deepEqual([picksOf(11)?.picks, picksOf(11)?.previousPicks], [2, 1]);
assert.deepEqual([picksOf(12)?.picks, picksOf(12)?.previousPicks], [1, 0]);
assert.deepEqual([picksOf(13)?.picks, picksOf(13)?.previousPicks], [0, 1]);
// Only the picks of the range reach the per-day rows
assert.equal(
  week.daily.reduce((sum, d) => sum + d.picks, 0),
  3,
);
// Multikills of the same two stretches: two games this week, one the week before
const { multikills } = getTrendsData(MAYHEM_QUEUE_IDS[0], ALICE, "7d");
assert.deepEqual(
  [multikills.games, multikills.doubles, multikills.pentas, multikills.pentaGames],
  [2, 4, 1, 1],
);
assert.equal(multikills.longestSpree, 5);
assert.deepEqual(
  [multikills.previous?.games, multikills.previous?.doubles, multikills.previous?.pentaGames],
  [1, 2, 0],
);
assert.equal(getTrendsData(MAYHEM_QUEUE_IDS[0], ALICE, "all").multikills.previous, null);
// Team 1 is side 100; the owner sits on it in every fixture game. Spell pairs are one pair in any order,
// and a game without spells is left out
const mayhemWeek = getTrendsData(MAYHEM_QUEUE_IDS[0], ALICE, "7d");
assert.deepEqual(mayhemWeek.sides, {
  team1: { games: 2, wins: 2 },
  team2: { games: 0, wins: 0 },
});
assert.deepEqual(mayhemWeek.summonerSpells, [
  { spellA: 4, spellB: 6, games: 2, wins: 2, previousGames: 0 },
]);
// A game 40 days ago repeats the pair 11 + 12: the only pair taken twice, outside the last 30 days
assert.ok(insertGameFull(mayhemGame(3004, 40, [11, 12]), ALICE, "lcu"));
// An event augment can fill two slots: the pair still counts that game once
assert.ok(insertGameFull(mayhemGame(3005, 50, [12, 12, 11]), ALICE, "lcu"));
const everything = getTrendsAugments(undefined, ALICE, "all");
assert.equal(everything.previousGames, null);
assert.deepEqual([everything.games, everything.recentGames], [5, 3]);
assert.deepEqual(
  [
    everything.rows.find((r) => r.augmentId === 11)?.picks,
    everything.rows.find((r) => r.augmentId === 11)?.recentPicks,
  ],
  [5, 3],
);
assert.deepEqual(
  everything.combos.map((c) => [c.augmentA, c.augmentB, c.games]),
  [[11, 12, 3]],
);
assert.deepEqual(week.combos, []);
// Augment 12 fills two slots of game 3005 but is one pick there
assert.equal(everything.rows.find((r) => r.augmentId === 12)?.picks, 3);
assert.equal(
  everything.rows.reduce((sum, r) => sum + r.picks, 0),
  db
    .prepare(
      "SELECT COUNT(*) FROM (SELECT DISTINCT game_id, participant_id, augment_id FROM match_participant_augments)",
    )
    .pluck()
    .get(),
);
// ARAM games have no augments and never count as games of the tab
assert.equal(getTrendsAugments(450, ALICE, "all").games, 0);

// Shared games include the other visible account's pairs, once per pair and game.
for (const [id, ownerPicks, otherPicks] of [
  [3006, [31], [21, 22]],
  [3007, [31], [21, 22]],
  [3008, [41, 42], [42, 41]],
  [3009, [41, 42], [42, 41]],
] as const) {
  const shared = mayhemGame(id, 1, [...ownerPicks], BOB);
  Object.assign(shared.participants[5], {
    playerAugment1: otherPicks[0],
    playerAugment2: otherPicks[1],
  });
  Object.assign(shared.participants[1], { playerAugment1: 51, playerAugment2: 52 });
  assert.ok(insertGameFull(shared, ALICE, "lcu"));
  if (id >= 3008) assert.ok(insertGameFull(shared, BOB, "lcu"));
}
assert.ok(insertGameFull(mayhemGame(3010, 1, []), ALICE, "lcu"));
const allAccountPairs = () => {
  const { games, combos } = getTrendsAugments(MAYHEM_QUEUE_IDS[0], "all", "all");
  assert.equal(games, 10); // Includes the game without recorded augments.
  return Object.fromEntries(combos.map((c) => [`${c.augmentA}+${c.augmentB}`, c.games]));
};
assert.deepEqual(allAccountPairs(), { "11+12": 3, "21+22": 2, "41+42": 2 });
setSetting("hidden_accounts", JSON.stringify([BOB]));
invalidateAllCaches();
assert.deepEqual(allAccountPairs(), { "11+12": 3, "41+42": 2 });

// ---- the repair of chosen games rebuilds them from their stored data, and only them ----
await openDb("rebuild");
await seed();
const rowsOf = (gameId: number) =>
  db
    .prepare("SELECT * FROM match_participants WHERE game_id = ? ORDER BY participant_id")
    .all(gameId);
const untouched = rowsOf(1003);
// 1001 lost its players, 1002 its stored game, 1004's owner row went back to the API's id
db.prepare("DELETE FROM match_participants WHERE game_id = 1001").run();
db.prepare("UPDATE games SET raw_gz = NULL WHERE game_id = 1002").run();
const players1002 = rowsOf(1002);
const rebuilt = rebuildGamesFromRaw([1001, 1002, 1004]);
assert.equal(rebuilt.rebuilt, 2);
assert.deepEqual(rebuilt.skipped, [{ gameId: 1002, reason: "no stored data, download again" }]);
assert.equal(rowsOf(1001).length, 10);
// A game without its stored data keeps its rows, another game is not touched at all
assert.deepEqual(rowsOf(1002), players1002);
assert.deepEqual(rowsOf(1003), untouched);
// The owner's row is under the saved account's id again, so the owner checks still pass
assert.equal(
  db
    .prepare("SELECT COUNT(*) FROM match_participants WHERE game_id = 1004 AND puuid = ?")
    .pluck()
    .get(ALICE),
  1,
);
assert.deepEqual(
  [
    countMissing({ puuid: null, gameIds: [1001, 1004] })["your-win"],
    countMissing({ puuid: null, gameIds: [1001, 1004] }).participants,
  ],
  [0, 0],
);
assert.deepEqual(rebuildGamesFromRaw([]), { rebuilt: 0, timelines: 0, skipped: [] });

// Old timeline rows can recover a missing ward owner on read and persist it through local rebuild.
const oldWardTimeline = {
  info: {
    frames: [
      {
        timestamp: 60_000,
        participantFrames: { 7: { participantId: 7 } },
        events: [{ type: "WARD_PLACED", creatorId: 7, timestamp: 60_000 }],
      },
    ],
  },
};
insertTimeline(1001, parseTimeline(oldWardTimeline), oldWardTimeline);
db.prepare("UPDATE match_timeline_events SET participant_id = NULL WHERE game_id = 1001").run();
const storedWardOwner = () =>
  db.prepare("SELECT participant_id FROM match_timeline_events WHERE game_id = 1001").pluck().get();
assert.equal(getTimeline(1001)?.events[0].participant_id, 7);
assert.equal(storedWardOwner(), null);
assert.equal(rebuildGamesFromRaw([1001]).timelines, 1);
assert.equal(storedWardOwner(), 7);

// Deaths are counted from the stored timeline, and counted again after it is replaced
const ownerSlot = db
  .prepare(
    "SELECT mp.participant_id FROM match_participants mp JOIN games g ON g.game_id = mp.game_id AND g.puuid = mp.puuid WHERE g.game_id = 1001",
  )
  .pluck()
  .get() as number;
const deathTimeline = {
  info: {
    frames: [
      {
        timestamp: 60_000,
        participantFrames: { 7: { participantId: 7 } },
        events: [{ type: "CHAMPION_KILL", victimId: ownerSlot, killerId: 7, timestamp: 61_000 }],
      },
    ],
  },
};
const storedDeathRows = () =>
  db.prepare("SELECT COUNT(*) FROM timeline_deaths WHERE game_id = 1001").pluck().get();
insertTimeline(1001, parseTimeline(deathTimeline), deathTimeline);
await fillTimelineDeaths(() => {});
assert.equal(storedDeathRows(), 1);
const deathSummary = getDeathSummary({ days: null, championId: null });
assert.deepEqual([deathSummary.deaths, deathSummary.byMinute], [1, [0, 1]]);
insertTimeline(1001, parseTimeline(deathTimeline), deathTimeline);
assert.equal(storedDeathRows(), 0);
// A stored game without teams (old Riot sync) leaves the team rows as they are
const teamsOf = (gameId: number) =>
  db.prepare("SELECT * FROM match_teams WHERE game_id = ? ORDER BY team_id").all(gameId);
// Rows that came from elsewhere, such as a later download
db.prepare(
  "INSERT OR REPLACE INTO match_teams (game_id, team_id, win) VALUES (1003, 100, 1), (1003, 200, 0)",
).run();
const teams1003 = teamsOf(1003);
const raw1003 = JSON.parse(
  zlib
    .gunzipSync(db.prepare("SELECT raw_gz FROM games WHERE game_id = 1003").pluck().get() as Buffer)
    .toString("utf8"),
);
delete raw1003.teams;
// Challenges a download brought, which a stored game from the client does not carry
db.prepare(
  "INSERT INTO match_participant_challenges (game_id, participant_id, challenge_key, value) VALUES (1003, 1, 'kda', 3.5)",
).run();
const challengesOf = (gameId: number) =>
  db.prepare("SELECT COUNT(*) FROM match_challenge_values WHERE game_id = ?").pluck().get(gameId);
const challenges1003 = challengesOf(1003);
assert.ok((challenges1003 as number) > 0);
for (const participant of raw1003.participants ?? []) delete participant.challenges;
db.prepare("UPDATE games SET raw_gz = ? WHERE game_id = 1003").run(
  zlib.gzipSync(JSON.stringify(raw1003)),
);
assert.equal(rebuildGamesFromRaw([1003]).rebuilt, 1);
assert.deepEqual(teamsOf(1003), teams1003);
assert.equal(challengesOf(1003), challenges1003);

// ---- an ability evolution is not a skill point in the max order ----
{
  const me = db
    .prepare(
      `SELECT mp.champion_id, mp.participant_id FROM games g
       JOIN match_participants mp ON mp.game_id = g.game_id AND mp.puuid = g.puuid
       WHERE g.game_id = 1001`,
    )
    .get() as { champion_id: number; participant_id: number };
  db.prepare(
    "DELETE FROM match_timeline_events WHERE game_id = 1001 AND event_type = 'SKILL_LEVEL_UP'",
  ).run();
  const levelUp = db.prepare(
    "INSERT INTO match_timeline_events (game_id, event_index, timestamp_ms, event_type, participant_id, skill_slot, level_up_type) VALUES (1001, ?, ?, 'SKILL_LEVEL_UP', ?, ?, ?)",
  );
  for (let i = 0; i < 15; i++)
    levelUp.run(9000 + i, 1000 * (i + 1), me.participant_id, 1, "NORMAL");
  levelUp.run(9100, 500, me.participant_id, 2, "EVOLVE");
  assert.deepEqual(getChampionSkillOrders(me.champion_id).topOrders, [
    { order: Array(15).fill(1).join(","), picks: 1 },
  ]);
}

// ---- deleting one game removes its rows from every table and keeps it from coming back ----
const withGame = (gameId: number) =>
  (
    db
      .prepare(
        "SELECT m.name FROM sqlite_master m WHERE m.type = 'table' AND m.name NOT IN ('ignored_games', 'deleted_games', 'ladder_uploads') AND EXISTS (SELECT 1 FROM pragma_table_info(m.name) WHERE name = 'game_id')",
      )
      .pluck()
      .all() as string[]
  ).reduce(
    (sum, name) =>
      sum +
      (db
        .prepare(`SELECT COUNT(*) FROM "${name}" WHERE game_id = ?`)
        .pluck()
        .get(gameId) as number),
    0,
  );
const otherBefore = withGame(1003);
const preview = deleteGamePreview(1001);
assert.ok(preview.tables.games === 1 && (preview.tables.match_participants ?? 0) > 0);
assert.deepEqual(deleteGame(1001), preview);
assert.equal(withGame(1001), 0);
assert.equal(withGame(1003), otherBefore);
// Set aside for downloads and deleted for the League client sync; a game a server only lacked
// stays out of the deleted list, so the client may still add it
assert.equal(isDeletedGame(1001), true);
assert.ok(getIgnoredIds().has(1001));
markIgnoredGame(1999);
assert.equal(isDeletedGame(1999), false);
assert.deepEqual(db.pragma("foreign_key_check"), []);
assert.deepEqual(deleteGamePreview(1001), { tables: {} });
// The deleted list goes with a full export
const deletedFile = path.join(base, "deleted.json.gz");
await writeExportTo(deletedFile);
await openDb("deleted-imported");
await importData(deletedFile);
assert.equal(isDeletedGame(1001), true);
// An older file that still holds the game does not bring it back
await importData(exportFile);
assert.equal(withGame(1001), 0);
// Nor its live recordings, which stand without a games row
deleteGame(1003);
await importData(exportFile);
assert.equal(withGame(1003), 0);
assert.equal(isDeletedGame(1999), false);

// Late summary data rescores the lobby, including both tracked accounts.
const mayhem = { ...game(2001, ALICE, BOB), queueId: 2400 };
Object.assign(mayhem.participants[0], {
  item0: 226617,
  item6: 3340,
  playerAugment1: 25,
  playerAugment6: 20,
  magicDamageDealtToChampions: 10000,
  physicalDamageDealtToChampions: 9000,
  trueDamageDealtToChampions: 1000,
  damageSelfMitigated: 3000,
});
assert.ok(insertGameFull(mayhem, ALICE, "lcu"));
assert.ok(insertGameFull(mayhem, BOB, "lcu"));
const item = getOwnedItemStats(undefined, 2400, ALICE).find((i) => i.item_id === 226617);
assert.deepEqual([item?.picks, item?.kills, item?.deaths, item?.assists], [1, 0, 3, 7]);
// The period reaches item and augment details and lists: full keeps the games, 24h drops old ones
for (const [period, kept] of [
  ["full", true],
  ["24h", mayhem.gameCreation > Date.now() - 86_400_000],
] as const) {
  const detail = getOwnedItemDetail([226617], undefined, 2400, ALICE, period);
  assert.equal(detail.picks > 0, kept);
  assert.equal(detail.timedPicks, 0);
  assert.equal(detail.avgBuyTimeMs, null);
  const list = getAugmentStatsWithChampions(undefined, 2400, ALICE, period);
  assert.equal(list.augments.length > 0, kept);
  assert.equal(getAugmentDetail(25, undefined, 2400, ALICE, period).picks > 0, kept);
}
db.exec("SAVEPOINT item_variants");
db.prepare("UPDATE tracked_game_stats SET item1 = 6617 WHERE game_id = 2001 AND puuid = ?").run(
  ALICE,
);
const insertItemPurchase = db.prepare(
  `INSERT INTO match_timeline_events (game_id, event_index, timestamp_ms, event_type, participant_id, item_id)
   SELECT game_id, ?, ?, 'ITEM_PURCHASED', participant_id, ? FROM match_participants
   WHERE game_id = 2001 AND puuid = ?`,
);
insertItemPurchase.run(100, 120_000, 226617, ALICE);
insertItemPurchase.run(101, 60_000, 6617, ALICE);
const groupedItem = getOwnedItemStats(undefined, 2400, ALICE, undefined, { 226617: 6617 }).find(
  (row) => row.item_id === 6617,
);
const groupedDetail = getOwnedItemDetail([6617, 226617], undefined, 2400, ALICE);
assert.deepEqual(
  [groupedItem?.picks, groupedItem?.timedPicks, groupedItem?.avgBuyTimeMs],
  [1, 1, 60_000],
);
assert.deepEqual(
  [groupedDetail.picks, groupedDetail.timedPicks, groupedDetail.avgBuyTimeMs],
  [1, 1, 60_000],
);
db.exec("ROLLBACK TO item_variants; RELEASE item_variants");
const championItem = getChampionItemStats(
  mayhem.participants[0].championId,
  undefined,
  2400,
  ALICE,
).find((i) => i.item_id === 226617);
assert.deepEqual(
  [championItem?.picks, championItem?.wins, championItem?.isTrinket],
  [1, Number(mayhem.participants[0].win), false],
);
// The champion page hides trinkets by this mark
assert.deepEqual(
  reads
    .getGlobalChampionDetail(mayhem.participants[0].championId, undefined, 2400, ALICE)
    .items.map((i) => [i.item_id, i.isTrinket])
    .sort(),
  [
    [226617, false],
    [3340, true],
  ],
);
assert.equal(getTrendsData(2400, ALICE, "all").daily.at(-1)?.damage_per_game, 20000);
const lobbyScores = db
  .prepare("SELECT score FROM match_participants WHERE game_id = 2001 ORDER BY participant_id")
  .pluck();
const beforeSummary = lobbyScores.all();
refreshParticipantTelemetry({
  gameId: 2001,
  participants: mayhem.participants.map((p) => ({
    ...p,
    challenges: {
      ...p.challenges,
      soloKills: p.participantId === 1 ? 2 : 0,
      outnumberedKills: p.participantId === 1 ? 1 : 0,
      saveAllyFromDeath: p.participantId === 1 ? 1 : 0,
    },
    totalTimeSpentDead: p.deaths * 15,
    turretTakedowns: p.participantId % 3,
    totalHealsOnTeammates: p.participantId === 2 ? 9000 : 100,
    totalDamageShieldedOnTeammates: 0,
  })),
});
const afterSummary = lobbyScores.all();
assert.notDeepEqual(afterSummary, beforeSummary);
assert.deepEqual(
  db
    .prepare(`
  SELECT score FROM player_stats WHERE game_id = 2001
  UNION ALL SELECT score FROM tracked_game_stats WHERE game_id = 2001 AND puuid = ?
  UNION ALL SELECT score FROM tracked_game_stats WHERE game_id = 2001 AND puuid = ?
`)
    .pluck()
    .all(ALICE, BOB),
  [afterSummary[0], afterSummary[0], afterSummary[5]],
);

const timeline = {
  info: {
    frames: [
      {
        timestamp: 960000,
        events: [
          {
            type: "CHAMPION_KILL",
            timestamp: 900000,
            victimId: 1,
            killerId: 6,
            shutdownBounty: 450,
          },
          {
            type: "CHAMPION_KILL",
            timestamp: 840000,
            victimId: 1,
            killerId: 6,
            shutdownBounty: 550,
          },
          {
            type: "CHAMPION_KILL",
            timestamp: 960000,
            victimId: 6,
            killerId: 1,
            shutdownBounty: 200,
            bounty: 500,
          },
        ],
      },
    ],
  },
};
insertTimeline(2001, parseTimeline(timeline), timeline);
const afterTimeline = lobbyScores.all();
// The score window compares one champion's scores within one queue
const spread = getScoreSpread(2400, mayhem.participants[0].championId);
// Under 20 games in the queue, the spread comes from the queue where the champion has most games
assert.ok(spread.queue !== -1 || spread.rows.some((row) => row.score === afterTimeline[0]));
assert.deepEqual(getScoreSpread(2400, -1).rows, []);
// The hover card needs 20 other games of the champion per part; the seeded game has fewer
assert.deepEqual(getScoreParts(2001, mayhem.participants[0].participantId)?.parts, []);
assert.equal(getScoreParts(999999, 1), null);

// Last Game: the newest game, measured against other games on its champion
const lastGame = getLastGame("all", undefined);
assert.ok(lastGame);
assert.ok(lastGame.current.damagePerMin !== null);
assert.ok(!lastGame.baseline || lastGame.baseline.games > 0);
// Every player's games are a superset of one account's, and the game itself is left out
const mineOnly = getLastGame("all", undefined, "mine");
assert.ok(mineOnly);
if (lastGame.baseline && mineOnly.baseline && lastGame.baseline.queue === mineOnly.baseline.queue)
  assert.ok(lastGame.baseline.games >= mineOnly.baseline.games);
assert.ok(!lastGame.baseline || lastGame.baseline.scoresBelow <= lastGame.baseline.scores);
assert.equal(getLastGame("nobody", undefined), null);
const flat = { score: 50, damagePerMin: 1000, deathsPerMin: 0.5, killShare: 0.5, damage: 9000 };
for (const [heal, taken, expected] of [
  [1500, 2000, "healPerMin"],
  [400, 2000, null],
  [600, 3000, "takenPerMin"],
] as const) {
  const current = { ...flat, healPerMin: heal, takenPerMin: taken };
  const average = { ...flat, healPerMin: taken === 3000 ? 600 : 200, takenPerMin: 2000 };
  assert.equal(standoutStat(current, average), expected);
}

const mayhemRows = db
  .prepare(
    `SELECT ${SCORE_ROW_COLUMNS} FROM match_participants WHERE game_id = 2001 ORDER BY participant_id`,
  )
  .all() as ScoreRow[];
const sqliteInputs = scoreInputsFromRows(mayhemRows).map((player) => ({
  ...player,
  describeStyle: player.participantId === 1 || player.participantId === 2,
}));
const detailPlayers = getMatchParticipants(2001);
const [detailParticipant] = detailPlayers;
assert.equal(detailParticipant.score, afterTimeline[0]);
for (const key of ["items", "damageSelfMitigated"] as const) {
  assert.deepEqual(sqliteInputs[0][key], detailParticipant[key], key);
}
const mayhemBreakdowns = computeMatchScoreBreakdowns(sqliteInputs, getChampionData());
// Only the first player mitigated damage, only the second healed allies
assert.equal(mayhemBreakdowns.get(1)?.cls, "Tank");
assert.equal(mayhemBreakdowns.get(2)?.cls, "Support");
assert.equal(readRating(detailParticipant.score_breakdown_json)?.cls, "Tank");
assert.equal(readRating(detailPlayers[1].score_breakdown_json)?.styleLabel, "");
// A stored breakdown reads back as it was computed
const stored = computeMatchScores(sqliteInputs, getChampionData()).get(1);
assert.deepEqual(
  readRating(ratingJson(stored)),
  JSON.parse(JSON.stringify(mayhemBreakdowns.get(1))),
);
assert.deepEqual(
  [...mayhemBreakdowns.values()].map((b) => b.score),
  afterTimeline,
);

setSetting("score_formula_version", "old");
db.exec(`CREATE TRIGGER stop_score_write BEFORE UPDATE OF score ON player_stats
  BEGIN SELECT RAISE(ABORT, 'interrupted rescore'); END;`);
await assert.rejects(() => checkScoreBackfill(), /interrupted rescore/);
assert.equal(getSetting("score_formula_version"), "old");
assert.deepEqual(lobbyScores.all(), afterTimeline);
db.exec("DROP TRIGGER stop_score_write");

// A damaged breakdown is repaired once.
db.exec("UPDATE player_stats SET score_breakdown_json = 'broken' WHERE game_id = 2001");
assert.deepEqual(await repairDerivedScores(), { repaired: 1 });
assert.deepEqual(await repairDerivedScores(), { repaired: 0 });

// A remake clears every stored score and startup repair leaves it empty.
db.prepare("UPDATE games SET is_remake = 1 WHERE game_id = 2001").run();
assert.ok(await checkScoreBackfill());
assert.equal(await checkScoreBackfill(), false);
assert.deepEqual(await repairDerivedScores(), { repaired: 0 });
assert.equal(
  db
    .prepare(`
  SELECT COUNT(score) FROM (
    SELECT score FROM player_stats WHERE game_id = 2001
    UNION ALL SELECT score FROM tracked_game_stats WHERE game_id = 2001
    UNION ALL SELECT score FROM match_participants WHERE game_id = 2001
  )
`)
    .pluck()
    .get(),
  0,
);

// ---- import, restore and account deletion never run beside another writer ----
const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
ipcMain.handle = (channel, listener) => {
  handlers.set(channel, listener as (...args: unknown[]) => Promise<unknown>);
};
// The production bundle is CommonJS, but the test bundle runs as ESM.
Object.assign(globalThis, { __dirname: import.meta.dirname });
const rendererUrl = pathToFileURL(path.resolve(import.meta.dirname, "../renderer/index.html")).href;
registerIpcHandlers();
await openDb("guards");
await seed();
const invoke = (channel: string, ...args: unknown[]) =>
  handlers.get(channel)!({ sender: {}, senderFrame: { url: rendererUrl, parent: null } }, ...args);
assert.throws(
  () =>
    handlers.get("settings:startup")!({ senderFrame: { url: rendererUrl, parent: {} } }, [
      "active_mode",
    ]),
  /only in the application window/,
);
const during: Promise<unknown>[] = [];
let importRefreshes = 0;
const fakeWindow = {
  isDestroyed: () => false,
  webContents: {
    id: 1,
    send: (channel: string) => {
      if (channel === "lcu:games-updated") importRefreshes++;
      if (channel !== "data:import-progress" || during.length) return;
      during.push(invoke("backup:restore", "none"), invoke("db:delete-summoner", BOB));
    },
  },
};
BrowserWindow.fromWebContents = () => fakeWindow as unknown as BrowserWindow;
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [exportFile] });
let onQuestion = () => {};
dialog.showMessageBox = async () => {
  onQuestion();
  // "Continue without backup"
  return { response: 1, checkboxChecked: false };
};
const refused = (what: string, by: string) => `${what} is unavailable while ${by} is running`;
assert.equal(((await invoke("data:import")) as { success: boolean }).success, true);
assert.equal(importRefreshes, 1);
assert.deepEqual(await Promise.all(during), [
  { success: false, error: refused("Restore", "Import") },
  { cancelled: true, error: refused("Delete", "Import") },
]);
assert.equal(writeBlocker(), null);
// A writer that starts while the backup question is open
const questionBackup = await createBackup("manual");
// A restore holds the database the same way, until it is done
const held: (string | null)[] = [];
fakeWindow.webContents.send = (channel) => {
  if (channel === "lcu:games-updated") held.push(writeBlocker());
};
const swapped = (await invoke("backup:restore", questionBackup.file)) as { success: boolean };
assert.equal(swapped.success, true);
assert.deepEqual(held, ["Restore"]);
assert.equal(writeBlocker(), null);
for (const [what, channel, arg, extra] of [
  ["Import", "data:import", undefined, { success: false }],
  ["Restore", "backup:restore", questionBackup.file, { success: false }],
  ["Delete", "db:delete-summoner", BOB, { cancelled: true }],
] as const) {
  let writer: string | null = null;
  setOutsideWriter(() => writer);
  onQuestion = () => {
    writer = "Other job";
  };
  assert.deepEqual(await invoke(channel, arg), { ...extra, error: refused(what, "Other job") });
}
assert.ok(listAccountsWithData().some((a) => a.puuid === BOB));
// The sections below start with nobody writing
setOutsideWriter(() => null);
// A job that only reads has the database open too, so a restore waits for it
let endScan = () => {};
onQuestion = () => {
  jobs.start({
    kind: "scan",
    title: "Deep scan",
    phases: [],
    writes: false,
    logFile: "database-manager",
    run: () => new Promise<void>((resolve) => (endScan = resolve)),
  });
};
assert.deepEqual(await invoke("backup:restore", questionBackup.file), {
  success: false,
  error: refused("Restore", "Deep scan"),
});
endScan();
onQuestion = () => {};
// A game that ends while an import runs is our own, so it is not held back from the ranking
await openDb("during-import");
const importing = importData(exportFile);
assert.ok(insertGameFull({ ...game(9001, ALICE, "y1"), gameCreation: Date.now() }, ALICE, "lcu"));
await importing;
assert.deepEqual(
  db.prepare("SELECT game_id FROM ladder_uploads ORDER BY game_id").pluck().all(),
  [1001, 1002, 1003, 1004],
);

// Personal rune history counts each saved participant once, including shared matches.
{
  db.exec("SAVEPOINT rune_history");
  const start = 80_000;
  const patch = "98.7";
  const classic = {
    perkPrimaryStyle: 8000,
    perkSubStyle: 8100,
    perk0: 8005,
    perk1: 8009,
    perk2: 9104,
    perk3: 8014,
    perk4: 8106,
    perk5: 8139,
    statPerk0: 5008,
    statPerk1: 5008,
    statPerk2: 5011,
  };
  const modern = {
    perks: {
      styles: [
        { style: 8000, selections: [8005, 8009, 9104, 8014].map((perk) => ({ perk })) },
        { style: 8100, selections: [8139, 8106].map((perk) => ({ perk })) },
      ],
      statPerks: { offense: 5008, flex: 5008, defense: 5011 },
    },
  };
  for (let i = 0; i < 12; i++) {
    const shared = i < 2;
    const fixture = game(start + i, ALICE, shared ? BOB : "outside-account");
    const owner = fixture.participants[0];
    if (i < 10) {
      Object.assign(owner, {
        ...classic,
        perk0: i < 5 ? 8005 : 8008,
        win: i < 4 || i > 5,
        deaths: 0,
      });
    } else {
      Reflect.deleteProperty(owner, "kills");
    }
    if (i === 1) Object.assign(owner, { perk2: 0, statPerk1: 0, statPerk2: 0 });
    if (i === 2) Object.assign(owner, { perk1: 8005, perk5: 8005 });
    if (i === 3) Object.assign(owner, { perk1: 0, perk3: 999999, statPerk1: 0, statPerk2: -1 });
    if (shared) Object.assign(fixture.participants[5], modern, { win: i === 1, deaths: 0 });
    assert.ok(insertGameFull({ ...fixture, gameVersion: `${patch}.1.1` }, ALICE, "lcu"));
  }
  db.prepare("UPDATE games SET raw_gz = NULL WHERE game_id = ?").run(start + 10);
  db.prepare("DELETE FROM match_participant_runes WHERE game_id = ?").run(start + 10);
  for (const [offset, queueId, source] of [
    [12, 2400, "lcu"],
    [13, 450, "search-import"],
  ] as const) {
    assert.ok(
      insertGameFull(
        { ...game(start + offset, ALICE, BOB), queueId, gameVersion: `${patch}.1.1` },
        ALICE,
        source,
        source === "search-import",
      ),
    );
  }
  assert.ok(
    insertGameFull({ ...game(start + 14, ALICE, BOB), gameVersion: `${patch}.1.1` }, ALICE, "lcu"),
  );
  db.prepare("UPDATE games SET is_remake = 1 WHERE game_id = ?").run(start + 14);
  invalidateAllCaches();

  const history = reads.getRuneHistory(undefined, patch, ALICE);
  const allParticipants = reads.getRuneHistory(undefined, patch, "all");
  const analytics = analyzeRuneHistory(history);
  const pickedGames = analytics.runes.find((rune) => rune.id === 8005)?.games ?? [];
  assert.deepEqual(
    [history.length, analytics.recorded, pickedGames.length, runePerformance(pickedGames).wins],
    [12, 10, 5, 4],
  );
  assert.deepEqual(
    [
      analytics.coverage,
      percent(
        pickedGames.length,
        analytics.runes.find(({ id }) => id === 8005)?.eligibleGames ?? 0,
      ),
      runePerformance(pickedGames).winRate,
    ].map((rate) => rate?.toFixed(2)),
    ["83.33", "50.00", "80.00"],
  );
  assert.equal(new Set(history.map((row) => row.gameId)).size, history.length);
  assert.equal(allParticipants.length, 14);
  assert.equal(
    new Set(allParticipants.map(({ gameId, account }) => JSON.stringify([gameId, account]))).size,
    14,
  );
  assert.deepEqual(
    allParticipants
      .filter(({ gameId }) => gameId === start + 1)
      .map(({ account }) => account)
      .sort(),
    [ALICE, BOB].sort(),
  );
  const [tie, , , partial, , , , , , , noRaw, noKda] = [...history].reverse();
  const complete = allParticipants.find(
    ({ gameId, account }) => gameId === start + 1 && account === BOB,
  );
  assert.ok(complete);
  assert.equal(runeSetupKey(tie.setup), runeSetupKey(complete.setup));
  assert.notEqual(
    runeSetupKey(tie.setup),
    runeSetupKey({ ...tie.setup, shards: [5008, 5011, 5008] }),
  );
  assert.deepEqual(complete.setup.shards, [5008, 5008, 5011]);
  assert.deepEqual(partial.setup.shards, [5008, null, null]);
  const duplicated = storedRuneSelection(history.find((row) => row.gameId === start + 2)!.setup);
  assert.deepEqual(duplicated.primaryPerks, [9104, 8014]);
  assert.deepEqual(duplicated.secondaryPerks, [8106]);
  assert.deepEqual(duplicated.statShardIds, [5008, 5008, 5011]);
  assert.deepEqual(storedRuneSelection(partial.setup).primaryPerks, [9104, 999999]);
  assert.deepEqual(storedRuneSelection(partial.setup).secondaryPerks, [8106, 8139]);
  assert.deepEqual([noRaw.kills, noRaw.deaths, noRaw.assists, noRaw.win], [null, null, null, null]);
  assert.equal(noKda.kills, null);
  saveGameExtra(start + 3, "sgp_summary", {
    gameId: start + 3,
    participants: [{ puuid: ALICE, participantId: 1, ...modern }],
  });
  const withLateShards = reads
    .getRuneHistory(450, patch, ALICE)
    .find(({ gameId }) => gameId === start + 3)!;
  assert.deepEqual(withLateShards.setup.shards, [5008, 5008, 5011]);
  assert.equal(withLateShards.setup.runes[0], partial.setup.runes[0]);
  assert.equal(runePerformance([noRaw]).kda, null);
  assert.equal(runePerformance(pickedGames).kda, "Perfect");
  assert.deepEqual(
    reads.getRuneHistory(450, patch, BOB).map((row) => row.account),
    [BOB, BOB],
  );
  assert.equal(
    reads.getRuneHistory(450, patch, ALICE).find((row) => row.gameId === complete.gameId)?.account,
    ALICE,
  );
  assert.ok(handlers.has("db:rune-history"));
  setSetting("hidden_accounts", JSON.stringify([BOB]));
  invalidateAllCaches();
  assert.equal(
    reads.getRuneHistory(450, patch, "all").find((row) => row.gameId === complete.gameId)?.account,
    ALICE,
  );
  assert.deepEqual(reads.getRuneHistory(450, patch, BOB), []);
  const batchPatch = "99.98";
  db.prepare(`
    WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 257)
    INSERT INTO games (game_id, queue_id, game_mode, game_creation, game_duration, puuid, game_version)
    SELECT ? + n, 450, 'ARAM', ?, 900, ?, ? FROM seq
  `).run(start + 14, Date.now(), ALICE, batchPatch);
  const batchHistory = reads.getRuneHistory(450, batchPatch, ALICE);
  assert.deepEqual(
    batchHistory.map((row) => row.gameId),
    Array.from({ length: 257 }, (_, index) => start + 271 - index),
  );
  db.exec("ROLLBACK TO rune_history; RELEASE rune_history");
  invalidateAllCaches();
}

// Champion meta: two copies of an item are one game with it, and few games list no single items
db.exec("BEGIN");
const picked = db
  .prepare(
    "SELECT champion_id AS id, queue_id AS queue FROM match_participants WHERE is_remake = 0 AND champion_id > 0 LIMIT 1",
  )
  .get() as { id: number; queue: number };
db.prepare(
  "UPDATE match_participants SET item0 = 3001, item1 = 3001, item2 = 3002, item3 = 3003, item4 = 0, item5 = 0, item6 = 0 WHERE champion_id = ?",
).run(picked.id);
invalidateAllCaches();
const meta = reads.getChampionMeta(picked.id, picked.queue, { 3001: 3001, 3002: 3002, 3003: 3003 });
assert.deepEqual(meta.build, { items: [3001, 3002, 3003], games: meta.games, wins: meta.wins });
assert.equal(meta.items.length, meta.games >= TIER_MIN_GAMES ? 3 : 0);
assert.equal(
  reads.getTierList(picked.queue).find((row) => row.id === picked.id)?.games,
  meta.games,
);
// Matchups: enough games, the champion's own wins, each enemy on one side of 50% only
for (const row of [...meta.strongAgainst, ...meta.weakAgainst]) {
  assert.ok(row.games >= TIER_MIN_GAMES && row.wins <= row.games);
}
assert.ok(meta.strongAgainst.every((row) => row.wins * 2 > row.games));
assert.ok(meta.weakAgainst.every((row) => row.wins * 2 < row.games));
assert.ok(meta.profile.every((row) => Number.isInteger(row.percent) && row.percent >= -100));
// 3002 counts as 3001 here, so a player holding both is still one game with it
const itemTiers = reads.getItemTierList(picked.queue, { 3001: 3001, 3002: 3001 });
assert.deepEqual(itemTiers, [{ id: 3001, games: meta.games, wins: meta.wins }]);
// Runes: everyone's and the user's own pages read the same stored slots
db.prepare(
  `UPDATE match_participants SET primary_style = 8000, secondary_style = 8100,
     rune0 = 8005, rune1 = 1, rune2 = 2, rune3 = 3, rune4 = 4, rune5 = NULL WHERE champion_id = ?`,
).run(picked.id);
invalidateAllCaches();
assert.deepEqual(
  reads.getRuneTierList(picked.queue).find((row) => row.id === 8005),
  { id: 8005, games: meta.games, wins: meta.wins },
);
const ownPages = reads.getOwnedRunePages(undefined, undefined, "all");
assert.ok(ownPages.length > 0);
for (const page of ownPages) {
  assert.ok(page.runes[0] > 0 && page.runes.length === 6 && page.wins <= page.games);
}
// A game two saved accounts played in counts once
assert.equal(
  ownPages.reduce((sum, page) => sum + page.games, 0),
  db
    .prepare(
      `SELECT COUNT(DISTINCT mp.game_id) FROM match_participants mp JOIN games g USING (game_id)
       WHERE mp.rune0 > 0 AND mp.is_remake = 0 AND g.source != 'search-import'
         AND mp.puuid IN (SELECT puuid FROM visible_summoner)`,
    )
    .pluck()
    .get(),
);
// An augment taken in two slots is one pick
db.exec("DELETE FROM match_participant_augments");
db.prepare(
  `INSERT INTO match_participant_augments
     (game_id, participant_id, slot, augment_id, champion_id, win, is_remake, queue_id, game_version)
   SELECT mp.game_id, mp.participant_id, s.slot, 77, mp.champion_id, mp.win, mp.is_remake, mp.queue_id, mp.game_version
   FROM match_participants mp, (SELECT 0 AS slot UNION SELECT 1) s WHERE mp.champion_id = ?`,
).run(picked.id);
invalidateAllCaches();
assert.deepEqual(reads.getAugmentTierList(picked.queue), [
  { id: 77, games: meta.games, wins: meta.wins },
]);
// The summary's positions replace the client's guesses, and the champion page can filter by them
db.exec("UPDATE match_participants SET team_position = 'UTILITY', queue_id = 420");
db.exec("UPDATE games SET queue_id = 420");
const placed = db
  .prepare(
    `SELECT mp.game_id AS gameId, mp.participant_id AS participantId, mp.champion_id AS championId, mp.puuid
     FROM match_participants mp JOIN games g ON g.game_id = mp.game_id AND g.puuid = mp.puuid
     WHERE mp.is_remake = 0 AND g.source != 'search-import'
       AND g.puuid IN (SELECT puuid FROM visible_summoner) LIMIT 1`,
  )
  .get() as { gameId: number; participantId: number; championId: number; puuid: string };
const positionOf = () =>
  db
    .prepare(
      "SELECT team_position FROM match_participants WHERE game_id = ? AND participant_id = ?",
    )
    .pluck()
    .get(placed.gameId, placed.participantId);
savePostGameData(placed.gameId, placed.puuid, "sgp_summary", {
  participants: [
    { ...placed, teamPosition: "TOP" },
    // Another champion on this seat is not the same player; no position means no change
    { participantId: placed.participantId, championId: -5, teamPosition: "JUNGLE" },
    { ...placed, teamPosition: "" },
  ],
});
assert.equal(positionOf(), "TOP");
db.exec("UPDATE match_participants SET team_position = 'UTILITY'");
assert.equal(fixStoredPositions(), 1);
assert.equal(fixStoredPositions(), 0);
assert.equal(positionOf(), "TOP");
invalidateAllCaches();
for (const account of [undefined, "all", placed.puuid]) {
  const { championId: id } = placed;
  const F = "full" as const;
  const none = undefined;
  const counts = [
    reads.getChampionStatsAll(none, none, account, F, "TOP").map((row) => row.games),
    [reads.getChampionDetailStats(id, none, none, account, F, "TOP").games],
    [reads.getGlobalChampionDetail(id, none, none, account, F, "TOP").games],
    reads.getChampionQueueStats(id, account, none, none, F, "TOP").map((row) => row.games),
    reads.getChampionWeeklyWinRate(id, account, none, none, F, "TOP").map((row) => row.games),
    [reads.getChampionMatchHistory(id, 8, 0, none, none, account, F, "TOP").total],
  ];
  assert.deepEqual(counts, [[1], [1], [1], [1], [1], [1]], `role filter, ${account}`);
  for (const rows of [
    reads.getChampionMatchupList(id, none, none, account, F, none, "TOP"),
    reads.getChampionAllyStats(id, none, none, account, F, "TOP"),
  ]) {
    assert.ok(rows.length > 0 && rows.every((row) => row.games === 1));
  }
  reads.getChampionKeystones(id, account, F, none, none, "TOP");
  reads.getAugmentStatsAll(id, none, none, account, F, "TOP");
  reads.getChampionRecords(id, none, none, account, F, "TOP");
}
// A champion both teams banned is one game
db.exec("DELETE FROM match_bans");
db.prepare(
  "INSERT INTO match_bans (game_id, team_id, pick_turn, champion_id) VALUES (?, 100, 1, 55), (?, 200, 2, 55), (?, 200, 3, -1)",
).run(placed.gameId, placed.gameId, placed.gameId);
assert.deepEqual(reads.getTrendsData(420, "all").bans, {
  games: 1,
  top: [{ championId: 55, games: 1 }],
});
// Mayhem Classic counts in no tier list
db.exec("UPDATE match_participants SET queue_id = 2450");
db.exec("UPDATE match_participant_augments SET queue_id = 2450");
invalidateAllCaches();
assert.deepEqual(reads.getItemTierList(2450, { 3001: 3001 }), []);
assert.deepEqual(reads.getAugmentTierList(2450), []);
assert.deepEqual(reads.getTierList(2450), []);
assert.deepEqual(reads.getRuneTierList(2450), []);
db.exec("ROLLBACK");
invalidateAllCaches();

closeDatabase();

// The reader thread's connection: every query in its list exists, and it can run one
openReadOnly(getDbPath());
// Arguments for the queries that need them; the rest run with none
const readArgs: Partial<Record<keyof typeof reads, unknown[]>> = {
  getMatchHistory: [1, 0],
  getChampionDetailStats: [1],
  getChampionMeta: [1, 2400, {}],
  getChampionBuilds: [1, 2400, {}, {}],
  getOwnedBuildComparison: [{ championId: 1, patch: "16.2", account: "all", queue: 2400 }, {}],
  getKillMap: [{ days: null, championId: null }],
  getTeammateGroup: ["a|b"],
  getFriendImpact: ["a"],
  getItemTierList: [2400, {}],
  getChampionSkillOrders: [1],
  getChampionRecords: [1],
  getChampionQueueStats: [1],
  getChampionRoleStats: [1],
  getChampionKeystones: [1],
  getChampionWeeklyWinRate: [1],
  getChampionMatchupList: [1],
  getChampionAllyStats: [1],
  getAugmentDetail: [1],
  getLastGame: ["all"],
  getDeathSummary: [{}],
  getChampionMatchHistory: [1, 1, 0],
  getChampionItemStats: [1],
  getScoreSpread: [2400, 1],
  getOwnedItemDetail: [[1001]],
  getGlobalChampionDetail: [1],
  getHomeDashboard: [undefined, "full", undefined],
  getPatchComparison: [{ account: "all", patches: ["16.1", "16.2"] }],
  getPatchComparisonPatches: ["all"],
};
for (const [name, query] of Object.entries(reads)) {
  if (name === "getAccountComparison") continue; // Covered on a read-only connection with two accounts above.
  const run = query as (...args: unknown[]) => unknown;
  assert.doesNotThrow(() => run(...(readArgs[name as keyof typeof reads] ?? [])), name);
}
// The champion page's patch reaches every panel: one nobody played leaves them empty
assert.ok(reads.getChampionWeeklyWinRate(null).length > 0);
assert.ok(reads.getChampionQueueStats(null).length > 0);
for (const empty of [
  reads.getChampionWeeklyWinRate(null, undefined, undefined, "0.0.0"),
  reads.getChampionQueueStats(null, undefined, undefined, "0.0.0"),
  reads.getChampionKeystones(null, undefined, undefined, undefined, "0.0.0"),
]) {
  assert.deepEqual(empty, []);
}
// ---- icon downloads follow redirects only between the allowed hosts ----
const realFetch = globalThis.fetch;
const requested: string[] = [];
const serve = (routes: Record<string, () => Response>) => {
  requested.length = 0;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    requested.push(url);
    return routes[url]?.() ?? new Response(null, { status: 404 });
  }) as typeof fetch;
};
const redirectTo = (location: string) => () =>
  new Response(null, { status: 302, headers: { location } });
const CDN = "https://raw.communitydragon.org";
try {
  // Build comparison uses the selected patch even when its CommunityDragon branch is missing.
  const itemsPath = "/plugins/rcp-be-lol-game-data/global/default/v1/items.json";
  const dataDragonItems = "https://ddragon.leagueoflegends.com/cdn/98.8.1/data/en_US/item.json";
  serve({});
  await assert.rejects(loadItemData("98.8", true));
  assert.deepEqual(requested, [`${CDN}/98.8${itemsPath}`, dataDragonItems]);
  serve({
    [dataDragonItems]: () =>
      Response.json({
        version: "98.8.1",
        data: { "3031": { name: "Infinity Edge", image: { full: "3031.png" } } },
      }),
  });
  assert.equal((await loadItemData("98.8", true))[3031]?.name, "Infinity Edge");
  assert.deepEqual(requested, [`${CDN}/98.8${itemsPath}`, dataDragonItems]);

  serve({ [`${CDN}/latest/a.png`]: redirectTo("https://evil.example/a.png") });
  assert.equal(await cacheDragonAsset(`${CDN}/latest/a.png`), null);
  assert.deepEqual(requested, [`${CDN}/latest/a.png`]);
  serve({
    [`${CDN}/latest/b.png`]: redirectTo("/15.1/b.png"),
    [`${CDN}/15.1/b.png`]: () => new Response(Buffer.from("png")),
  });
  assert.match((await cacheDragonAsset(`${CDN}/latest/b.png`)) ?? "", /^dragon-asset:\/\//);
  assert.equal(requested.length, 2);
  // A missing icon is not asked for again; one a busy server refused is, after a minute
  const now = Date.now;
  for (const [status, requests] of [
    [404, 1],
    [503, 4],
  ]) {
    const url = `${CDN}/latest/${status}.png`;
    let up = false;
    serve({
      [url]: () => (up ? new Response(Buffer.from("png")) : new Response(null, { status })),
    });
    assert.equal(await cacheDragonAsset(url), null);
    up = true;
    assert.equal(await cacheDragonAsset(url), null);
    Date.now = () => now() + 61_000;
    try {
      assert.equal((await cacheDragonAsset(url)) !== null, status === 503);
    } finally {
      Date.now = now;
    }
    assert.equal(requested.length, requests);
  }
} finally {
  globalThis.fetch = realFetch;
}
// ---- the updater refuses anything it cannot verify, before running the installer ----
const releaseUrl = "https://github.com/dxmegg/Rift-Records/releases/download/v99.0.0/setup.exe";
const releases = (digest?: string) => () =>
  Response.json([
    {
      tag_name: "v99.0.0",
      published_at: "2099-01-01T00:00:00Z",
      html_url: "https://github.com/dxmegg/Rift-Records/releases/tag/v99.0.0",
      assets: [{ name: "setup.exe", browser_download_url: releaseUrl, size: 3, digest }],
    },
  ]);
const apiUrl = "https://api.github.com/repos/dxmegg/Rift-Records/releases?per_page=20";
const updaterWindow = new BrowserWindow() as never;
try {
  serve({});
  const foreign = await downloadAndInstall(
    updaterWindow,
    "https://evil.example/setup.exe",
    () => null,
  );
  assert.deepEqual([foreign.success, requested.length], [false, 0]);

  const busy = await downloadAndInstall(updaterWindow, releaseUrl, () => "Import");
  assert.match(busy.error ?? "", /while Import is running/);
  assert.equal(requested.length, 0);

  serve({ [apiUrl]: releases() });
  const unsigned = await downloadAndInstall(updaterWindow, releaseUrl, () => null);
  assert.match(unsigned.error ?? "", /no checksum/);
  assert.deepEqual(requested, [apiUrl]);

  const wrongDigest = `sha256:${"0".repeat(64)}`;
  serve({ [apiUrl]: releases(wrongDigest), [releaseUrl]: () => new Response(Buffer.from("abc")) });
  await checkForUpdate();
  const tampered = await downloadAndInstall(updaterWindow, releaseUrl, () => null);
  assert.match(tampered.error ?? "", /integrity check/);
} finally {
  globalThis.fetch = realFetch;
}

// ---- online ranking: which games are sent, and what each upload holds ----
await openDb("ladder");
restoreSummonerFull({
  puuid: ALICE,
  game_name: "Alice",
  tag_line: "EUNE",
  summoner_id: null,
  account_id: null,
  profile_icon: 1,
  updated_at: 1,
  platform: "EUN1",
  summoner_level: null,
  ranked_solo_json: null,
  ranked_flex_json: null,
  mastery_json: null,
  last_seen: 1,
});
// The League client's ids are 36 characters long, the Riot API's 78
const clientId = (i: number) => `cccccccc-1111-4111-8111-${String(i).padStart(12, "0")}`;
const ladderGame = (gameId: number, queueId = 2400) => {
  const data = game(gameId, ALICE, BOB, "Alice");
  data.participants.forEach((p, i) => {
    if (p.puuid !== ALICE && p.puuid !== BOB) p.puuid = clientId(i);
  });
  return { ...data, queueId };
};
for (const data of [
  ladderGame(1),
  ladderGame(2),
  ladderGame(3, 3270),
  ladderGame(4),
  ladderGame(5),
]) {
  assert.ok(insertGameFull(data, ALICE, "lcu"));
}
db.prepare("UPDATE games SET is_remake = 1 WHERE game_id = 4").run();
db.prepare("UPDATE games SET source = 'search-import' WHERE game_id = 5").run();
const since = ladderGame(2).gameCreation;
assert.deepEqual(pendingLadderGames(since, 10), [2]);
assert.deepEqual(pendingLadderGames(0, 10), [1, 2]);
// A game without a patch, or an account on an unknown platform, waits unmarked
db.prepare("UPDATE games SET game_version = NULL WHERE game_id = 1").run();
assert.deepEqual(pendingLadderGames(0, 10), [2]);
db.prepare("UPDATE summoner SET platform = 'pbe1'").run();
assert.deepEqual(pendingLadderGames(0, 10), []);
db.prepare("UPDATE summoner SET platform = 'EUN1'").run();
db.prepare("UPDATE games SET game_version = '15.20' WHERE game_id = 1").run();

const upload = ladderMatch(2);
assert.ok(upload);
assert.equal(upload.uploaderPuuid, ALICE);
assert.equal(upload.match.platform, "eun1");
assert.deepEqual(Object.keys(upload.match).sort(), [
  "gameCreation",
  "gameDuration",
  "gameId",
  "gameVersion",
  "participants",
  "platform",
  "queueId",
]);
assert.deepEqual(
  Object.keys(upload.match.participants[0]).sort(),
  (
    "assists championId cs damageDealtToChampions damageDealtToTurrets damageSelfMitigated " +
    "damageTaken deaths doubleKills extra gameName goldEarned item0 item1 item2 item3 item4 item5 " +
    "item6 kills pentaKills playerAugment1 playerAugment2 playerAugment3 playerAugment4 " +
    "playerAugment5 playerAugment6 profileIcon puuid quadraKills spell1 spell2 tagLine teamId " +
    "timeCCingOthers totalDamageShieldedOnTeammates totalHeal totalHealOnTeammates " +
    "tripleKills win"
  ).split(" "),
);
// The stats behind the ranking's record list: numbers only, and no 0
for (const { extra } of upload.match.participants) {
  assert.ok(Object.values(extra as Record<string, number>).every((value) => value > 0));
}

// A recent game without its full stats waits for them
db.prepare("UPDATE games SET game_creation = ? WHERE game_id = 2").run(Date.now());
assert.deepEqual(pendingLadderGames(0, 10), [1]);
db.prepare("UPDATE games SET game_creation = ? WHERE game_id = 2").run(since);

// The account's games can be keyed by an older row's id: the uploader is then found by Riot ID
db.prepare("UPDATE summoner SET puuid = ?").run("r".repeat(78));
db.prepare("UPDATE games SET puuid = ?").run("r".repeat(78));
assert.equal(ladderMatch(2)?.uploaderPuuid, ALICE);
const insertPeak = db.prepare(
  `INSERT INTO live_stat_peaks (game_id, puuid, stat, peak, final, recorded_at)
   VALUES (2, ?, 'abilityPower', ?, 0, 1)`,
);
insertPeak.run("r".repeat(78), 700);
insertPeak.run(ALICE, 500);
insertPeak.run(BOB, 900);
const withPeaks = ladderMatch(2)?.match.participants;
assert.ok(withPeaks);
for (const { puuid, extra } of withPeaks) {
  assert.ok(extra && typeof extra === "object");
  assert.equal(extra.raw_abilityPower, puuid === ALICE ? 700 : undefined);
}
db.prepare("UPDATE summoner SET game_name = 'Renamed'").run();
assert.deepEqual(pendingLadderGames(0, 10), []);
assert.equal(ladderMatch(2), null);
db.prepare("UPDATE summoner SET puuid = ?, game_name = 'Alice'").run(ALICE);
db.prepare("UPDATE games SET puuid = ?").run(ALICE);

// A Riot API id among the players: the game waits, unmarked, without blocking the others
const setPuuid = db.prepare(
  "UPDATE match_participants SET puuid = ? WHERE game_id = 2 AND participant_id = 3",
);
setPuuid.run("r".repeat(78));
assert.deepEqual(pendingLadderGames(0, 1), [1]);
assert.equal(ladderMatch(2), null);
setPuuid.run(clientId(2));
assert.deepEqual(pendingLadderGames(0, 10), [1, 2]);

// A hidden account's games wait, also when the hidden row is another one with the same Riot ID
db.prepare(
  `INSERT INTO summoner (puuid, game_name, tag_line, updated_at)
   VALUES ('alice-old', 'alice', 'eune', 1)`,
).run();
for (const hidden of [ALICE, "alice-old"]) {
  setSetting("hidden_accounts", JSON.stringify([hidden]));
  assert.deepEqual(pendingLadderGames(0, 10), []);
  assert.equal(ladderMatch(2), null);
}
setSetting("hidden_accounts", "[]");
db.prepare("DELETE FROM summoner WHERE puuid = 'alice-old'").run();

// A hidden account that only played in the game holds it back too
db.prepare(
  "INSERT INTO summoner (puuid, game_name, tag_line, updated_at) VALUES (?, NULL, NULL, 1)",
).run(clientId(2));
setSetting("hidden_accounts", JSON.stringify([clientId(2)]));
assert.equal(ladderMatch(2), null);
setSetting("hidden_accounts", "[]");
db.prepare("DELETE FROM summoner WHERE puuid = ?").run(clientId(2));
assert.deepEqual(pendingLadderGames(0, 10), [1, 2]);

markLadderUpload(2, "created");
assert.deepEqual(pendingLadderGames(0, 10), [1]);
assert.deepEqual(pendingLadderGames(0, 10, Infinity, true), [2]);
assert.deepEqual(pendingLadderGames(Date.now(), 10, Infinity, true), []);
assert.deepEqual(Object.keys(ladderRecordPatch(upload).participants[0]).sort(), ["extra", "puuid"]);
setSetting("hidden_accounts", JSON.stringify([ALICE]));
assert.deepEqual(pendingLadderGames(0, 10, Infinity, true), []);
setSetting("hidden_accounts", "[]");
markLadderUpload(2, "recorded");
assert.deepEqual(pendingLadderGames(0, 10, Infinity, true), []);
{
  const { completed } = recordItemCatalog({
    data: {
      101: { name: "Starter", gold: { total: 950 } },
      102: { name: "Boots", gold: { total: 300 }, tags: ["Boots"] },
      103: { name: "Greaves", gold: { total: 1100 }, from: ["102"], tags: ["Boots"] },
      104: { name: "Blade", gold: { total: 2700 }, from: ["105"] },
      105: { name: "Shard", gold: { total: 950 }, from: ["102"] },
    },
  });
  assert.deepEqual(completed, { 103: 103, 104: 104 });
  const buy = (itemId: number, timestamp: number, participantId = 1) => ({
    type: "ITEM_PURCHASED",
    itemId,
    timestamp,
    participantId,
  });
  const timeline = {
    metadata: { matchId: "EUN1_2" },
    info: {
      participants: ladderGame(2).participants.toReversed(),
      frames: [
        {
          timestamp: 0,
          events: [
            buy(101, 1000),
            buy(105, 2000),
            buy(104, 3250),
            { type: "ITEM_UNDO", beforeId: 104, timestamp: 3300, participantId: 1 },
            buy(103, 4523),
            { type: "ITEM_SOLD", itemId: 103, timestamp: 4800, participantId: 1 },
            buy(104, 6000),
            buy(104, 1_500_001, 2),
            buy(104, 0, 3),
            { type: "SKILL_LEVEL_UP", skillSlot: 2, timestamp: 2000, participantId: 1 },
            { type: "SKILL_LEVEL_UP", skillSlot: 1, timestamp: 1000, participantId: 1 },
            {
              type: "SKILL_LEVEL_UP",
              skillSlot: 3,
              timestamp: 3000,
              participantId: 1,
              levelUpType: "EVOLVE",
            },
            { type: "SKILL_LEVEL_UP", skillSlot: 4, timestamp: 1_500_001, participantId: 1 },
          ],
        },
      ],
    },
  };
  writeTimeline(2, parseTimeline(timeline), zlib.gzipSync(JSON.stringify(timeline)), 1);
  markRawLadderAttempt(2, 1);
  assert.deepEqual(pendingRawLadderGames(0, Infinity, Infinity, 0), []);
  assert.deepEqual(pendingRawLadderGames(0, Infinity, Infinity, 2), [{ gameId: 2 }]);
  const owned = rawLadderGame(0, Infinity, 2, 2);
  assert.ok(owned);
  assert.equal(owned.sourceAt, 2);
  const ladderSettingsBeforeDenial = ["ladder_token", "ladder_raw_denials"].map(
    (key) => [key, getSetting(key)] as const,
  );
  setSetting("ladder_token", "first-test-installation");
  markRawLadderDenied(2, owned.signature);
  assert.deepEqual(pendingRawLadderGames(0, Infinity, Infinity, 2), []);
  assert.deepEqual(pendingRawLadderGames(0, Infinity, Infinity, 3), [{ gameId: 2 }]);
  setSetting("ladder_token", "second-test-installation");
  assert.deepEqual(pendingRawLadderGames(0, Infinity, Infinity, 2), [{ gameId: 2 }]);
  for (const [key, value] of ladderSettingsBeforeDenial) {
    if (value === null) db.prepare("DELETE FROM settings WHERE key = ?").run(key);
    else setSetting(key, value);
  }
  assert.deepEqual((await ladderRawPatch(owned, null, completed)).participants, [
    { puuid: ALICE, stats: {}, fastestCompletedItem: { itemId: 103, ms: 4523 } },
  ]);
  assert.deepEqual((await ladderRawPatch(owned, null)).participants, []);
  assert.deepEqual((await ladderRawPatch(owned, null, undefined, false, true)).participants, [
    { puuid: ALICE, stats: {}, skillOrder: "QW" },
  ]);

  assert.deepEqual(
    (await ladderRawPatch(owned, null, completed, true)).participants[0]?.itemTimes,
    [
      { itemId: 103, ms: 4523 },
      { itemId: 104, ms: 6000 },
    ],
  );
  assert.deepEqual(
    (await ladderRawPatch({ ...owned, platform: "na1" }, null, completed)).participants,
    [],
  );
  markRawLadderAttempt(2, owned.sourceAt);
  assert.deepEqual(pendingRawLadderGames(0, Infinity, Infinity, 2), []);
}
db.prepare("DELETE FROM match_participants WHERE game_id = 1 AND participant_id = 10").run();
assert.deepEqual(pendingLadderGames(0, 10), []);
assert.equal(ladderMatch(1), null);
const fromSearch = ladderGame(6);
fromSearch.participants.forEach((p, i) => (p.puuid = `${i}`.padEnd(78, "s")));
assert.ok(insertGameFull(fromSearch, "0".padEnd(78, "s"), "search-import", true));
assert.ok(insertGameFull(ladderGame(6), ALICE, "lcu"));
assert.equal(ladderMatch(6)?.uploaderPuuid, ALICE);

// A game an import adds never goes to the ranking; one already waiting still does
const ladderImportFile = path.join(base, "ladder-import.json");
const ladderImportGame = { ...ladderGame(7), _ownerPuuid: ALICE };
fs.writeFileSync(ladderImportFile, JSON.stringify({ version: 4, games: [ladderImportGame] }));
assert.equal((await importData(ladderImportFile)).imported, 1);
assert.deepEqual(pendingLadderGames(0, 10), [6]);

// An ARAM game goes only when played from the ARAM consent time on; without one, never
assert.ok(insertGameFull(ladderGame(8, 450), ALICE, "lcu"));
const aramPlayed = ladderGame(8).gameCreation;
for (const [aramSince, pending] of [
  [undefined, [6]],
  [aramPlayed, [6, 8]],
  [aramPlayed + 1, [6]],
] as const) {
  assert.deepEqual(pendingLadderGames(0, 10, aramSince).sort(), pending);
}
const completeSetup = {
  primaryStyle: 8000,
  secondaryStyle: 8100,
  runes: [8005, 8009, 9104, 8014, 8106, 8139],
  shards: [5005, 5008, 5001],
};
savePostGameData(8, ALICE, "sgp_summary", {
  participants: [
    {
      puuid: ALICE,
      perks: {
        styles: [
          { style: 8000, selections: completeSetup.runes.slice(0, 4).map((perk) => ({ perk })) },
          { style: 8100, selections: completeSetup.runes.slice(4).map((perk) => ({ perk })) },
        ],
        statPerks: { offense: 5005, flex: 5008, defense: 5001 },
      },
    },
  ],
});
const withRunes = ladderMatch(8);
assert.ok(withRunes);
assert.deepEqual(withRunes.match.participants[0].runeSetup, completeSetup);
assert.equal(withRunes.match.participants[1].runeSetup, undefined);
assert.deepEqual(ladderRecordPatch(withRunes).participants[0].runeSetup, completeSetup);
assert.equal(ladderMatch(8, false)?.match.participants[0].runeSetup, undefined);
markLadderUpload(8, "recorded");
assert.deepEqual(pendingLadderGames(0, 10, aramPlayed, true, true), [8]);
assert.deepEqual(pendingLadderGames(0, 10, aramPlayed + 1, true, true), []);
markLadderUpload(8, "recorded-runes", Date.now() + 1);
assert.deepEqual(pendingLadderGames(0, 10, aramPlayed, true, true), []);
const v5Participants = ladderGame(8, 450).participants.map((player, index) => ({
  participantId: player.participantId,
  teamId: player.teamId,
  championId: player.championId,
  puuid: `${index}`.padEnd(78, "s"),
  ...(index === 1 && {
    perkPrimaryStyle: completeSetup.primaryStyle,
    perkSubStyle: completeSetup.secondaryStyle,
    ...Object.fromEntries(completeSetup.runes.map((rune, slot) => [`perk${slot}`, rune])),
    ...Object.fromEntries(completeSetup.shards.map((shard, slot) => [`statPerk${slot}`, shard])),
  }),
}));
markLadderUpload(8, "recorded-runes", Date.now());
for (const matchId of ["EUW1_8", "EUN1_8"]) {
  savePostGameData(8, ALICE, "match_v5", {
    metadata: { matchId },
    info: { participants: v5Participants },
  });
  assert.deepEqual(
    ladderMatch(8)?.match.participants[1].runeSetup,
    matchId === "EUN1_8" ? completeSetup : undefined,
  );
}
assert.deepEqual(pendingLadderGames(0, 10, aramPlayed, true, true), [8]);

// Nothing leaves the computer without consent; game 6 is waiting to be sent
const requests: string[] = [];
let lastLiveBody: unknown;
const uploadRequestId = "ec86c656-891a-443a-b07a-272591ae498e";
const duplicateRequestId = "99fcce2d-df47-4be6-bcb9-17267ab113ed";
let repeatUpload = false;
globalThis.fetch = async (url, init) => {
  requests.push(String(url));
  if (String(url).endsWith("/api/health"))
    return new Response("{}", { headers: { "Rift-Ladder-Telemetry": "runes,lobbies" } });
  if (
    String(url).endsWith("/api/ingest") &&
    typeof init?.body === "string" &&
    JSON.parse(init.body).match.gameId === 6
  ) {
    return Response.json(
      { status: repeatUpload ? "duplicate" : "created" },
      {
        status: repeatUpload ? 200 : 201,
        headers: { "Rift-Ladder-Request-Id": repeatUpload ? duplicateRequestId : uploadRequestId },
      },
    );
  }
  if (String(url).endsWith("/api/live") && typeof init?.body === "string")
    lastLiveBody = JSON.parse(init.body);
  return new Response("{}", { status: 503 });
};
setSetting("ladder_since", "1");
for (const answer of ["", "false"]) {
  setSetting("ladder_enabled", answer);
  await sendPendingLadderGames();
}
assert.deepEqual(requests, []);
setSetting("ladder_enabled", "true");
await sendPendingLadderGames();
assert.deepEqual(requests, [`${LADDER_BASE_URL}/api/health`, `${LADDER_BASE_URL}/api/register`]);

// A game whose full stats are still being fetched is not sent until the fetch ends, here in failure
setSetting("ladder_token", "t");
requests.length = 0;
setSetting("ladder_live_notice", "true");
const liveReport = {
  uploaderPuuid: ALICE,
  championId: 10,
  queueId: 2400,
  gameId: 808,
  gameTime: 120,
};
db.prepare(
  "INSERT INTO summoner (puuid, game_name, tag_line, updated_at) VALUES ('old', 'alice', 'eune', 1)",
).run();
for (const hidden of [ALICE, "old"]) {
  setSetting("hidden_accounts", JSON.stringify([hidden]));
  await sendLadderLive(liveReport);
}
assert.deepEqual(requests, []);
setSetting("hidden_accounts", "[]");
await sendLadderLive(liveReport);
assert.deepEqual(requests, [`${LADDER_BASE_URL}/api/live`]);
assert.deepEqual(lastLiveBody, {
  uploaderPuuid: ALICE,
  championId: 10,
  queueId: 2400,
  gameTime: 120,
  lobby: { platform: "eun1", gameId: 808 },
});
await sendLadderLive({ ...liveReport, gameTime: 123 });
assert.deepEqual(requests, [`${LADDER_BASE_URL}/api/live`]);
requests.length = 0;
const ingest = `${LADDER_BASE_URL}/api/ingest`;
// The asserts above narrow `requests` to an empty array
const ingested = () => (requests as string[]).includes(ingest);
assert.ok(ladderAwaits(2400, Date.now()));
assert.ok(!ladderAwaits(2400, 0), "a game older than the consent is not waited for");
assert.ok(!ladderAwaits(450, Date.now()), "an older Mayhem consent sends no ARAM game yet");
setSetting("ladder_aram_since", "1000");
assert.ok(ladderAwaits(450, 1000));
assert.ok(!ladderAwaits(450, 999), "an ARAM game older than its consent time is not sent");
assert.ok(!ladderAwaits(420, Date.now()), "other queues do not go to the ranking");
// Cleared, so the held game below is the only one waiting
setSetting("ladder_aram_since", "");
void autoFetchTimelineQuiet(6, 2400, () => assert.fail("the fetch cannot succeed here"));
await sendPendingLadderGames();
assert.ok(!ingested());
for (let i = 0; i < 600 && !ingested(); i++) {
  await new Promise((resolve) => setTimeout(resolve, 100));
}
assert.ok(ingested());
await sendPendingLadderGames();
assert.deepEqual(
  db
    .prepare("SELECT game_id, result FROM ladder_upload_receipts WHERE request_id = ? LIMIT 1")
    .get(uploadRequestId),
  { game_id: 6, result: "created" },
);
// Requeue this fixture to exercise a second acknowledgment for the same game.
repeatUpload = true;
db.prepare("DELETE FROM ladder_uploads WHERE game_id = 6").run();
await sendPendingLadderGames();
assert.deepEqual(
  db
    .prepare(
      "SELECT request_id, result FROM ladder_upload_receipts WHERE game_id = 6 ORDER BY result LIMIT 3",
    )
    .all(),
  [
    { request_id: uploadRequestId, result: "created" },
    { request_id: duplicateRequestId, result: "duplicate" },
  ],
);

// An older server and an active game defer the new backfill. A catalog outage must
// leave the historical purchase eligible without delaying its other timeline stats.
{
  await sendPendingLadderGames();
  markLadderUpload(6, "recorded");
  const now = Date.now;
  let time = now() + 700_000;
  Date.now = () => time;
  let supported = false;
  let catalogs = 0;
  const patches: unknown[] = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/api/health")) {
      const headers = new Headers({ "Rift-Ladder-Raw-Records": "1" });
      if (supported) headers.set("Rift-Ladder-Completed-Item", "1");
      return new Response("{}", { headers });
    }
    if (String(url).endsWith("/item.json")) {
      if (++catalogs === 1) return new Response("", { status: 403 });
      return Response.json({
        version: "15.20.1",
        data: { 103: { name: "Greaves", gold: { total: 1100 }, from: ["102"], tags: ["Boots"] } },
      });
    }
    if (String(url).endsWith("/api/raw-records") && typeof init?.body === "string") {
      const body = JSON.parse(init.body);
      if (body.gameId === 2) patches.push(body.participants);
      return Response.json({ updated: 1 });
    }
    return new Response("", { status: 503 });
  };
  try {
    await sendPendingLadderGames();
    assert.equal(getSetting("ladder_completed_item_since"), null);
    supported = true;
    time += 70_000;
    noteGameflowPhase("ChampSelect");
    await sendPendingLadderGames();
    assert.equal(catalogs, 0);
    noteGameflowPhase(null);
    await sendPendingLadderGames();
    assert.equal(catalogs, 1);
    assert.equal(patches.length, 0);
    time += 700_000;
    await sendPendingLadderGames();
    assert.deepEqual(patches, [
      [{ puuid: ALICE, stats: {}, fastestCompletedItem: { itemId: 103, ms: 4523 } }],
    ]);
    time += 700_000;
    await sendPendingLadderGames();
    assert.equal(patches.length, 1);
  } finally {
    noteGameflowPhase(null);
    Date.now = now;
    globalThis.fetch = realFetch;
  }
}

// A batch-capable server takes the same eligible match with its timeline in gzip.
{
  const now = Date.now;
  const uploads: unknown[] = [];
  const fallbackAttempts: (number | "batch")[] = [];
  let healthRequests = 0;
  const consent = getSetting("ladder_since");
  const token = getSetting("ladder_token");
  let batchFails: "entry" | "once" | "http" | "limited" | undefined;
  let offset = 3_000_000;
  Date.now = () => now() + offset;
  setSetting("ladder_completed_item_since", "");
  db.prepare("DELETE FROM ladder_uploads WHERE game_id = 2").run();
  const receipt = "6a24456d-f11c-4099-81ed-03284c3c0d0f";
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/api/health")) {
      healthRequests++;
      return Response.json(
        { ok: true },
        {
          headers: {
            "Rift-Ladder-Batch-Ingest": "1",
            "Rift-Ladder-Raw-Records": "1",
            "Rift-Ladder-Skill-Order": "1",
          },
        },
      );
    }
    if (String(url).endsWith("/api/ingest")) {
      if (batchFails && typeof init?.body === "string") {
        const { match } = JSON.parse(init.body);
        fallbackAttempts.push(match.gameId);
        return new Response("{}", {
          status: batchFails === "http" && match.gameId === 2 ? 503 : 201,
        });
      }
      assert.equal(new Headers(init?.headers).get("Content-Encoding"), "gzip");
      assert.ok(init?.body instanceof Uint8Array);
      const { games } = JSON.parse(zlib.gunzipSync(init.body).toString("utf8"));
      if (batchFails === "limited") {
        fallbackAttempts.push("batch");
        return Response.json(
          {
            games: games.map(({ match }: { match: { gameId: number; platform: string } }) => ({
              gameId: match.gameId,
              platform: match.platform,
              status: "limited",
            })),
          },
          { headers: { "Retry-After": "1200" } },
        );
      }
      if (batchFails) {
        assert.deepEqual(
          games.map(({ match }: { match: { gameId: number } }) => match.gameId),
          [2, 6],
        );
        fallbackAttempts.push("batch");
        if (batchFails === "http" || (batchFails === "once" && fallbackAttempts.length === 1)) {
          return new Response("{}", { status: 503 });
        }
        if (batchFails === "entry") {
          return Response.json({
            games: [
              { status: "rejected" },
              { gameId: 6, platform: games[1].match.platform, status: "created" },
            ],
          });
        }
      }
      uploads.push(...games);
      return Response.json({
        games: games.map(({ match }: { match: { gameId: number; platform: string } }) => ({
          gameId: match.gameId,
          platform: match.platform,
          status: "created",
          requestId: receipt,
        })),
      });
    }
    return new Response("{}", { status: 503 });
  };
  try {
    setSetting("hidden_accounts", JSON.stringify([ALICE]));
    await sendPendingLadderGames();
    assert.equal(uploads.length, 0);
    setSetting("hidden_accounts", "[]");
    await sendPendingLadderGames();
    assert.equal(uploads.length, 1);
    assert.deepEqual((uploads[0] as { raw: { participants: unknown[] } }).raw.participants, [
      { puuid: ALICE, stats: {}, skillOrder: "QW" },
    ]);
    assert.deepEqual(
      db
        .prepare("SELECT game_id, result FROM ladder_upload_receipts WHERE request_id = ? LIMIT 1")
        .get(receipt),
      { game_id: 2, result: "created" },
    );

    batchFails = "entry";
    db.prepare("DELETE FROM ladder_uploads WHERE game_id IN (2, 6)").run();
    await sendPendingLadderGames();
    assert.deepEqual(fallbackAttempts, ["batch", 2]);
    assert.deepEqual(
      db
        .prepare(
          "SELECT game_id, result FROM ladder_uploads WHERE game_id IN (2, 6) ORDER BY game_id",
        )
        .all(),
      [
        { game_id: 2, result: "recorded" },
        { game_id: 6, result: "recorded" },
      ],
    );

    offset += 70_000;
    fallbackAttempts.length = 0;
    batchFails = "once";
    db.prepare("DELETE FROM ladder_uploads WHERE game_id IN (2, 6)").run();
    await sendPendingLadderGames();
    assert.deepEqual(fallbackAttempts, ["batch", "batch"]);
    assert.deepEqual(
      db
        .prepare(
          "SELECT game_id, result FROM ladder_uploads WHERE game_id IN (2, 6) ORDER BY game_id",
        )
        .all(),
      [
        { game_id: 2, result: "recorded" },
        { game_id: 6, result: "recorded" },
      ],
    );

    offset += 70_000;
    fallbackAttempts.length = 0;
    batchFails = "limited";
    db.prepare("DELETE FROM ladder_uploads WHERE game_id = 2").run();
    await sendPendingLadderGames();
    assert.deepEqual(fallbackAttempts, ["batch"]);
    assert.equal(
      db.prepare("SELECT result FROM ladder_uploads WHERE game_id = 2").get(),
      undefined,
    );
    batchFails = undefined;
    offset += 1_199_000;
    const uploadsBeforeReset = uploads.length;
    await sendPendingLadderGames();
    assert.equal(uploads.length, uploadsBeforeReset);
    offset += 2_000;
    await sendPendingLadderGames();
    assert.equal(uploads.length, uploadsBeforeReset + 1);
    assert.deepEqual(db.prepare("SELECT result FROM ladder_uploads WHERE game_id = 2").get(), {
      result: "recorded",
    });

    fallbackAttempts.length = 0;
    batchFails = "http";
    db.prepare("DELETE FROM ladder_uploads WHERE game_id IN (2, 6)").run();
    await sendPendingLadderGames();
    assert.deepEqual(fallbackAttempts, ["batch", "batch", 2, 6]);
    assert.deepEqual(
      db.prepare("SELECT game_id, result FROM ladder_uploads WHERE game_id IN (2, 6)").all(),
      [{ game_id: 6, result: "recorded" }],
    );

    const previousHealthRequests = healthRequests;
    offset += 70_000;
    markLadderUpload(6, "created");
    setSetting("ladder_token", "");
    await sendPendingLadderGames();
    assert.equal(healthRequests, previousHealthRequests);

    setSetting("ladder_token", token ?? "");
    setSetting("ladder_since", String(now() + offset + 1_000_000));
    await sendPendingLadderGames();
    assert.equal(healthRequests, previousHealthRequests);
  } finally {
    Date.now = now;
    globalThis.fetch = realFetch;
    setSetting("ladder_since", consent ?? "");
    setSetting("ladder_token", token ?? "");
    setSetting("ladder_skill_order_since", "");
  }
}

// After a quota outage, retry only the 20 newest eligible matches on the first pass.
{
  const now = Date.now;
  let time = now() + 20_000_000;
  Date.now = () => time;
  const playedAt = time - 3 * 86_400_000;
  setSetting("ladder_since", String(playedAt));
  const ids = Array.from({ length: 26 }, (_, index) => 3001 + index);
  for (const id of ids) {
    const data = ladderGame(id, id === 3025 ? 3270 : 2400);
    data.gameCreation = id === 3026 ? playedAt - 1 : playedAt + id;
    assert.ok(insertGameFull(data, ALICE, "lcu"));
  }
  markLadderUpload(3024, "duplicate");
  let healthy = false;
  let limited = true;
  const batches: number[][] = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/api/health")) {
      return Response.json(
        {},
        {
          status: healthy ? 200 : 500,
          headers: { "Rift-Ladder-Batch-Ingest": "1" },
        },
      );
    }
    assert.equal(String(url), ingest);
    assert.ok(init?.body instanceof Uint8Array);
    const { games } = JSON.parse(zlib.gunzipSync(init.body).toString("utf8"));
    batches.push(games.map(({ match }: { match: { gameId: number } }) => match.gameId));
    if (limited) return Response.json({}, { status: 429, headers: { "Retry-After": "120" } });
    return Response.json({
      games: games.map(({ match }: { match: { gameId: number; platform: string } }) => ({
        gameId: match.gameId,
        platform: match.platform,
        status: "created",
      })),
    });
  };
  try {
    await sendPendingLadderGames();
    assert.equal(batches.length, 0);
    assert.deepEqual(pendingLadderGames(playedAt, 30), ids.slice(0, 23));
    healthy = true;
    time += 60_001;
    await sendPendingLadderGames();
    const latest = ids.slice(3, 23).reverse();
    assert.deepEqual(batches, [latest]);
    time += 119_999;
    await sendPendingLadderGames();
    assert.equal(batches.length, 1);
    limited = false;
    time += 1;
    await sendPendingLadderGames();
    assert.deepEqual(batches, [latest, latest]);
    assert.deepEqual(pendingLadderGames(playedAt, 30), ids.slice(0, 3));
    await sendPendingLadderGames();
    assert.deepEqual(batches, [latest, latest, ids.slice(0, 3)]);
    assert.deepEqual(pendingLadderGames(playedAt, 30), []);
  } finally {
    globalThis.fetch = realFetch;
    Date.now = now;
  }
}

// In the foes view the row is the opponent's, so their build must not be ours
await openDb("foes");
await seed();
db.prepare(
  "UPDATE match_participants SET item0 = 1000 + participant_id, double_kills = participant_id, spell1 = participant_id WHERE game_id = 1001",
).run();
db.prepare(
  "INSERT INTO match_participant_augments (game_id, participant_id, slot, augment_id) VALUES (1001, 6, 0, 77)",
).run();
db.prepare("UPDATE player_stats SET item0 = 9999 WHERE game_id = 1001").run();
const [foeRow] = getTeammateDetail("x1", undefined, "enemies")?.matches ?? [];
assert.deepEqual(
  [foeRow.champion_id, foeRow.item0, foeRow.double_kills, foeRow.spell1, foeRow.augment_ids],
  [15, 1006, 6, 6, "77"],
);
// Among friends the row stays ours and their build is on `friend`
const [friendRow] = getTeammateDetail("p1001-1")?.matches ?? [];
assert.deepEqual(
  [friendRow.item0, friendRow.friend.item0, friendRow.friend.double_kills],
  [9999, 1002, 2],
);
// For the comparison, the foes view also carries our build on `friend`
assert.equal(foeRow.friend.item0, 9999);
// With another account of ours picked, "you" is that account's line, not the game owner's
db.prepare(
  "INSERT INTO summoner (puuid, game_name, tag_line, updated_at) VALUES (?, 'Mine', 'EUNE', 0)",
).run("p1001-6");
invalidateAllCaches();
const [altRow] = getTeammateDetail("x1", undefined, "friends", "full", "p1001-6")?.matches ?? [];
assert.deepEqual([altRow.champion_id, altRow.item0, altRow.puuid], [16, 1007, "p1001-6"]);
// A game without the owner's saved row (an imported one) still opens
db.prepare("DELETE FROM player_stats WHERE game_id = 1001").run();
invalidateAllCaches();
assert.equal(getTeammateDetail("p1001-1", undefined, "friends", "full", ALICE)?.matches.length, 1);

// Champ select and Home ask for their own slice of the list
assert.equal(getTeammateStats(undefined, "friends", "full", undefined, { limit: 1 }).length, 1);
assert.deepEqual(
  getTeammateStats(undefined, "enemies", "full", undefined, { players: ["x1"] }).map((t) => t.key),
  ["x1"],
);

// The account picked in the app limits every teammate list
assert.equal(getTeammateDetail("x1", undefined, "enemies", "full", "nobody"), null);
assert.deepEqual(getTeammateStats(undefined, "friends", "full", "nobody"), []);
assert.deepEqual(getTeammateChampions(undefined, "friends", "full", "nobody"), []);
assert.deepEqual(getTeammateGroups(undefined, "full", "nobody"), []);
// A second saved account gets its own row for a game only the first one stored
await openDb("shared-game");
await seed();
assert.ok(insertGameFull(game(1005, ALICE, BOB), ALICE, "lcu"));
const bobRow = () =>
  db
    .prepare(
      "SELECT champion_id FROM tracked_game_stats WHERE game_id = 1005 AND puuid = ? LIMIT 1",
    )
    .get(BOB);
assert.equal(bobRow(), undefined);
assert.equal(backfillMissingTrackedRows(), 1);
assert.deepEqual(bobRow(), { champion_id: 15 });
assert.equal(backfillMissingTrackedRows(), 0);

// Only a history download moves the last sync time; reading the client keeps it
const syncedAt = () =>
  db.prepare("SELECT last_sync_at FROM riot_sync_state WHERE puuid = ? LIMIT 1").get(BOB);
setRiotSyncState(BOB, "eun1", false);
assert.deepEqual(syncedAt(), { last_sync_at: null });
setRiotSyncState(BOB, "eun1", true);
const first = syncedAt();
setRiotSyncState(BOB, "euw1", false);
assert.deepEqual(syncedAt(), first);

// An answer from the client with blank fields leaves the stored account as it was
const bobAccount = () =>
  db
    .prepare(
      "SELECT game_name, tag_line, profile_icon, platform, summoner_level FROM summoner WHERE puuid = ? LIMIT 1",
    )
    .get(BOB);
const bobBefore = bobAccount();
const blank = { puuid: BOB, gameName: "", tagLine: "", displayName: "", platform: "" };
upsertSummoner({ ...blank, summonerLevel: 0 }, "lcu");
saveAccountSnapshot({ ...blank, summonerLevel: 0 });
assert.deepEqual(bobAccount(), bobBefore);
// Nor does a blank tag strip the tag from that account's matches
updateParticipantNames(BOB, "Bobby", "");
assert.deepEqual(
  db
    .prepare(
      "SELECT game_name, tag_line FROM match_participants WHERE game_id = 1005 AND puuid = ? LIMIT 1",
    )
    .get(BOB),
  { game_name: "Bobby", tag_line: "EUNE" },
);

// A legacy Riot match with the same displayed player name stays at its original owner.
await openDb("unresolved-riot-owner");
await seed();
const unresolved = "unverified-riot-owner";
const legacyGame = game(5050, unresolved, ALICE, "Alice");
assert.equal(storeGameFull(legacyGame, "missing-owner", "riot-sync"), "no-owner-row");
assert.equal(
  storeGameFull(legacyGame, "missing-owner", "lcu", false, { gameName: "Alice", tagLine: "EUNE" }),
  "no-owner-row",
);
assert.equal(storeGameFull(legacyGame, unresolved, "riot-sync"), "inserted");
assert.equal(storeGameFull(legacyGame, ALICE, "riot-sync"), "inserted");
assert.equal(storeGameFull(legacyGame, ALICE, "riot-sync"), "duplicate");
setSetting("puuid_reconciled_v1", "0");
reconcileOwnerPuuids();
assert.equal(countUnresolvedRiotGames(), 1);
const ownerReview = scanMissingData(null, { everything: true, only: "riot-owner-review" });
assert.deepEqual(
  ownerReview.checks[0].games.map(({ gameId }) => gameId),
  [5050],
);
assert.equal(db.prepare("SELECT puuid FROM games WHERE game_id = 5050").pluck().get(), unresolved);
assert.deepEqual(
  (
    db
      .prepare("SELECT puuid FROM tracked_game_stats WHERE game_id = 5050")
      .pluck()
      .all() as string[]
  ).sort(),
  [ALICE, unresolved].sort(),
);

const runeUpgradeGame = game(5051, ALICE, BOB);
Object.assign(runeUpgradeGame.participants[0], { perk0: 8005, statPerk0: 5008 });
assert.ok(insertGameFull(runeUpgradeGame, ALICE, "lcu"));
saveGameExtra(5051, "sgp_summary", {
  gameId: 5051,
  participants: [{ puuid: ALICE, participantId: 1, stats: { statPerk2: 5011 } }],
});
db.exec("DROP TABLE match_participant_runes; PRAGMA user_version = 42");
closeDatabase();
await initDatabase({ backupBeforeMigration: false });
assert.equal(db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
const migratedRune = reads
  .getRuneHistory(450, undefined, ALICE)
  .find(({ gameId }) => gameId === 5051);
assert.deepEqual(migratedRune?.setup.shards, [5008, null, 5011]);
assert.equal(migratedRune?.setup.runes[0], 8005);

const correctedOwner = "corrected-owner";
upsertSummoner(
  { puuid: correctedOwner, gameName: "Corrected", tagLine: "NA", platform: "NA1" },
  "lcu",
);
db.prepare("UPDATE games SET puuid = ? WHERE game_id = 5051").run(correctedOwner);
db.prepare(
  "UPDATE match_participants SET puuid = ? WHERE game_id = 5051 AND participant_id = 1",
).run(correctedOwner);
assert.equal(resolveGamePlatform(5051), "NA1", "the stored match owner selects its platform");
assert.deepEqual(reads.getRuneHistory(450, undefined, correctedOwner)[0]?.setup.shards, [
  null,
  null,
  null,
]);
assert.equal(
  writeRuneEvidence(5051, 450, {
    participants: [{ participantId: 1, puuid: correctedOwner, stats: { statPerk0: 5001 } }],
  }),
  1,
);
invalidateAllCaches();
assert.deepEqual(reads.getRuneHistory(450, undefined, correctedOwner)[0]?.setup.shards, [
  5001,
  null,
  null,
]);

closeDatabase();
console.log("transfer checks passed");
