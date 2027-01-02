import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import path from "node:path";
import { app, ipcMain, safeStorage, type BrowserWindow } from "electron";
import { confirm, whenConfirmReady } from "./confirm";
import { getDatabase, getSetting } from "./db";

type State = { enabled: boolean | null; pendingRemoval: boolean; credential: string | null };
const initial: State = { enabled: null, pendingRemoval: false, credential: null };
const exec = promisify(execFile);
const registry = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "reg.exe");
const key = "HKCU\\Software\\RiftRecords\\Presence";
const value = "Sharing";
const ENDPOINT = "https://rift-records-presence.dxmegg.workers.dev/status";
const supported = () => app.isPackaged && process.platform === "win32";
let state: State | undefined;
let queue: Promise<void> = Promise.resolve();
let timer: ReturnType<typeof setInterval> | undefined;
let quitting = false;

function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function load(): Promise<State> {
  if (state) return state;
  const read = await exec(registry, ["query", key, "/v", value], { windowsHide: true }).catch(
    (error: NodeJS.ErrnoException) => {
      if (Number(error.code) === 1) return null;
      throw error;
    },
  );
  if (!read) return (state = initial);
  const encoded = read.stdout.match(/\bREG_SZ\s+([A-Za-z0-9+/=]+)/)?.[1];
  if (!encoded) throw new Error("Could not read the status setting.");
  const { result } = await safeStorage.decryptStringAsync(Buffer.from(encoded, "base64"));
  const saved = JSON.parse(result) as Partial<State>;
  if (
    typeof saved.enabled !== "boolean" ||
    typeof saved.pendingRemoval !== "boolean" ||
    (saved.credential !== null &&
      (typeof saved.credential !== "string" || !/^[0-9a-f]{64}$/.test(saved.credential)))
  )
    throw new Error("Invalid status setting.");
  return (state = {
    enabled: saved.enabled,
    pendingRemoval: saved.pendingRemoval,
    credential: saved.credential,
  });
}

async function save(next: State): Promise<void> {
  const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(next));
  await exec(
    registry,
    ["add", key, "/v", value, "/t", "REG_SZ", "/d", encrypted.toString("base64"), "/f"],
    { windowsHide: true },
  );
  state = next;
}

function sharedName(): string | null {
  const selected = getSetting("active_account");
  const rows = getDatabase()
    .prepare(`SELECT game_name, tag_line FROM summoner
    WHERE game_name IS NOT NULL AND tag_line IS NOT NULL ${selected ? "AND puuid = ?" : ""} LIMIT 2`)
    .all(...(selected ? [selected] : [])) as Array<{ game_name: string; tag_line: string }>;
  if (rows.length !== 1) return null;
  const name = `${rows[0].game_name.trim()}#${rows[0].tag_line.trim()}`;
  return name.length <= 96 && !/[\p{Cc}\p{Cf}]/u.test(name) ? name : null;
}

function sync(): void {
  void serialized(async () => {
    if (quitting) return;
    const saved = await load();
    if (quitting || !saved.credential || (!saved.enabled && !saved.pendingRemoval)) return;
    const response = await fetch(ENDPOINT, {
      method: saved.enabled ? "POST" : "DELETE",
      headers: { Authorization: `Bearer ${saved.credential}`, "Content-Type": "application/json" },
      body: saved.enabled ? JSON.stringify({ name: sharedName() }) : undefined,
      signal: AbortSignal.timeout(6000),
      redirect: "error",
    });
    if (response.ok && !saved.enabled)
      await save({ ...saved, pendingRemoval: false, credential: null });
  }).catch(() => {
    // Connectivity and deletion are retried on the next interval.
  });
}

async function setSharing(enabled: boolean, onlyUndecided = false): Promise<boolean> {
  const result = await serialized(async () => {
    const saved = await load();
    if ((onlyUndecided && saved.enabled !== null) || saved.enabled === enabled)
      return saved.enabled;
    const credential = enabled
      ? (saved.credential ?? randomBytes(32).toString("hex"))
      : saved.credential;
    await save({ enabled, credential, pendingRemoval: !enabled && credential !== null });
    return enabled;
  });
  sync();
  return result ?? enabled;
}

export function registerPresenceIpc(): void {
  ipcMain.handle("presence:setting", () =>
    supported() ? serialized(async () => (await load()).enabled ?? "pending") : null,
  );
  ipcMain.handle("presence:set", (_event, enabled: unknown) => {
    if (!supported() || typeof enabled !== "boolean") throw new Error("Invalid status setting.");
    return setSharing(enabled);
  });
}

export async function startPresence(win: BrowserWindow): Promise<void> {
  if (!supported()) return;
  app.once("before-quit", () => {
    quitting = true;
    clearInterval(timer);
  });
  timer = setInterval(sync, 60_000).unref();
  if ((await serialized(load)).enabled !== null) {
    sync();
    return;
  }
  await whenConfirmReady(win);
  const answer = await confirm(win, {
    tone: "info",
    message: "Share online status",
    detail:
      "Rift Records can share its online status and your selected Riot ID, if available, with the developer while it is running. You can turn sharing off at any time in Settings → General.",
    buttons: ["Share status", "Turn off"],
    defaultId: 1,
    cancelId: -1,
  });
  if (answer < 0) return;
  const enabled = await setSharing(answer === 0, true);
  if (!win.isDestroyed()) win.webContents.send("presence:changed", enabled);
}
