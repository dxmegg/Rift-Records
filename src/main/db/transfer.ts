import fs from "fs";
import zlib from "zlib";
import { pipeline } from "stream";
import { pipeline as pipelineDone } from "stream/promises";
import { db, type GameSource } from "../db";
import { unpackRaw } from "./payloads";
import { insertGameFull, insertTrackedStatsOnly } from "./ingest";
import { getDeletedGameIds, isDeletedGame } from "./matches";
import { saveMatchAnnotations } from "./match-annotations";
import { parseMatchAnnotations, type MatchAnnotations } from "../../shared/match-annotations";
import { TELEMETRY_COLUMNS } from "./payload-parse";
import { applySummaryPositions } from "./eog";
import { upsertSummoner, restoreSummonerFull, getAllPuuids, handOverOwnedGames } from "./summoner";
import { getSetting, setSetting } from "./settings";
import { mergePersonalGoals, PERSONAL_GOALS_KEY } from "./personal-goals";
import {
  backfillScores,
  rebuildDerivedStats,
  recalculateAllScores,
  repairDerivedScores,
  scoreFormulaKey,
} from "./scoring";
import { createTimelineImporter, TIMELINE_PAGE_SIZE } from "./transfer-timeline";
import { invalidateDashboardCache } from "./dashboard-cache";
import { alignOwnerPuuids, rebuildParticipantsFromPayloads } from "./schema";
import { LADDER_SETTINGS } from "../../shared/ladder";
import type { ExportProgress, ImportProgress } from "../../shared/api";
import { MAYHEM_QUEUE_IDS } from "../../shared/queues";

// ---- Export / Import ----

// Every record is written independently so neither the exporter nor importer
// needs to materialize the complete backup as one V8 string.
const EXPORT_PAGE_SIZE = 200;
const EXPORT_BATCH_LENGTH = 1 << 20;
// Settings that describe this computer or this database file: never exported, and ignored when an
// older file still carries them
const LOCAL_SETTINGS = new Set([
  "auto_start",
  "auto_start_path",
  "minimize_to_tray",
  "update_attempted",
  "last_quick_check",
  "vacuum_pending",
  // Set by the repairs on this database; the file's value says nothing about the one here
  "puuid_reconciled_v1",
  // Error reporting is consented to on this computer, under this computer's id
  "report_enabled",
  "report_notice_seen",
  "report_install_id",
  // The ranking is consented to on this computer, under this computer's token
  ...LADDER_SETTINGS,
]);
// Rough cost of importing one record, for the progress bar: a game costs far more than an event
const IMPORT_WEIGHTS: Record<string, number> = {
  game: 150,
  challenges: 150,
  telemetry: 150,
  timelineStatus: 300,
  timelineFrame: 1,
  timelineEvent: 1,
};

