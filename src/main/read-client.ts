import type { Worker } from "worker_threads";
// oxlint-disable-next-line import/default -- electron-vite turns this import into a worker factory
import createReadWorker from "./read-worker?nodeWorker";
import { databaseReplacing, db, getDbPath, setBeforeClose } from "./db";
import { setOnInvalidate } from "./db/cache";
import { getLogsDir } from "./logger";
import type { Reads } from "./db/reads";
import type { ReadReply, ReadRequest } from "./read-worker";

let worker: Worker | null = null;
let sequence = 0;
const pending = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();

const send = (target: Worker, request: ReadRequest) => target.postMessage(request);

function start(): Worker {
  const next = createReadWorker({ workerData: { logsDir: getLogsDir() } });
  next.on("message", (reply: ReadReply) => {
    const call = pending.get(reply.id);
    pending.delete(reply.id);
    if ("error" in reply) call?.reject(new Error(reply.error));
    else call?.resolve(reply.result as never);
  });
  next.on("error", (err) => console.error("[read-worker]", err));
  // A dead reader fails what it was asked, and the next read starts a new one
  next.on("exit", () => {
    worker = null;
    for (const call of pending.values()) call.reject(new Error("The database reader stopped"));
    pending.clear();
  });
  next.unref();
  return next;
}

// Runs one of the queries in db/reads.ts on the reader thread
export function read<K extends keyof Reads>(
  name: K,
  ...args: Parameters<Reads[K]>
): Promise<ReturnType<Reads[K]>> {
  // While a restore or a move has the database closed, the reader must not reopen the file
  if (databaseReplacing || !db?.open) return Promise.reject(new Error("The database is closed"));
  const target = (worker ??= start());
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    send(target, { id, name, args, dbPath: getDbPath() });
  });
}

setOnInvalidate(() => {
  if (worker) send(worker, { invalidate: true });
});

setBeforeClose(async () => {
  const target = worker;
  if (!target) return;
  const id = ++sequence;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error("The database reader did not release its file.")),
        30_000,
      );
      pending.set(id, { resolve, reject });
      send(target, { close: true, id });
    });
  } finally {
    clearTimeout(timer);
    pending.delete(id);
  }
});
