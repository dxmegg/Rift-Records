import fs from "fs";
import os from "os";
import path from "path";
import Database from "better-sqlite3";
import { db } from "../db";
import { unpackRaw } from "./payloads";
import { createTimelineWriter } from "./timeline";
import { parseTimeline } from "../timeline";

// Timelines of an imported backup: records arrive grouped by kind, so a game's frames and events
// are held back, compared with what is stored, and only then written or replaced.
export const TIMELINE_PAGE_SIZE = 5000;
const STATUS_PAGE_SIZE = 200;

type RowWriter = (data: Record<string, unknown>) => void;

export function createTimelineImporter(deps: {
  fileVersion: () => number;
  restoreFrame: RowWriter;
  restoreEvent: RowWriter;
}) {
  const { fileVersion, restoreFrame, restoreEvent } = deps;
  // A game the import skipped must not take the rest of the file down with a foreign key error
  const gameIsStored = db.prepare("SELECT 1 FROM games WHERE game_id = ?");
  const statuses: Array<{ data: any }> = [];
  const frames: Array<{ data: any }> = [];
  const events: Array<{ data: any }> = [];
  const writeTimeline = createTimelineWriter();
  const restoreStatus = db.prepare(`
        INSERT OR REPLACE INTO match_timeline_status
          (game_id, fetched_at, frame_count, event_count, fetch_error, raw_gz)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
  const deleteTimelineFrames = db.prepare("DELETE FROM match_timeline_frames WHERE game_id = ?");
  const deleteTimelineEvents = db.prepare("DELETE FROM match_timeline_events WHERE game_id = ?");

  type TimelinePart = "status" | "frame" | "event";
  const timelineRoutes = new Map<number, "keep" | "replace" | "append">();
  const timelineExists = db
    .prepare(`
      SELECT EXISTS(SELECT 1 FROM match_timeline_status WHERE game_id = @id)
          OR EXISTS(SELECT 1 FROM match_timeline_frames WHERE game_id = @id)
          OR EXISTS(SELECT 1 FROM match_timeline_events WHERE game_id = @id)
    `)
    .pluck();
  const timelineRoute = (gameId: number) => {
    const route =
      timelineRoutes.get(gameId) ?? (timelineExists.get({ id: gameId }) ? "replace" : "append");
    timelineRoutes.set(gameId, route);
    return route;
  };
  const hasSavedTimelineData = db
    .prepare(`
        SELECT EXISTS(SELECT 1 FROM match_timeline_status WHERE game_id = @id AND raw_gz IS NOT NULL)
            OR EXISTS(SELECT 1 FROM match_timeline_frames WHERE game_id = @id)
            OR EXISTS(SELECT 1 FROM match_timeline_events WHERE game_id = @id)
      `)
    .pluck();
  // A complete, equally recent or newer timeline needs no work.
  const storedTimeline = db.prepare(`
      SELECT 1 FROM match_timeline_status s
      WHERE s.game_id = ? AND s.fetch_error IS NULL AND (? OR s.fetched_at >= ?)
        AND s.frame_count = (SELECT COUNT(*) FROM match_timeline_frames f WHERE f.game_id = s.game_id)
        AND s.event_count = (SELECT COUNT(*) FROM match_timeline_events e WHERE e.game_id = s.game_id)
    `);
  // Exports group records by kind. Replacements can span the whole stream, so stage them on disk.
  let stagingDir: string | undefined;
  let staged: Database.Database | undefined;
  let stageInsert: Database.Statement | undefined;
  let skippedTimelines = 0;
  const stageTimeline = (
    kind: TimelinePart,
    row: Record<string, unknown>,
    index: unknown = 0,
    participant: unknown = 0,
  ) => {
    if (!stageInsert) {
      stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), "rift-timeline-import-"));
      staged = new Database(path.join(stagingDir, "timelines.db"));
      staged.exec(`
          CREATE TABLE timeline_parts (
            game_id INTEGER NOT NULL, kind TEXT NOT NULL, row_index INTEGER NOT NULL,
            participant_id INTEGER NOT NULL, body TEXT NOT NULL,
            PRIMARY KEY (game_id, kind, row_index, participant_id)
          ) WITHOUT ROWID;
          BEGIN;
        `);
      stageInsert = staged.prepare("INSERT INTO timeline_parts VALUES (?, ?, ?, ?, ?)");
    }
    stageInsert.run(row.game_id, kind, index, participant, JSON.stringify(row));
  };
  // A v9 file keeps no frames or events for a game with a raw timeline; they are parsed from it
  const rebuildTimeline = (status: Record<string, any>) => {
    timelineRoutes.set(status.game_id, "keep");
    const rawGz = Buffer.from(status.raw_gz, "base64");
    const raw = unpackRaw(rawGz);
    if (!raw || !gameIsStored.get(status.game_id)) {
      skippedTimelines++;
      return;
    }
    const parsed = parseTimeline(raw);
    if (
      parsed.frames.length === 0 &&
      parsed.events.length === 0 &&
      hasSavedTimelineData.get({ id: status.game_id })
    ) {
      skippedTimelines++;
      return;
    }
    writeTimeline(status.game_id, parsed, rawGz, status.fetched_at);
  };
  const writeTimelineStatus = (status: Record<string, unknown>) => {
    const raw = typeof status.raw_gz === "string" ? Buffer.from(status.raw_gz, "base64") : null;
    restoreStatus.run(
      status.game_id,
      status.fetched_at,
      status.frame_count,
      status.event_count,
      status.fetch_error,
      raw,
    );
  };

  const flushStatuses = () => {
    const tx = db.transaction(() => {
      for (const record of statuses.splice(0)) {
        const status = record.data;
        const failed = status.fetch_error != null ? 1 : 0;
        if (storedTimeline.get(status.game_id, failed, status.fetched_at)) {
          timelineRoutes.set(status.game_id, "keep");
          continue;
        }
        if (fileVersion() >= 9 && typeof status.raw_gz === "string") {
          rebuildTimeline(status);
          continue;
        }
        const route = timelineRoute(status.game_id);
        if (route === "replace") stageTimeline("status", status);
        if (route === "append") writeTimelineStatus(status);
      }
    });
    tx();
  };
  const flushFrames = () => {
    const tx = db.transaction(() => {
      for (const record of frames.splice(0)) {
        const frame = record.data;
        const route = timelineRoute(frame.game_id);
        if (route === "replace")
          stageTimeline("frame", frame, frame.frame_index, frame.participant_id);
        if (route === "append") restoreFrame(frame);
      }
    });
    tx();
  };
  const flushEvents = () => {
    const tx = db.transaction(() => {
      for (const record of events.splice(0)) {
        const event = record.data;
        const route = timelineRoute(event.game_id);
        if (route === "replace") stageTimeline("event", event, event.event_index);
        if (route === "append") restoreEvent(event);
      }
    });
    tx();
  };
  const replaceStagedTimelines = async () => {
    if (!staged) return;
    staged.exec("COMMIT");
    const statusFor = staged
      .prepare(`
        SELECT body FROM timeline_parts WHERE game_id = ? AND kind = 'status'
      `)
      .pluck();
    const countsFor = staged.prepare(`
        SELECT COUNT(CASE WHEN kind = 'frame' THEN 1 END) AS frames,
               COUNT(CASE WHEN kind = 'event' THEN 1 END) AS events
        FROM timeline_parts WHERE game_id = ?
      `);
    const rowsFor = staged.prepare(`
        SELECT kind, body FROM timeline_parts WHERE game_id = ? AND kind <> 'status'
      `);
    const replace = db.transaction((gameId: number, status: Record<string, unknown>) => {
      deleteTimelineFrames.run(gameId);
      deleteTimelineEvents.run(gameId);
      db.prepare("DELETE FROM timeline_deaths WHERE game_id = ?").run(gameId);
      writeTimelineStatus(status);
      const rows = rowsFor.iterate(gameId) as Iterable<{ kind: TimelinePart; body: string }>;
      for (const { kind, body } of rows) {
        const row = JSON.parse(body);
        if (kind === "frame") restoreFrame(row);
        else restoreEvent(row);
      }
    });
    for (const [gameId, route] of timelineRoutes) {
      if (route !== "replace") continue;
      const body = statusFor.get(gameId);
      const status = typeof body === "string" ? JSON.parse(body) : undefined;
      const counts = countsFor.get(gameId) as { frames: number; events: number };
      // A failed download in the file replaces nothing and is not an incomplete timeline
      if (status && status.fetch_error != null) continue;
      if (
        !status ||
        status.frame_count !== counts.frames ||
        status.event_count !== counts.events ||
        (counts.frames === 0 && counts.events === 0 && hasSavedTimelineData.get({ id: gameId }))
      ) {
        skippedTimelines++;
        continue;
      }
      if (!storedTimeline.get(gameId, 0, status.fetched_at)) replace(gameId, status);
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  };
  return {
    addStatus(data: any) {
      statuses.push({ data });
      if (statuses.length >= STATUS_PAGE_SIZE) flushStatuses();
    },
    addFrame(data: any) {
      frames.push({ data });
      if (frames.length >= TIMELINE_PAGE_SIZE) flushFrames();
    },
    addEvent(data: any) {
      events.push({ data });
      if (events.length >= TIMELINE_PAGE_SIZE) flushEvents();
    },
    flush() {
      flushStatuses();
      flushFrames();
      flushEvents();
    },
    get hasStaged() {
      return stagingDir !== undefined;
    },
    replaceStaged: replaceStagedTimelines,
    get skipped() {
      return skippedTimelines;
    },
    close() {
      staged?.close();
      if (stagingDir) fs.rmSync(stagingDir, { recursive: true, force: true });
    },
  };
}
