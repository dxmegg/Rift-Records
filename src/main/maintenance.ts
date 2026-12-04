import fs from "fs";
import path from "path";
import type { CompactState, MaintenanceSize } from "../shared/api";
import { db, getDbPath, getSetting, setSetting } from "./db";
import { freeBytesNextToDb } from "./db/schema";
import { jobs } from "./jobs";
import { getLogsDir } from "./logger";
import type { DeepWorkerMessage } from "./scan-deep-worker";
import { runWorker } from "./scan-job";

// The Maintenance panel: rows and bytes of every table and index, measured in a worker with its
// own read-only connection (dbstat and the raw data sum read the whole file), and the compacting
// the next start does

const SIZE_FILE = "maintenance-size.json";

const fileBytes = (file: string) => {
  try {
    return fs.statSync(file).size;
  } catch {
    // No -wal file is no bytes in it
    return 0;
  }
};

export function lastMeasure(): MaintenanceSize | null {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(getLogsDir(), SIZE_FILE), "utf8"),
    ) as MaintenanceSize;
  } catch {
    // Never measured (or an unreadable file): the panel offers Measure
    return null;
  }
}

export function measureDatabase(): { ok: true } | { ok: false; message: string } {
  const started = jobs.start({
    kind: "maintenance",
    title: "Measure the database",
    phases: [{ id: "size", label: "Tables and indexes" }],
    writes: false,
    logFile: "database-manager",
    run: async (ctx) => {
      ctx.phase(0, "Tables and indexes");
      const dbPath = getDbPath();
      const startedAt = performance.now();
      const got: { size?: Extract<DeepWorkerMessage, { type: "size" }> } = {};
      await runWorker({ task: "size", dbPath }, ctx.signal, (message) => {
        if (message.type === "size") got.size = message;
      });
      await ctx.checkpoint();
      if (!got.size) throw new Error("The worker sent no sizes");
      const { objects, rawBytes, freeBytes } = got.size;
      const result: MaintenanceSize = {
        objects,
        rawBytes,
        freeBytes,
        at: Date.now(),
        fileBytes: fileBytes(dbPath),
        walBytes: fileBytes(`${dbPath}-wal`),
      };
      const file = path.join(getLogsDir(), SIZE_FILE);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(result));
      ctx.log(
        "info",
        `${result.objects.length} tables and indexes in ${Math.round(performance.now() - startedAt)} ms`,
      );
      ctx.progress({ done: 1, total: 1 });
    },
  });
  return started.started ? { ok: true } : { ok: false, message: started.by };
}

export function compactState(): CompactState {
  const pragma = (name: string) => db.pragma(name, { simple: true }) as number;
  const used = (pragma("page_count") - pragma("freelist_count")) * pragma("page_size");
  return {
    pending: getSetting("vacuum_pending") === "1",
    reclaimBytes: pragma("freelist_count") * pragma("page_size"),
    // vacuumIfPending skips compacting below this
    needBytes: 2 * used,
    diskFreeBytes: freeBytesNextToDb(),
  };
}

export function setCompactPending(
  on: boolean,
): { ok: true; state: CompactState } | { ok: false; message: string } {
  if (on) {
    const state = compactState();
    if (state.diskFreeBytes < state.needBytes) {
      return { ok: false, message: "Not enough free space on the database's drive to compact" };
    }
    setSetting("vacuum_pending", "1");
  } else {
    db.prepare("DELETE FROM settings WHERE key = 'vacuum_pending'").run();
  }
  return { ok: true, state: compactState() };
}
