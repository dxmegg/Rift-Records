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

const PREFIX = "rift-records-backup-check-";

async function counts(dbPath: string, ctx: JobContext): Promise<Counts> {
  let found: Counts | null = null;
  await runWorker({ task: "counts", dbPath }, ctx.signal, (message) => {
    if (message.type === "counts") found = message;
  });
  // A stop asked while the worker counted ends the job here
  await ctx.checkpoint();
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
  const dir = fs.mkdtempSync(path.join(app.getPath("temp"), PREFIX));
  const target = path.join(dir, path.basename(full, ".gz"));
  sweepOldChecks(dir);
  try {
    ctx.step("Unpacking the backup");
    await pipeline(fs.createReadStream(full), zlib.createGunzip(), fs.createWriteStream(target), {
      signal: ctx.signal,
    });
    return await use(target);
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (err) {
      // The result stands; the next check sweeps the folder once it is a day old
      console.warn(`[backup-check] could not remove ${dir}:`, err);
    }
  }
}

// Folders left by a check that never ended (the app closed or crashed), a day old or more
function sweepOldChecks(own: string): void {
  const temp = path.dirname(own);
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  for (const name of fs.readdirSync(temp)) {
    const full = path.join(temp, name);
    if (!name.startsWith(PREFIX) || full === own) continue;
    try {
      if (fs.statSync(full).mtimeMs < dayAgo) fs.rmSync(full, { recursive: true, force: true });
    } catch (err) {
      // Another program may hold it; it is tried again next time
      console.warn(`[backup-check] could not sweep ${full}:`, err);
    }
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
      const read = await counts(dbPath, ctx);
      ctx.phase(1, "Check the file");
      // Set in the callback, which control flow analysis does not follow
      let problems = null as string[] | null;
      await runWorker({ task: "file", dbPath, full: false }, ctx.signal, (message) => {
        if (message.type === "file") problems = message.problems;
      });
      await ctx.checkpoint();
      // No answer is no check, never a clean file
      if (!problems) throw new Error("The file check gave no result");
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
        const backup = await counts(dbPath, ctx);
        ctx.phase(1, "Read the current database");
        const current = await counts(getDbPath(), ctx);
        const apart = gamesApart(backup.gameIds, current.gameIds);
        ctx.log(
          "info",
          `${file}: ${apart.onlyBackup.length} games only in the backup, ${apart.onlyCurrent.length} only in the database`,
        );
        return { file, rows: compareCounts(backup.tables, current.tables), ...apart };
      }),
  );
}
