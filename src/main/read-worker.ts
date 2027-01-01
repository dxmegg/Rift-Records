import { parentPort } from "worker_threads";
import "./logger";
import { closeDatabase, db, openReadOnly } from "./db";
import { invalidateDashboardCache } from "./db/dashboard-cache";
import { reads, type Reads } from "./db/reads";

export type ReadRequest =
  | { id: number; name: keyof Reads; args: unknown[]; dbPath: string }
  | { invalidate: true }
  | { close: true; id: number };

export type ReadReply = { id: number; result: unknown } | { id: number; error: string };

parentPort?.on("message", (message: ReadRequest) => {
  if ("invalidate" in message) return invalidateDashboardCache();
  const { id } = message;
  try {
    if ("close" in message) {
      if (db?.open) closeDatabase();
      if (db?.open) throw new Error("The database reader could not close its connection.");
      invalidateDashboardCache();
      parentPort?.postMessage({ id, result: null } satisfies ReadReply);
      return;
    }
    const { name, args, dbPath } = message;
    if (!db?.open) openReadOnly(dbPath);
    const query = reads[name] as (...args: unknown[]) => unknown;
    parentPort?.postMessage({ id, result: query(...args) } satisfies ReadReply);
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    parentPort?.postMessage({ id, error } satisfies ReadReply);
  }
});
