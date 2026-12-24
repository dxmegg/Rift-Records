import Database from "better-sqlite3";
import { parentPort, workerData } from "worker_threads";
import {
  type DeepFinding,
  ownerWinMismatch,
  participantsMismatch,
  teamsMismatch,
  timelineMismatch,
} from "../shared/deep-scan";
import { participantRowsFromRaw, teamRowsFromRaw, unpackRaw } from "./db/payload-parse";
import { parseTimeline } from "./timeline";

// The deep scan's worker: reads every stored game of the scan and compares it with the rows built
// from it, then checks the database file. Its own read-only connection, so it can never write and
// the window stays responsive. Runs in a worker thread; started by scan-job.ts.

export type DeepWorkerInput =
  | { task: "games"; dbPath: string; gameIds: number[] }
  | { task: "file"; dbPath: string; full: boolean }
  // quick_check alone, for the backup module
  | { task: "quick-check"; dbPath: string }
  // Rows per table and every game id, for a backup's check and its comparison
  | { task: "counts"; dbPath: string }
  // The Maintenance panel's measure: rows and bytes of every table and index
  | { task: "size"; dbPath: string }
  // The static data panel: each champion, item, spell, rune, augment and queue id stored games use
  | { task: "used-ids"; dbPath: string };

export type DeepWorkerMessage =
  | { type: "progress"; done: number; total: number }
  | { type: "findings"; findings: DeepFinding[]; read: number }
  | { type: "file"; problems: string[] }
  | {
      type: "counts";
      schema: number;
      tables: Record<string, number>;
      gameIds: number[];
      // null when the file has no accounts table
      accounts: number | null;
    }
  | {
      type: "size";
      // bytes null when dbstat cannot be read
      objects: Array<{ name: string; table: string; rows: number | null; bytes: number | null }>;
      rawBytes: number;
      freeBytes: number;
    }
  | { type: "used-ids"; used: Record<string, Array<{ id: number; games: number }>> }
  | { type: "done"; peakHeapBytes: number; stopped: boolean };

const BATCH = 200;

const input = workerData as DeepWorkerInput;
const port = parentPort;
let stopping = false;
port?.on("message", (message) => {
  if (message === "stop") stopping = true;
});

const send = (message: DeepWorkerMessage) => port?.postMessage(message);
let peakHeap = 0;
const notePeak = () => {
  peakHeap = Math.max(peakHeap, process.memoryUsage().heapUsed);
};

function group<T extends { game_id: number }>(rows: T[]): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const row of rows) {
    const list = map.get(row.game_id);
    if (list) list.push(row);
    else map.set(row.game_id, [row]);
  }
  return map;
}

function compareBatch(
  conn: Database.Database,
  ids: number[],
): { findings: DeepFinding[]; read: number } {
  const list = JSON.stringify(ids);
  const inList = "game_id IN (SELECT value FROM json_each(?))";
  const games = conn
    .prepare(`SELECT game_id, puuid, raw_gz FROM games WHERE ${inList} AND raw_gz IS NOT NULL`)
    .all(list) as { game_id: number; puuid: string | null; raw_gz: Buffer }[];
  const players = group(
    conn
      .prepare(`SELECT game_id, participant_id, puuid FROM match_participants WHERE ${inList}`)
      .all(list) as { game_id: number; participant_id: number; puuid: string | null }[],
  );
  const teams = group(
    conn.prepare(`SELECT game_id, team_id, win FROM match_teams WHERE ${inList}`).all(list) as {
      game_id: number;
      team_id: number;
      win: number | null;
    }[],
  );
  const bans = group(
    conn
      .prepare(`SELECT game_id, team_id, pick_turn, champion_id FROM match_bans WHERE ${inList}`)
      .all(list) as { game_id: number; team_id: number; pick_turn: number; champion_id: number }[],
  );
  const wins = new Map(
    (
      conn.prepare(`SELECT game_id, win FROM player_stats WHERE ${inList}`).all(list) as {
        game_id: number;
        win: number;
      }[]
    ).map((row) => [row.game_id, row.win]),
  );
  const timelines = new Map(
    (
      conn
        .prepare(
          `SELECT game_id, frame_count, raw_gz FROM match_timeline_status
           WHERE ${inList} AND raw_gz IS NOT NULL`,
        )
        .all(list) as { game_id: number; frame_count: number; raw_gz: Buffer }[]
    ).map((row) => [row.game_id, row]),
  );

  const findings: DeepFinding[] = [];
  const add = (finding: DeepFinding | null) => {
    if (finding) findings.push(finding);
  };
  for (const game of games) {
    const raw = unpackRaw(game.raw_gz);
    // An unreadable copy is the quick Raw game check's business, not a comparison
    if (!raw) continue;
    const rows = participantRowsFromRaw(raw);
    add(
      participantsMismatch(game.game_id, rows, players.get(game.game_id) ?? [], game.puuid || null),
    );
    add(
      teamsMismatch(game.game_id, teamRowsFromRaw(raw), {
        teams: teams.get(game.game_id) ?? [],
        bans: bans.get(game.game_id) ?? [],
      }),
    );
    const owner = game.puuid ? rows.find((row) => row.puuid === game.puuid) : undefined;
    add(ownerWinMismatch(game.game_id, owner?.win ?? null, wins.get(game.game_id) ?? null));
  }
  for (const timeline of timelines.values()) {
    const raw = unpackRaw(timeline.raw_gz);
    if (!raw) continue;
    add(timelineMismatch(timeline.game_id, parseTimeline(raw).frames.length, timeline.frame_count));
  }
  notePeak();
  return { findings, read: games.length };
}

