import { parentPort } from "worker_threads";
import "./logger";
import { closeDatabase, db, openReadOnly } from "./db";
import { invalidateDashboardCache } from "./db/dashboard-cache";
import { reads, type Reads } from "./db/reads";

export type ReadRequest =
  | { id: number; name: keyof Reads; args: unknown[]; dbPath: string }
  | { invalidate: true }
  | { close: Int32Array };

export type ReadReply = { id: number; result: unknown } | { id: number; error: string };

parentPort?.on("message", (message: ReadRequest) => {
  if ("invalidate" in message) return invalidateDashboardCache();
  if ("close" in message) {
    if (db?.open) closeDatabase();
    Atomics.store(message.close, 0, 1);
    Atomics.notify(message.close, 0);
    return;
  }
  const { id, name, args, dbPath } = message;
  try {
    if (!db?.open) openReadOnly(dbPath);
    const query = reads[name] as (...args: unknown[]) => unknown;
    parentPort?.postMessage({ id, result: query(...args) } satisfies ReadReply);
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    parentPort?.postMessage({ id, error } satisfies ReadReply);
  }
});
