import { app } from "electron";
import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import zlib from "zlib";
import type { BackupCheckResult } from "../shared/api";
import { compareCounts, gamesApart } from "../shared/backup-compare";
import { resolveBackup } from "./backup";
import { getDbPath } from "./db/connection";
import { jobs } from "./jobs";
import type { JobContext } from "./jobs/engine";
import { runWorker } from "./scan-job";
import type { DeepWorkerMessage } from "./scan-deep-worker";

// A backup checked or compared with the current database, as read-only jobs. Both read in a worker
// with read-only connections. A packed backup (.db.gz) is unpacked into the app's temp folder first
// and removed after; nothing is written next to the backups.

type Counts = Extract<DeepWorkerMessage, { type: "counts" }>;

async function counts(dbPath: string, signal: AbortSignal): Promise<Counts> {
  let found: Counts | null = null;
  await runWorker({ task: "counts", dbPath }, signal, (message) => {
    if (message.type === "counts") found = message;
  });
  if (!found) throw new Error("The database could not be counted");
  return found;
}

// The backup as an openable file for the duration of use, unpacked first when packed
async function withBackupFile<T>(
  file: string,
  ctx: JobContext,
  use: (dbPath: string) => Promise<T>,
): Promise<T> {
  const full = resolveBackup(file);
  if (!full.endsWith(".gz")) return use(full);
  // A folder of its own, so two checks at once never share a file
  const dir = fs.mkdtempSync(path.join(app.getPath("temp"), "rift-records-backup-check-"));
  const target = path.join(dir, path.basename(full, ".gz"));
  try {
    ctx.step("Unpacking the backup");
    await pipeline(fs.createReadStream(full), zlib.createGunzip(), fs.createWriteStream(target), {
      signal: ctx.signal,
    });
    return await use(target);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function startCheck<T>(
  title: string,
  phases: string[],
  run: (ctx: JobContext) => Promise<T>,
): Promise<BackupCheckResult<T>> {
  return new Promise((resolve) => {
    const started = jobs.start({
      kind: "backup",
      title,
      phases: phases.map((label) => ({ id: label, label })),
      writes: false,
      logFile: "database-manager",
      run: async (ctx) => {
        try {
          resolve({ ok: true, result: await run(ctx) });
        } catch (err) {
          resolve({
            ok: false,
            reason: ctx.signal.aborted ? "stopped" : "failed",
            message: err instanceof Error ? err.message : String(err),
          });
          throw err;
        }
      },
    });
    if (!started.started) resolve({ ok: false, reason: "busy", message: started.by });
  });
}

export function verifyBackup(file: string) {
  return startCheck(`Verify backup · ${file}`, ["Read the backup", "Check the file"], (ctx) =>
    withBackupFile(file, ctx, async (dbPath) => {
      ctx.phase(0, "Read the backup");
      const read = await counts(dbPath, ctx.signal);
      ctx.phase(1, "Check the file");
      let problems: string[] = [];
      await runWorker({ task: "file", dbPath, full: false }, ctx.signal, (message) => {
        if (message.type === "file") problems = message.problems;
      });
      ctx.log(
        "info",
        `${file}: schema v${read.schema}, ${read.gameIds.length} games, ${read.accounts} accounts, ${problems.length} problems`,
      );
      return {
        file,
        at: Date.now(),
        schema: read.schema,
        games: read.gameIds.length,
        accounts: read.accounts,
        problems,
      };
    }),
  );
}

export function compareBackup(file: string) {
  return startCheck(
    `Compare backup · ${file}`,
    ["Read the backup", "Read the current database"],
    (ctx) =>
      withBackupFile(file, ctx, async (dbPath) => {
        ctx.phase(0, "Read the backup");
        const backup = await counts(dbPath, ctx.signal);
        ctx.phase(1, "Read the current database");
        const current = await counts(getDbPath(), ctx.signal);
        const apart = gamesApart(backup.gameIds, current.gameIds);
        ctx.log(
          "info",
          `${file}: ${apart.onlyBackup.length} games only in the backup, ${apart.onlyCurrent.length} only in the database`,
        );
        return { file, rows: compareCounts(backup.tables, current.tables), ...apart };
      }),
  );
}