async function readGames(conn: Database.Database, gameIds: number[]): Promise<void> {
  for (let start = 0; start < gameIds.length && !stopping; start += BATCH) {
    send({ type: "findings", ...compareBatch(conn, gameIds.slice(start, start + BATCH)) });
    send({
      type: "progress",
      done: Math.min(start + BATCH, gameIds.length),
      total: gameIds.length,
    });
    // Lets the stop message in between batches
    await new Promise((resolve) => setImmediate(resolve));
  }
}

function checkFile(conn: Database.Database, full: boolean): void {
  const result = conn.pragma(full ? "integrity_check" : "quick_check") as Record<string, string>[];
  const problems = result.map((row) => Object.values(row)[0]).filter((line) => line !== "ok");
  if (!full) {
    const keys = conn.pragma("foreign_key_check") as { table: string; parent: string }[];
    const byTable = new Map<string, number>();
    for (const key of keys) {
      const name = `${key.table} → ${key.parent}`;
      byTable.set(name, (byTable.get(name) ?? 0) + 1);
    }
    for (const [name, n] of byTable) problems.push(`${n} rows of ${name} point at no row`);
  }
  send({ type: "file", problems });
}

function tableRows(conn: Database.Database): Record<string, number> {
  const names = (
    conn
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[]
  ).map((row) => row.name);
  const tables: Record<string, number> = {};
  for (const name of names) {
    tables[name] = (conn.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get() as { n: number }).n;
  }
  return tables;
}

function countRows(conn: Database.Database): void {
  const tables = tableRows(conn);
  const names = Object.keys(tables);
  const gameIds = names.includes("games")
    ? (conn.prepare("SELECT game_id FROM games").pluck().all() as number[])
    : [];
  send({
    type: "counts",
    schema: conn.pragma("user_version", { simple: true }) as number,
    tables,
    gameIds,
    accounts: tables.summoner ?? null,
  });
}

function measureSize(conn: Database.Database): void {
  const rows = tableRows(conn);
  const pragma = (name: string) => conn.pragma(name, { simple: true }) as number;
  let bytes: Map<string, number> | null = null;
  try {
    bytes = new Map(
      (
        conn.prepare("SELECT name, SUM(pgsize) AS bytes FROM dbstat GROUP BY name").all() as {
          name: string;
          bytes: number;
        }[]
      ).map((row) => [row.name, row.bytes]),
    );
  } catch (err) {
    // A build without dbstat: the panel shows rows only and says why
    console.warn("[maintenance] dbstat not available:", err);
  }
  const objects = (
    conn
      .prepare(
        "SELECT name, tbl_name AS tbl FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE 'sqlite_stat%'",
      )
      .all() as { name: string; tbl: string }[]
  ).map(({ name, tbl }) => ({
    name,
    table: tbl,
    rows: rows[name] ?? null,
    bytes: bytes ? (bytes.get(name) ?? 0) : null,
  }));
  const rawBytes = rows.games
    ? (
        conn.prepare("SELECT COALESCE(SUM(length(raw_gz)), 0) AS n FROM games").get() as {
          n: number;
        }
      ).n
    : 0;
  send({
    type: "size",
    objects,
    rawBytes,
    freeBytes: pragma("freelist_count") * pragma("page_size"),
  });
}

function usedIds(conn: Database.Database): void {
  const participant = (kind: string, column: string) =>
    `SELECT '${kind}' AS kind, ${column} AS id, game_id FROM match_participants`;
  const parts = [
    participant("champions", "champion_id"),
    ...[0, 1, 2, 3, 4, 5, 6].map((n) => participant("items", `item${n}`)),
    participant("spells", "spell1"),
    participant("spells", "spell2"),
    ...[0, 1, 2, 3, 4, 5].map((n) => participant("runes", `rune${n}`)),
    "SELECT 'augments', augment_id, game_id FROM match_participant_augments",
    "SELECT 'queues', queue_id, game_id FROM games",
  ];
  const rows = conn
    .prepare(
      `SELECT kind, id, COUNT(DISTINCT game_id) AS games
         FROM (${parts.join(" UNION ALL ")})
        WHERE id IS NOT NULL AND id > 0
        GROUP BY kind, id`,
    )
    .all() as Array<{ kind: string; id: number; games: number }>;
  const used: Record<string, Array<{ id: number; games: number }>> = {};
  for (const row of rows) (used[row.kind] ??= []).push({ id: row.id, games: row.games });
  send({ type: "used-ids", used });
}

async function main(): Promise<void> {
  const conn = new Database(input.dbPath, { readonly: true, fileMustExist: true });
  try {
    if (input.task === "games") await readGames(conn, input.gameIds);
    else if (input.task === "counts") countRows(conn);
    else if (input.task === "size") measureSize(conn);
    else if (input.task === "used-ids") usedIds(conn);
    else if (input.task === "quick-check") {
      const rows = conn.pragma("quick_check") as { quick_check: string }[];
      const problems = rows.map((row) => row.quick_check).filter((line) => line !== "ok");
      send({ type: "file", problems });
    } else checkFile(conn, input.full);
  } finally {
    conn.close();
  }
  notePeak();
  send({ type: "done", peakHeapBytes: peakHeap, stopped: stopping });
  // The listener above would keep the finished thread alive
  port?.unref();
}

// A rejection ends the worker; the job hears it through the worker's error event
void main();