export async function writeExportTo(
  filePath: string,
  onProgress?: (progress: ExportProgress) => void,
  mayhemOnly = false,
): Promise<{ games: number; skipped?: number }> {
  // Queue ids are numeric constants, so inlining them is safe
  const mayhemIds = MAYHEM_QUEUE_IDS.join(",");
  const gamesWhere = mayhemOnly ? ` AND queue_id IN (${mayhemIds})` : "";
  const timelineWhere = mayhemOnly
    ? ` AND game_id IN (SELECT game_id FROM games WHERE queue_id IN (${mayhemIds}))`
    : "";
  const out = fs.createWriteStream(filePath);
  const gz = zlib.createGzip();
  // A failed write (full disk, drive pulled out) has to reject the export, not hang it
  const written = pipelineDone(gz, out);
  written.catch(() => {});
  // Lines are handed to gzip a megabyte at a time: waiting on each one made an export 3x slower
  let batch: string[] = [];
  let batchLength = 0;
  const flush = () => {
    const text = batch.join("");
    batch = [];
    batchLength = 0;
    const accepted = new Promise<void>((resolve, reject) => {
      gz.write(text, (err) => (err ? reject(err) : resolve()));
    });
    return Promise.race([accepted, written]);
  };
  const write = (record: object): Promise<void> | undefined => {
    const line = `${JSON.stringify(record)}\n`;
    batch.push(line);
    batchLength += line.length;
    return batchLength >= EXPORT_BATCH_LENGTH ? flush() : undefined;
  };
  // Each phase has its slice of the bar, sized by how long it takes
  const percent = (from: number, to: number, current: number, total: number) =>
    Math.floor(from + (to - from) * (total > 0 ? Math.min(1, current / total) : 1));

  let count = 0;
  try {
    const totalGames = (
      db
        .prepare(`SELECT COUNT(*) AS count FROM games WHERE raw_gz IS NOT NULL${gamesWhere}`)
        .get() as { count: number }
    ).count;
    const countTimeline = (table: string, extra = "") =>
      (
        db
          .prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE 1=1${timelineWhere}${extra}`)
          .get() as {
          count: number;
        }
      ).count;
    // Frames and events of a game whose raw timeline is kept are not written: the import
    // parses them again from that payload
    const withoutRaw = (table: string) =>
      ` AND NOT EXISTS (SELECT 1 FROM match_timeline_status s
        WHERE s.game_id = ${table}.game_id AND s.raw_gz IS NOT NULL AND length(s.raw_gz) > 0)`;
    const totalStatuses = countTimeline("match_timeline_status");
    const totalFrames = countTimeline("match_timeline_frames", withoutRaw("match_timeline_frames"));
    const totalEvents = countTimeline("match_timeline_events", withoutRaw("match_timeline_events"));
    const summoners = db.prepare("SELECT * FROM summoner").all();
    const settings = (
      db.prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[]
    ).filter(
      (setting) =>
        !LOCAL_SETTINGS.has(setting.key) &&
        // A one-mode file does not hold the whole history, so it must not claim so
        !(mayhemOnly && setting.key.startsWith("backfill_complete_")),
    );
    const ignoredGames = db.prepare("SELECT game_id FROM ignored_games").all();
    const deletedGames = db.prepare("SELECT game_id FROM deleted_games").all();
    const riotSyncState = db
      .prepare("SELECT puuid, platform, last_sync_at, last_match_id, complete FROM riot_sync_state")
      .all();
    // How many records of each costly kind follow, so an import can show how far it is
    const countRows = (sql: string) => (db.prepare(sql).get() as { count: number }).count;
    const totals = {
      game: totalGames,
      challenges: countRows(`SELECT COUNT(*) AS count FROM (SELECT 1 FROM match_challenge_values
        WHERE 1=1${timelineWhere} GROUP BY game_id, participant_id)`),
      telemetry: countRows(`SELECT COUNT(*) AS count FROM match_participants
        WHERE (${TELEMETRY_COLUMNS.map((c) => `${c} <> 0`).join(" OR ")})${timelineWhere}`),
      timelineStatus: totalStatuses,
      timelineFrame: totalFrames,
      timelineEvent: totalEvents,
    };
    // v7 added trackedAccount, challenges and telemetry records, v8 deletedGame, v9 left the frames
    // and events of a game with a raw timeline out; v6 files still import
    await write({ type: "header", version: 9, exportedAt: Date.now(), totals });
    for (const summoner of summoners) await write({ type: "summoner", data: summoner });
    for (const setting of settings) await write({ type: "setting", data: setting });
    for (const ignoredGame of ignoredGames) {
      await write({ type: "ignoredGame", data: ignoredGame });
    }
    for (const deletedGame of deletedGames) {
      await write({ type: "deletedGame", data: deletedGame });
    }
    for (const syncState of riotSyncState) {
      await write({ type: "riotSyncState", data: syncState });
    }

    // Keyset paging, not LIMIT/OFFSET: each query completes before the next
    // await, so no statement is left open across one — a statement still
    // running when a poll tries to insert a game would fail as busy. Paging by
    // last id also stays correct if rows arrive mid-export.
    const page = db.prepare(`
      SELECT game_id, raw_gz, puuid, favorite, source,
        (SELECT note FROM match_notes WHERE game_id = g.game_id LIMIT 1) AS match_note,
        (SELECT json_group_array(name) FROM match_tags WHERE game_id = g.game_id) AS match_tags,
        (SELECT json_group_array(json_object('request_id', request_id, 'done_at', done_at, 'result', result))
         FROM ladder_upload_receipts WHERE game_id = g.game_id) AS receipts
      FROM games g
      WHERE raw_gz IS NOT NULL AND game_id > ?${gamesWhere}
      ORDER BY game_id
      LIMIT ?
    `);

    let lastId = 0;
    for (;;) {
      const rows = page.all(lastId, EXPORT_PAGE_SIZE) as {
        game_id: number;
        raw_gz: Buffer;
        puuid: string;
        favorite: number;
        source: GameSource;
        match_note: string | null;
        match_tags: string;
        receipts: string;
      }[];
      if (rows.length === 0) break;

      for (const row of rows) {
        // A backup stays the untouched payloads, so an import into any version
        // rebuilds whatever that version derives from them.
        const game = unpackRaw(row.raw_gz);
        if (!game) continue;
        game._ownerPuuid = row.puuid;
        game._favorite = row.favorite;
        game._source = row.source;
        // Keep private annotations outside the raw game records, including for older readers.
        if (row.match_note || row.match_tags !== "[]")
          await write({
            type: "matchAnnotations",
            data: {
              game_id: row.game_id,
              note: row.match_note ?? "",
              tags: JSON.parse(row.match_tags),
            },
          });
        const receipts = JSON.parse(row.receipts) as unknown[];
        await write({ type: "game", data: game, ...(receipts.length > 0 && { receipts }) });
        count++;
      }
      lastId = rows[rows.length - 1].game_id;
      onProgress?.({
        phase: "games",
        current: count,
        total: totalGames,
        label: "Writing games",
        percent: percent(0, 30, count, totalGames),
      });
    }

    // A game is written once, under its owner; any other tracked account's row in it is copied
    // as is, since its payload may know that account by another id
    const trackedAccounts = db
      .prepare(`
        SELECT t.* FROM tracked_game_stats t JOIN games g USING (game_id)
        WHERE t.puuid <> g.puuid AND g.raw_gz IS NOT NULL${gamesWhere}
      `)
      .all();
    for (const row of trackedAccounts) await write({ type: "trackedAccount", data: row });

    // Counters fetched after the game was stored are not in its payload. One record per
    // player; a player split across two pages just becomes two records.
    // Paged by the stored key: the view's names have no index to order by
    const challengePage = db.prepare(`
      SELECT game_id, participant_id, name_id, n.name AS challenge_key, value
      FROM match_challenge_values JOIN match_challenge_names n ON n.id = name_id
      WHERE (game_id, participant_id, name_id) > (?, ?, ?)${timelineWhere}
      ORDER BY game_id, participant_id, name_id
      LIMIT ?
    `);
    let lastChallenge = { game_id: 0, participant_id: -1, name_id: -1 };
    // A player can span two pages, so count each one once to keep current within total
    let challengeCount = 0;
    let lastCounted = "";
    for (;;) {
      const rows = challengePage.all(
        lastChallenge.game_id,
        lastChallenge.participant_id,
        lastChallenge.name_id,
        TIMELINE_PAGE_SIZE,
      ) as Array<{
        game_id: number;
        participant_id: number;
        name_id: number;
        challenge_key: string;
        value: number;
      }>;
      if (rows.length === 0) break;
      const players = new Map<
        string,
        { game_id: number; participant_id: number; values: Record<string, number> }
      >();
      for (const row of rows) {
        const key = `${row.game_id}:${row.participant_id}`;
        let player = players.get(key);
        if (!player) {
          player = { game_id: row.game_id, participant_id: row.participant_id, values: {} };
          players.set(key, player);
        }
        player.values[row.challenge_key] = row.value;
      }
      for (const player of players.values()) await write({ type: "challenges", data: player });
      for (const key of players.keys()) {
        if (key === lastCounted) continue;
        lastCounted = key;
        challengeCount++;
      }
      onProgress?.({
        phase: "challenges",
        current: challengeCount,
        total: totals.challenges,
        label: "Writing challenge counters",
        percent: percent(30, 75, challengeCount, totals.challenges),
      });
      lastChallenge = rows[rows.length - 1];
    }

    // Same for the pings, casts and ally healing a later fetch filled in
    const telemetryPage = db.prepare(`
      SELECT game_id, participant_id, ${TELEMETRY_COLUMNS.join(", ")}
      FROM match_participants
      WHERE (game_id, participant_id) > (?, ?)${timelineWhere}
        AND (${TELEMETRY_COLUMNS.map((c) => `${c} <> 0`).join(" OR ")})
      ORDER BY game_id, participant_id
      LIMIT ?
    `);
    let lastTelemetry = { game_id: 0, participant_id: -1 };
    let telemetryCount = 0;
    for (;;) {
      const rows = telemetryPage.all(
        lastTelemetry.game_id,
        lastTelemetry.participant_id,
        TIMELINE_PAGE_SIZE,
      ) as Array<{ game_id: number; participant_id: number }>;
      if (rows.length === 0) break;
      for (const row of rows) await write({ type: "telemetry", data: row });
      telemetryCount += rows.length;
      onProgress?.({
        phase: "telemetry",
        current: telemetryCount,
        total: totals.telemetry,
        label: "Writing telemetry",
        percent: percent(75, 80, telemetryCount, totals.telemetry),
      });
      lastTelemetry = rows[rows.length - 1];
    }

    const statusPage = db.prepare(`
      SELECT game_id, fetched_at, frame_count, event_count, fetch_error, raw_gz
      FROM match_timeline_status
      WHERE game_id > ?${timelineWhere}
      ORDER BY game_id
      LIMIT ?
    `);
    let lastStatusId = 0;
    let statusCount = 0;
    for (;;) {
      const rows = statusPage.all(lastStatusId, TIMELINE_PAGE_SIZE) as Array<{
        game_id: number;
        fetched_at: number;
        frame_count: number;
        event_count: number;
        fetch_error: string | null;
        raw_gz: Buffer | null;
      }>;
      if (rows.length === 0) break;
      for (const row of rows) {
        await write({
          type: "timelineStatus",
          data: {
            ...row,
            raw_gz: row.raw_gz?.length ? row.raw_gz.toString("base64") : null,
          },
        });
        statusCount++;
      }
      lastStatusId = rows[rows.length - 1].game_id;
      onProgress?.({
        phase: "timeline-status",
        current: statusCount,
        total: totalStatuses,
        label: "Writing timeline status",
        percent: percent(80, 81, statusCount, totalStatuses),
      });
    }

    const framePage = db.prepare(`
      SELECT *
      FROM match_timeline_frames
      WHERE (game_id, frame_index, participant_id) > (?, ?, ?)${timelineWhere}${withoutRaw("match_timeline_frames")}
      ORDER BY game_id, frame_index, participant_id
      LIMIT ?
    `);
    let lastFrame = { game_id: 0, frame_index: -1, participant_id: -1 };
    let frameCount = 0;
    for (;;) {
      const rows = framePage.all(
        lastFrame.game_id,
        lastFrame.frame_index,
        lastFrame.participant_id,
        TIMELINE_PAGE_SIZE,
      ) as Array<
        { game_id: number; frame_index: number; participant_id: number } & Record<string, unknown>
      >;
      if (rows.length === 0) break;
      for (const row of rows) await write({ type: "timelineFrame", data: row });
      frameCount += rows.length;
      onProgress?.({
        phase: "timeline-frames",
        current: frameCount,
        total: totalFrames,
        label: "Writing timeline frames",
        percent: percent(81, 89, frameCount, totalFrames),
      });
      const last = rows[rows.length - 1];
      lastFrame = {
        game_id: last.game_id,
        frame_index: last.frame_index,
        participant_id: last.participant_id,
      };
    }

    const eventPage = db.prepare(`
      SELECT *
      FROM match_timeline_events
      WHERE (game_id, event_index) > (?, ?)${timelineWhere}${withoutRaw("match_timeline_events")}
      ORDER BY game_id, event_index
      LIMIT ?
    `);
    let lastEvent = { game_id: 0, event_index: -1 };
    let eventCount = 0;
    for (;;) {
      const rows = eventPage.all(
        lastEvent.game_id,
        lastEvent.event_index,
        TIMELINE_PAGE_SIZE,
      ) as Array<{ game_id: number; event_index: number } & Record<string, unknown>>;
      if (rows.length === 0) break;
      for (const row of rows) await write({ type: "timelineEvent", data: row });
      eventCount += rows.length;
      onProgress?.({
        phase: "timeline-events",
        current: eventCount,
        total: totalEvents,
        label: "Writing timeline events",
        percent: percent(89, 99, eventCount, totalEvents),
      });
      const last = rows[rows.length - 1];
      lastEvent = { game_id: last.game_id, event_index: last.event_index };
    }
    // Recorded during the game from the live client; nothing can rebuild these later
    for (const row of db.prepare(`SELECT * FROM live_stat_peaks WHERE 1=1${timelineWhere}`).all()) {
      await write({ type: "liveStatPeak", data: row });
    }
    const liveGames = db
      .prepare(`SELECT game_id, puuid FROM live_game_data WHERE 1=1${timelineWhere}`)
      .all() as Array<{ game_id: number; puuid: string }>;
    const liveGame = db.prepare("SELECT * FROM live_game_data WHERE game_id = ? AND puuid = ?");
    // One payload at a time: each is a whole game's recording
    for (const key of liveGames) {
      const row = liveGame.get(key.game_id, key.puuid) as { payload: Buffer };
      await write({
        type: "liveGameData",
        data: { ...row, payload: row.payload.toString("base64") },
      });
    }
    const postGames = db
      .prepare(`SELECT game_id, puuid, kind FROM post_game_data WHERE 1=1${timelineWhere}`)
      .all() as Array<{ game_id: number; puuid: string; kind: string }>;
    const postGame = db.prepare(
      "SELECT * FROM post_game_data WHERE game_id = ? AND puuid = ? AND kind = ?",
    );
    for (const key of postGames) {
      const row = postGame.get(key.game_id, key.puuid, key.kind) as { payload: Buffer };
      await write({
        type: "postGameData",
        data: { ...row, payload: row.payload.toString("base64") },
      });
    }
    await flush();
    onProgress?.({
      phase: "done",
      current: count,
      total: totalGames,
      label: "Export complete",
      percent: 100,
    });
  } finally {
    gz.end();
    await written;
  }
  const stored = db.prepare(`SELECT COUNT(*) AS n FROM games WHERE 1${gamesWhere}`).get() as {
    n: number;
  };
  // Games without a readable payload cannot go into the file: say how many stayed behind
  const skipped = stored.n - count;
  return skipped > 0 ? { games: count, skipped } : { games: count };
}

type ImportResult = {
  imported: number;
  total: number;
  skipped: number;
};
type ImportDataResult = ImportResult & { repairedScores: number; skippedTimelines?: number };

function importLegacyData(data: any): ImportResult {
  if (data.version >= 4) {
    for (const summoner of data.summoners ?? []) {
      try {
        restoreSummonerFull(summoner);
      } catch (err: unknown) {
        console.warn("[db] v4 summoner restore failed:", {
          puuid: summoner?.puuid,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    const restoreSetting = db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)");
    for (const setting of data.settings ?? []) {
      if (LOCAL_SETTINGS.has(setting?.key)) continue;
      try {
        restoreSetting.run(setting.key, importedSetting(setting.key, setting.value));
      } catch (err: unknown) {
        console.warn("[db] v4 setting restore failed:", {
          key: setting?.key,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    const restoreIgnoredGame = db.prepare(
      "INSERT OR IGNORE INTO ignored_games (game_id) VALUES (?)",
    );
    for (const ignoredGame of data.ignoredGames ?? []) {
      try {
        restoreIgnoredGame.run(ignoredGame.game_id);
      } catch (err: unknown) {
        console.warn("[db] v4 ignored game restore failed:", {
          gameId: ignoredGame?.game_id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    const restoreSyncState = db.prepare(`
      INSERT OR REPLACE INTO riot_sync_state
        (puuid, platform, last_sync_at, last_match_id, complete)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const syncState of data.riotSyncState ?? []) {
      try {
        restoreSyncState.run(
          syncState.puuid,
          syncState.platform,
          syncState.last_sync_at,
          syncState.last_match_id,
          syncState.complete,
        );
      } catch (err: unknown) {
        console.warn("[db] v4 sync state restore failed:", {
          puuid: syncState?.puuid,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const restoreFavorite = db.prepare("UPDATE games SET favorite = ? WHERE game_id = ?");
    let imported = 0;
    let total = 0;
    for (const game of data.games ?? []) {
      total++;
      try {
        const puuid = game._ownerPuuid || data.summoners?.[0]?.puuid;
        if (!puuid || isDeletedGame(game.gameId)) continue;
        const source: GameSource = game._source ?? "lcu";
        if (insertGameFull(game, puuid, source, source === "search-import")) imported++;
        // Only ever sets it: an older file must not clear a favorite added since
        if (game._favorite) restoreFavorite.run(game._favorite, game.gameId);
      } catch (err: unknown) {
        console.warn("[db] v4 game restore failed:", {
          gameId: game?.gameId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return { imported, total, skipped: total - imported };
  }

  if (data.version >= 3) {
    for (const s of data.summoners ?? []) {
      upsertSummoner(s, "import");
    }
    let imported = 0;
    let total = 0;
    for (const game of data.games ?? []) {
      total++;
      const puuid = game._ownerPuuid || data.summoners?.[0]?.puuid;
      if (!puuid || isDeletedGame(game.gameId)) continue;
      if (insertGameFull(game, puuid, "lcu")) imported++;
    }
    return { imported, total, skipped: total - imported };
  }
  // v2 fallback: single summoner
  const puuid = data.summoner?.puuid;
  const games = data.games ?? [];
  if (!puuid) return { imported: 0, total: games.length, skipped: games.length };
  upsertSummoner(data.summoner, "import");
  let imported = 0;
  let total = 0;
  for (const game of games) {
    total++;
    if (!isDeletedGame(game.gameId) && insertGameFull(game, puuid, "lcu")) imported++;
  }
  return { imported, total, skipped: total - imported };
}

// Merge portable goals and preserve accounts hidden on this computer.
function importedSetting(key: string, value: unknown): unknown {
  if (key === PERSONAL_GOALS_KEY) return mergePersonalGoals(getSetting(key), value);
  if (key !== "hidden_accounts") return value;
  const list = (json: unknown): unknown[] => {
    try {
      const parsed: unknown = JSON.parse(String(json));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return []; // not a list: it hides nothing
    }
  };
  return JSON.stringify([...new Set([...list(getSetting(key)), ...list(value)])]);
}

// A file may hold games from another computer or person: none that an import adds goes to the
// online ranking. Triggers cover every import path and commit together with the game itself
// A game that ended after the import began is our own, stored while it runs: it still goes
const markImported = (startedAt: number) =>
  `INSERT OR IGNORE INTO ladder_uploads (game_id, done_at, result)
  SELECT NEW.game_id, unixepoch() * 1000, 'imported'
  WHERE NEW.game_creation + NEW.game_duration * 1000 < ${startedAt};`;
const IMPORT_TRIGGERS = {
  ladder_skip_added: "AFTER INSERT ON games",
  // A match found by search that the file turns into an own one
  ladder_skip_adopted:
    "AFTER UPDATE OF source ON games WHEN OLD.source <> 'lcu' AND NEW.source = 'lcu'",
};

// Writes whichever of the table's columns the record carries. Column names come from the
// database, never from the file, so older and newer backups both fit.
type Statement = { run: (...values: any[]) => unknown };

function rowRestorer(table: string): (data: Record<string, unknown>) => void {
  const columns = (db.pragma(`table_info(${table})`) as { name: string }[]).map((c) => c.name);
  // One prepared statement per set of columns: a backup holds millions of timeline rows
  const statements = new Map<string, Statement>();
  return (data) => {
    const present = columns.filter((column) => data[column] !== undefined);
    const key = present.join(", ");
    let statement: Statement | undefined = statements.get(key);
    if (!statement) {
      statement = db.prepare(
        `INSERT OR REPLACE INTO ${table} (${key}) VALUES (${present.map(() => "?").join(", ")})`,
      ) as Statement;
      statements.set(key, statement);
    }
    statement.run(...present.map((column) => data[column]));
  };
}

const MAX_IMPORT_LINE_BYTES = 50 * 1024 * 1024;

export async function importData(
  filePath: string,
  onProgress?: (progress: ImportProgress) => void,
): Promise<ImportDataResult> {
  const mark = markImported(Date.now());
  for (const [name, when] of Object.entries(IMPORT_TRIGGERS)) {
    db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${name} ${when} BEGIN ${mark} END`);
  }
  try {
    return await importFile(filePath, onProgress);
  } finally {
    for (const name of Object.keys(IMPORT_TRIGGERS)) db.exec(`DROP TRIGGER IF EXISTS ${name}`);
  }
}

async function importFile(
  filePath: string,
  onProgress?: (progress: ImportProgress) => void,
): Promise<ImportDataResult> {
  const handle = await fs.promises.open(filePath, "r");
  const magic = Buffer.alloc(2);
  try {
    await handle.read(magic, 0, 2, 0);
  } finally {
    await handle.close();
  }

  if (magic[0] !== 0x1f || magic[1] !== 0x8b) {
    const label = "Parsing legacy JSON";
    onProgress?.({ phase: "reading", current: 0, total: 0, label, percent: null });
    const raw = await fs.promises.readFile(filePath, "utf8");
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || !Array.isArray(data.games)) {
      throw new Error("That file isn't a Rift Records backup");
    }
    const result = importLegacyData(data);
    handOverOwnedGames();
    const { repaired: repairedScores } = await repairDerivedScores();
    console.log(`[db] post-import repaired ${repairedScores} derived scores`);
    const done = "Import complete";
    onProgress?.({ phase: "done", current: 0, total: 0, label: done, percent: 100 });
    const importResult = { ...result, repairedScores };
    console.log("[db] importData done:", importResult);
    return importResult;
  }

  const fileSize = Math.max(1, (await fs.promises.stat(filePath)).size);
  const file = fs.createReadStream(filePath);
  const input = zlib.createGunzip();
  // Unlike pipe, this hands a read error on to the loop below
  pipeline(file, input, () => {});
  const restoreSetting = db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)");
  const restoreIgnoredGame = db.prepare("INSERT OR IGNORE INTO ignored_games (game_id) VALUES (?)");
  const restoreDeletedGame = db.prepare("INSERT OR IGNORE INTO deleted_games (game_id) VALUES (?)");
  const restoreSyncState = db.prepare(`
      INSERT OR REPLACE INTO riot_sync_state
        (puuid, platform, last_sync_at, last_match_id, complete)
      VALUES (?, ?, ?, ?, ?)
    `);
  const restoreFrame = rowRestorer("match_timeline_frames");
  const restoreEvent = rowRestorer("match_timeline_events");
  const restoreLivePeak = rowRestorer("live_stat_peaks");
  const restoreLiveGame = rowRestorer("live_game_data");
  const restorePostGame = rowRestorer("post_game_data");
  const restoreTrackedRow = rowRestorer("tracked_game_stats");
  // A game the import skipped must not take the rest of the file down with a foreign key error
  const gameIsStored = db.prepare("SELECT 1 FROM games WHERE game_id = ?");
  const trackedRowStored = db.prepare(
    "SELECT 1 FROM tracked_game_stats WHERE game_id = ? AND puuid = ?",
  );
  let trackedAdded = false;
  const storedChallenges = db.prepare(
    "SELECT name_id, value FROM match_challenge_values WHERE game_id = ? AND participant_id = ?",
  );
  // Counter names are looked up once; writing through the view runs its trigger for every value
  const challengeNameIds = new Map(
    (
      db.prepare("SELECT id, name FROM match_challenge_names").all() as {
        id: number;
        name: string;
      }[]
    ).map((row) => [row.name, row.id]),
  );
  const addChallengeName = db.prepare(
    "INSERT OR IGNORE INTO match_challenge_names (name) VALUES (?)",
  );
  const findChallengeName = db
    .prepare("SELECT id FROM match_challenge_names WHERE name = ?")
    .pluck();
  const challengeNameId = (name: string) => {
    let id = challengeNameIds.get(name);
    if (id === undefined) {
      addChallengeName.run(name);
      id = findChallengeName.get(name) as number;
      challengeNameIds.set(name, id);
    }
    return id;
  };
  // Games whose stored data changed, so the only ones that need a new score
  const rescore = new Set<number>();
  // Fingerprint of account identities (not just their count): an import can rename an existing account
  const summonerFingerprint = () =>
    (
      db
        .prepare(
          "SELECT COALESCE(group_concat(puuid || '|' || COALESCE(game_name, '') || '#' || COALESCE(tag_line, '')), '') AS fp FROM (SELECT puuid, game_name, tag_line FROM summoner ORDER BY puuid)",
        )
        .get() as { fp: string }
    ).fp;
  const summonersBefore = summonerFingerprint();
  let fileVersion = 0;
  const timelines = createTimelineImporter({
    fileVersion: () => fileVersion,
    restoreFrame,
    restoreEvent,
    gameIsStored,
  });
  const restoreFavorite = db.prepare(
    "UPDATE games SET favorite = ? WHERE game_id = ? AND favorite IS NOT ?",
  );
  const ownerIdentity = db.prepare(
    "SELECT game_name AS gameName, tag_line AS tagLine FROM summoner WHERE puuid = ?",
  );
  const restoreChallenge = db.prepare(`
      INSERT OR REPLACE INTO match_challenge_values (game_id, participant_id, name_id, value)
      VALUES (?, ?, ?, ?)
    `);
  // The source database's final values; a zero there never wipes one already here
  const restoreTelemetry = db.prepare(`
      UPDATE match_participants
      SET ${TELEMETRY_COLUMNS.map((c) => `${c} = COALESCE(NULLIF(?, 0), ${c})`).join(", ")}
      WHERE game_id = ? AND participant_id = ?
    `);
  const storedTelemetry = db.prepare(
    `SELECT ${TELEMETRY_COLUMNS.join(", ")} FROM match_participants WHERE game_id = ? AND participant_id = ?`,
  );

  const restoreReceipt = db.prepare(`
    INSERT INTO ladder_upload_receipts (request_id, game_id, done_at, result)
    VALUES (?, ?, ?, ?) ON CONFLICT(request_id) DO NOTHING
  `);
  const games: Array<{ data: any; annotations?: MatchAnnotations; receipts?: unknown }> = [];
  let pendingAnnotations: { gameId: number; annotations: MatchAnnotations } | undefined;
  const telemetry: Array<Record<string, number>> = [];
  const challenges: Array<{
    game_id: number;
    participant_id: number;
    values: Record<string, number>;
  }> = [];
  let imported = 0;
  let total = 0;

  const flushGames = db.transaction(() => {
    for (const record of games.splice(0)) {
      total++;
      const { data: game, annotations, receipts } = record;
      try {
        const puuid = game?._ownerPuuid;
        // A game deleted on this computer stays deleted
        if (!puuid || isDeletedGame(game.gameId)) continue;
        const source: GameSource = game._source ?? "lcu";
        // A Riot API payload keeps the API's id for the owner after the database moved the
        // account to the client's one, so the owner is also found by Riot ID
        const identity = ownerIdentity.get(puuid) as
          | { gameName: string | null; tagLine: string | null }
          | undefined;
        const newAnnotations =
          annotations && !gameIsStored.get(game.gameId) ? annotations : undefined;
        const storeGame = () => {
          const inserted = insertGameFull(
            game,
            puuid,
            source,
            source === "search-import",
            identity,
            {
              batch: true,
            },
          );
          if (inserted && newAnnotations) saveMatchAnnotations(game.gameId, newAnnotations);
          return inserted;
        };
        // A failed annotation write must leave the match eligible for a retry.
        if (newAnnotations ? db.transaction(storeGame)() : storeGame()) {
          imported++;
          rescore.add(game.gameId);
        }
        // Only ever sets it: an older file must not clear a favorite added since
        const favorite = game._favorite;
        if (favorite) restoreFavorite.run(favorite, game.gameId, favorite);
        if (Array.isArray(receipts) && gameIsStored.get(game.gameId)) {
          for (const receipt of receipts) {
            if (
              typeof receipt?.request_id === "string" &&
              /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                receipt.request_id,
              ) &&
              Number.isSafeInteger(receipt.done_at) &&
              receipt.done_at > 0 &&
              (receipt.result === "created" || receipt.result === "duplicate")
            ) {
              restoreReceipt.run(receipt.request_id, game.gameId, receipt.done_at, receipt.result);
            }
          }
        }
      } catch (err: unknown) {
        console.warn("[db] game restore failed:", {
          gameId: game?.gameId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  });
  const flushPlayerExtras = () => {
    const tx = db.transaction(() => {
      for (const player of challenges.splice(0)) {
        if (!gameIsStored.get(player.game_id)) continue;
        const stored = new Map(
          (
            storedChallenges.all(player.game_id, player.participant_id) as {
              name_id: number;
              value: number;
            }[]
          ).map((row) => [row.name_id, row.value]),
        );
        for (const [key, value] of Object.entries(player.values)) {
          // Writing a value that is already there costs far more than reading it
          const nameId = challengeNameId(key);
          if (stored.get(nameId) === value) continue;
          rescore.add(player.game_id);
          restoreChallenge.run(player.game_id, player.participant_id, nameId, value);
        }
      }
      for (const row of telemetry.splice(0)) {
        // Only a non-zero value that differs from the stored one changes anything (see the UPDATE)
        const stored = storedTelemetry.get(row.game_id, row.participant_id) as
          | Record<string, number | null>
          | undefined;
        if (!stored || !TELEMETRY_COLUMNS.some((c) => (row[c] ?? 0) !== 0 && row[c] !== stored[c]))
          continue;
        rescore.add(row.game_id);
        restoreTelemetry.run(
          ...TELEMETRY_COLUMNS.map((c) => row[c] ?? 0),
          row.game_id,
          row.participant_id,
        );
      }
    });
    tx();
  };

  const flushAll = () => {
    flushGames();
    timelines.flush();
    flushPlayerExtras();
  };
  let lastType: string | undefined;
  // Asked for every line, so kept in memory
  const deletedGames = getDeletedGameIds();

  let pending = Buffer.alloc(0);
  let headerSeen = false;
  let lineNumber = 0;
  let lastProgressPhase: ImportProgress["phase"] | null = null;
  let lastPercent = -1;
  let totalWeight = 0;
  let doneWeight = 0;
  const reportProgress = (phase: ImportProgress["phase"], label: string, force = false): void => {
    // 99 at most: the rescoring after the last line still has to run
    // Files from before the header had totals fall back to how much of the file was read
    const share = totalWeight > 0 ? doneWeight / totalWeight : file.bytesRead / fileSize;
    const percent = Math.min(99, Math.floor(share * 100));
    const unchanged = phase === lastProgressPhase && percent === lastPercent;
    if (!force && unchanged && lineNumber % 1000 !== 0) return;
    lastProgressPhase = phase;
    lastPercent = percent;
    onProgress?.({ phase, current: lineNumber, total: 0, label, percent });
  };
  const processLine = (line: string) => {
    if (!line.trim()) return;
    lineNumber++;
    let record: {
      type?: string;
      version?: number;
      data?: any;
      totals?: Record<string, number>;
      receipts?: unknown;
    };
    try {
      record = JSON.parse(line);
    } catch (err) {
      throw new Error(
        `Invalid JSON on backup line ${lineNumber}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    if (!headerSeen) {
      if (record.type !== "header" || typeof record.version !== "number" || record.version < 6) {
        throw new Error("That file isn't a supported Rift Records backup (v6 or newer)");
      }
      headerSeen = true;
      fileVersion = record.version;
      totalWeight = Object.entries(IMPORT_WEIGHTS).reduce(
        (sum, [type, weight]) => sum + (record.totals?.[type] ?? 0) * weight,
        0,
      );
      reportProgress("reading", "Reading backup", true);
      return;
    }
    // Timelines and live recordings are stored without a games row, so what the file holds about
    // a deleted game is turned away here; the game itself in flushGames
    if (record.type !== "ignoredGame" && deletedGames.has(record.data?.game_id)) {
      doneWeight += IMPORT_WEIGHTS[record.type ?? ""] ?? 0;
      return;
    }
    let progressPhase: ImportProgress["phase"] = "reading";
    let progressLabel = "Reading backup";
    // Each kind refers to the ones before it: a timeline status still buffered when its frames
    // arrive would later clear them as stale, and storing a game clears its challenges
    const batchType = record.type === "matchAnnotations" ? "game" : record.type;
    if (batchType !== lastType) {
      flushAll();
      pendingAnnotations = undefined;
    }
    lastType = batchType;
    switch (record.type) {
      case "summoner":
        restoreSummonerFull(record.data);
        break;
      case "setting":
        if (!LOCAL_SETTINGS.has(record.data.key)) {
          restoreSetting.run(record.data.key, importedSetting(record.data.key, record.data.value));
        }
        break;
      case "ignoredGame":
        restoreIgnoredGame.run(record.data.game_id);
        break;
      case "deletedGame":
        restoreDeletedGame.run(record.data.game_id);
        deletedGames.add(record.data.game_id);
        break;
      case "riotSyncState":
        restoreSyncState.run(
          record.data.puuid,
          record.data.platform,
          record.data.last_sync_at,
          record.data.last_match_id,
          record.data.complete,
        );
        break;
      case "matchAnnotations": {
        const annotations = parseMatchAnnotations(record.data);
        pendingAnnotations =
          annotations && Number.isSafeInteger(record.data.game_id)
            ? { gameId: record.data.game_id, annotations }
            : undefined;
        break;
      }
      case "game":
        games.push({
          data: record.data,
          receipts: record.receipts,
          annotations:
            pendingAnnotations && pendingAnnotations.gameId === record.data?.gameId
              ? pendingAnnotations.annotations
              : undefined,
        });
        pendingAnnotations = undefined;
        if (games.length >= 200) flushGames();
        progressPhase = "games";
        progressLabel = "Reading games";
        break;
      case "timelineStatus":
        timelines.addStatus(record.data);
        progressPhase = "timeline-status";
        progressLabel = "Reading timeline status";
        break;
      case "timelineFrame":
        timelines.addFrame(record.data);
        progressPhase = "timeline-frames";
        progressLabel = "Reading timeline frames";
        break;
      case "timelineEvent":
        timelines.addEvent(record.data);
        progressPhase = "timeline-events";
        progressLabel = "Reading timeline events";
        break;
      case "trackedAccount":
        if (gameIsStored.get(record.data.game_id)) {
          // A new row can hand a game to its owner; the same row again changes nothing
          if (!trackedRowStored.get(record.data.game_id, record.data.puuid)) trackedAdded = true;
          restoreTrackedRow(record.data);
        }
        break;
      case "challenges":
        challenges.push(record.data);
        if (challenges.length >= 200) flushPlayerExtras();
        break;
      case "telemetry":
        telemetry.push(record.data);
        if (telemetry.length >= TIMELINE_PAGE_SIZE) flushPlayerExtras();
        break;
      case "liveStatPeak":
        restoreLivePeak(record.data);
        break;
      case "liveGameData":
        restoreLiveGame({ ...record.data, payload: Buffer.from(record.data.payload, "base64") });
        break;
      case "postGameData":
        restorePostGame({ ...record.data, payload: Buffer.from(record.data.payload, "base64") });
        if (
          record.data.kind === "sgp_summary" &&
          applySummaryPositions(Number(record.data.game_id))
        ) {
          rescore.add(record.data.game_id);
        }
        break;
      default:
        throw new Error(`Unknown record type on backup line ${lineNumber}`);
    }
    doneWeight += IMPORT_WEIGHTS[record.type ?? ""] ?? 0;
    reportProgress(progressPhase, progressLabel);
  };

  // The repairs after the last line also run when the file breaks off halfway: the games
  // already written need them as much as a whole import does
  let changed = false;
  try {
    for await (const chunk of input) {
      pending = Buffer.concat([pending, chunk as Buffer]);
      if (pending.length > MAX_IMPORT_LINE_BYTES && pending.indexOf(0x0a) === -1) {
        throw new Error("Backup line exceeds the 50 MB limit");
      }
      let newline = pending.indexOf(0x0a);
      while (newline !== -1) {
        const line = pending.subarray(0, newline);
        if (line.length > MAX_IMPORT_LINE_BYTES)
          throw new Error("Backup line exceeds the 50 MB limit");
        processLine(line.toString("utf8").replace(/\r$/, ""));
        pending = pending.subarray(newline + 1);
        newline = pending.indexOf(0x0a);
      }
    }
    if (pending.length > MAX_IMPORT_LINE_BYTES)
      throw new Error("Backup line exceeds the 50 MB limit");
    if (pending.length > 0) processLine(pending.toString("utf8"));
    if (!headerSeen) throw new Error("That file isn't a Rift Records backup");
    flushAll();
    if (timelines.hasStaged) {
      reportProgress("finishing", "Replacing complete timelines", true);
      await timelines.replaceStaged();
    }
  } finally {
    timelines.close();
    if (headerSeen) {
      reportProgress("finishing", "Recalculating scores", true);
      // The file's settings say both passes already ran, but that was on the source database: the
      // rows here were just rebuilt from payloads, before telemetry and ids were put back
      // An import that added nothing leaves owners as they were
      changed =
        imported > 0 ||
        rescore.size > 0 ||
        trackedAdded ||
        summonerFingerprint() !== summonersBefore;
      if (imported > 0) setSetting("last_game_added_at", String(Date.now()));
      if (changed) setSetting("puuid_reconciled_v1", "0");
      const reassigned = changed ? reconcileOwnerPuuids() + handOverOwnedGames() : 0;
      const rescoreProgress = (done: number, total: number) =>
        reportProgress("finishing", `Recalculating ratings: ${done} / ${total}`, true);
      // Games already here keep their scores unless the formula moved on, an owner changed or a
      // counter differs; only the games the file added or changed are scored again
      if (reassigned > 0 || getSetting("score_formula_version") !== scoreFormulaKey()) {
        await recalculateAllScores(rescoreProgress);
      } else {
        const ids = [...rescore];
        for (let from = 0; from < ids.length; from += 64) {
          backfillScores(ids.slice(from, from + 64));
          rescoreProgress(Math.min(ids.length, from + 64), ids.length);
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
      }
    }
  }
  invalidateDashboardCache();
  // The same repair also runs at startup, so an import that changed nothing can skip the scan
  const { repaired: repairedScores } = changed ? await repairDerivedScores() : { repaired: 0 };
  console.log(`[db] post-import repaired ${repairedScores} derived scores`);
  const done = "Import complete";
  onProgress?.({ phase: "done", current: lineNumber, total: 0, label: done, percent: 100 });
  const result = {
    imported,
    total,
    skipped: total - imported,
    skippedTimelines: timelines.skipped,
    repairedScores,
  };
  console.log("[db] importData done:", result);
  return result;
}

// ---- Repair ----

// `rebuilt`: the caller has already done step 0, in batches
export function repairPuuids(rebuilt = false): {
  repairedGames: number;
  discoveredAccounts: number;
  rebuiltGames: number;
} {
  // Step 0: Re-derive the participant rows from the stored payloads. Everything
  // below reads those rows, so if they were the thing that went wrong — a game
  // that missed normalization, rows lost to a half-finished write — no later
  // step could see it, let alone fix it. The payloads are kept precisely so
  // this is recoverable, and Repair is where that recovery belongs.
  if (!rebuilt) {
    const { unusable } = rebuildParticipantsFromPayloads();
    // Otherwise the owner's other id would pass for a new account in step 3
    alignOwnerPuuids();
    if (unusable > 0) console.warn(`Repair: ${unusable} stored payloads could not be read`);
  }

  // Step 1: Collect participant puuids per game. Bots and unresolved players
  // were already filtered to NULL on the way into match_participants.
  // Search Account imports are identified by the authoritative games.source
  // marker; the summoner table is not used to infer game ownership here.
  const foreignImportedPuuids = new Set(
    (
      db
        .prepare(`
          SELECT DISTINCT t.puuid
          FROM tracked_game_stats t
          JOIN games g ON g.game_id = t.game_id
          WHERE g.source = 'search-import'
            AND t.puuid NOT IN (SELECT puuid FROM summoner)
        `)
        .all() as { puuid: string }[]
    ).map((row) => row.puuid),
  );

  const knownAccounts = getAllPuuids();
  if (knownAccounts.length === 0) {
    // Repair only makes sense with a locally-owned account to anchor the
    // greedy pass; otherwise it would nominate a stranger.
    return { repairedGames: 0, discoveredAccounts: 0, rebuiltGames: 0 };
  }

  // Search Account imports are not part of the local library, so Repair has no
  // business assigning them an owner. The foreignImportedPuuids filter below
  // catches their puuids only when those puuids lack a summoner row; a game
  // whose games.puuid was previously written by an older Repair would slip
  // past it without this condition.
  const rows = (
    db
      .prepare(`
        SELECT mp.game_id, mp.puuid, mp.game_name, mp.tag_line, g.game_creation
        FROM match_participants mp
        JOIN games g ON g.game_id = mp.game_id
        WHERE mp.puuid IS NOT NULL
          AND g.source != 'search-import'
      `)
      .all() as {
      game_id: number;
      puuid: string;
      game_name: string | null;
      tag_line: string | null;
      game_creation: number;
    }[]
  ).filter((row) => !foreignImportedPuuids.has(row.puuid));

  const puuidToGames = new Map<string, Set<number>>();
  const gameToPuuids = new Map<number, Set<string>>();

  for (const row of rows) {
    let games = puuidToGames.get(row.puuid);
    if (!games) {
      games = new Set();
      puuidToGames.set(row.puuid, games);
    }
    games.add(row.game_id);

    let inGame = gameToPuuids.get(row.game_id);
    if (!inGame) {
      inGame = new Set();
      gameToPuuids.set(row.game_id, inGame);
    }
    inGame.add(row.puuid);
  }

  // Step 2: Sort puuids by frequency (most games first)
  const sortedPuuids = Array.from(puuidToGames.entries()).sort((a, b) => b[1].size - a[1].size);

  // Step 3: Greedily identify user accounts — a puuid is a user account if it
  // never co-occurs in the same game as an already-identified user account.
  // This filters out friends (who always appear alongside a user account)
  // while correctly identifying alt accounts (which never share a game).
  // Seed with owned accounts so the first candidate must co-occur before admission.
  const userPuuids = new Set<string>(knownAccounts);

  for (const [puuid, gameIds] of sortedPuuids) {
    let coOccurs = false;
    for (const gameId of gameIds) {
      const puuidsInGame = gameToPuuids.get(gameId)!;
      for (const userPuuid of userPuuids) {
        if (puuidsInGame.has(userPuuid)) {
          coOccurs = true;
          break;
        }
      }
      if (coOccurs) break;
    }

    if (!coOccurs) {
      userPuuids.add(puuid);
    }
  }

  // Step 4: For each game, find which user account is present and update puuid
  const updateStmt = db.prepare("UPDATE games SET puuid = ? WHERE game_id = ?");
  let repairedGames = 0;

  const repairTx = db.transaction(() => {
    for (const [gameId, puuidsInGame] of gameToPuuids) {
      for (const puuid of puuidsInGame) {
        if (userPuuids.has(puuid)) {
          // Two independent repairs, deliberately not gated on each other. A game
          // can have the right games.puuid and still be missing its tracked row —
          // that is the exact shape left behind by an older Repair that reassigned
          // ownership without touching tracked_game_stats. The guard only affects
          // the counter: a pass that changes nothing must report zero.
          const before = db.prepare("SELECT puuid FROM games WHERE game_id = ?").get(gameId) as
            | { puuid: string }
            | undefined;
          const puuidChanged = before?.puuid !== puuid;
          if (puuidChanged) {
            updateStmt.run(puuid, gameId);
          }
          const tracked = insertTrackedStatsOnly(gameId, puuid);
          if (puuidChanged || tracked === "inserted") {
            repairedGames++;
          }
          break;
        }
      }
    }
  });
  repairTx();

  // Step 5: Upsert discovered summoners using each account's most recent name
  const upsertStmt = db.prepare(`
    INSERT OR IGNORE INTO summoner (puuid, game_name, tag_line, summoner_id, account_id, updated_at)
    VALUES (?, ?, ?, NULL, NULL, ?)
  `);

  const latestNames = new Map<string, { name: string; tagLine: string | null; at: number }>();
  for (const row of rows) {
    if (!userPuuids.has(row.puuid) || !row.game_name) continue;
    const current = latestNames.get(row.puuid);
    if (!current || row.game_creation > current.at) {
      latestNames.set(row.puuid, {
        name: row.game_name,
        tagLine: row.tag_line,
        at: row.game_creation,
      });
    }
  }

  const summonerTx = db.transaction(() => {
    for (const puuid of userPuuids) {
      const latest = latestNames.get(puuid);
      upsertStmt.run(puuid, latest?.name ?? null, latest?.tagLine ?? null, Date.now());
    }
  });
  summonerTx();

  // Step 6: Rebuild stats, augments, remake flags, and scores now that game
  // ownership is settled.
  const rebuiltGames = rebuildDerivedStats();

  return { repairedGames, discoveredAccounts: userPuuids.size, rebuiltGames };
}

// Riot has shipped more than one puuid format over the years, and a single
// account's rows can end up split between them: summoner and games hold the
// current UUID form, while some older match_participants rows still carry the
// long base64url form. Those rows cannot be matched to their owner by puuid,
// which makes insertTrackedStatsOnly return no-owner-row and leaves games
// without a tracked_game_stats entry. The fix is to align match_participants
// with summoner by name, not by puuid — the name is what stayed the same.
//
// Idempotent: after the first pass no rows match the WHERE clause, so a
// second call does nothing. Safe to run on every startup, but a settings
// flag guards it anyway so a regression is visible in the log.
export function reconcileOwnerPuuids(): number {
  if (getSetting("puuid_reconciled_v1") === "1") return 0;

  const summoners = db
    .prepare("SELECT puuid, game_name, tag_line FROM summoner WHERE game_name IS NOT NULL")
    .all() as { puuid: string; game_name: string; tag_line: string | null }[];
  // Two saved accounts with one Riot ID (two servers): a name says nothing about whose row it is
  const riotId = (s: (typeof summoners)[number]) => JSON.stringify([s.game_name, s.tag_line]);
  const shared = new Set(summoners.map(riotId).filter((id, i, all) => all.indexOf(id) !== i));

  let updated = 0;
  const tx = db.transaction(() => {
    for (const s of summoners) {
      if (shared.has(riotId(s))) continue;
      const result = db
        .prepare(`
          UPDATE match_participants
             SET puuid = ?
           WHERE game_name = ?
             AND (tag_line IS ? OR tag_line = ?)
             AND puuid IS NOT NULL
             AND puuid != ?
        `)
        .run(s.puuid, s.game_name, s.tag_line, s.tag_line, s.puuid);
      updated += result.changes;
    }
  });
  tx();
  // Those are told apart by who owns the game
  updated += alignOwnerPuuids();

  setSetting("puuid_reconciled_v1", "1");
  if (updated > 0) {
    console.log(
      `[reconcile-puuids] rewrote ${updated} match_participants row(s) to their summoner puuid`,
    );
  }
  return updated;
}

// Riot API syncs used to store games under the API's id for an account the client knows by another
// one. Such games have an owner with no summoner row, so nothing shows them. Runs at every start:
// it is one indexed query when there is nothing to do.
export function adoptOrphanedRiotRows(): number {
  const orphans = db
    .prepare(
      `SELECT DISTINCT puuid FROM games
       WHERE source = 'riot-sync' AND puuid != '' AND puuid NOT IN (SELECT puuid FROM summoner)`,
    )
    .all() as { puuid: string }[];
  let adopted = 0;
  db.transaction(() => {
    for (const { puuid } of orphans) {
      // Only an unambiguous Riot ID match: the same name on two servers is two accounts
      const matches = db
        .prepare(
          `SELECT DISTINCT s.puuid
             FROM match_participants p
             JOIN summoner s
               ON LOWER(TRIM(s.game_name)) = LOWER(TRIM(p.game_name))
              AND LOWER(TRIM(s.tag_line)) = LOWER(TRIM(p.tag_line))
            WHERE p.puuid = ?`,
        )
        .all(puuid) as { puuid: string }[];
      if (matches.length !== 1) continue;
      const owner = matches[0].puuid;
      db.prepare("UPDATE OR IGNORE tracked_game_stats SET puuid = ? WHERE puuid = ?").run(
        owner,
        puuid,
      );
      db.prepare("DELETE FROM tracked_game_stats WHERE puuid = ?").run(puuid);
      db.prepare("UPDATE match_participants SET puuid = ? WHERE puuid = ?").run(owner, puuid);
      db.prepare("UPDATE match_timeline_frames SET puuid = ? WHERE puuid = ?").run(owner, puuid);
      adopted += db.prepare("UPDATE games SET puuid = ? WHERE puuid = ?").run(owner, puuid).changes;
    }
  })();
  if (adopted > 0) console.log(`[db] adopted ${adopted} game(s) stored under a Riot API id`);
  return adopted;
}
