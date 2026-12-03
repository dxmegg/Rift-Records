// The one job engine of the app, wired to the log files and the window
import type { BrowserWindow } from "electron";
import { MAX_LOGS } from "../../shared/data-download";
import { write } from "../logger";
import { createJobEngine } from "./engine";

let win: BrowserWindow | null = null;
// Set by the IPC handlers, which know every writer outside the engine
let outsideWriter: () => string | null = () => null;

const FILE_LEVEL = { info: "INFO", warn: "WARN", error: "ERROR" } as const;

export const jobs = createJobEngine({
  now: Date.now,
  emit: (update) => {
    if (win && !win.isDestroyed()) win.webContents.send("jobs:update", update);
  },
  // logLine redacts tokens and player ids on the way to the file
  writeLog: (file, level, text) => write(FILE_LEVEL[level], text, file),
  busy: () => outsideWriter(),
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  maxLogs: MAX_LOGS,
});

export function setOutsideWriter(check: () => string | null): void {
  outsideWriter = check;
}

// Who holds the database for writing now, inside the engine or outside it
export function writeBlocker(): string | null {
  return outsideWriter() ?? jobs.writer();
}

// The window that last asked for the jobs gets their updates
export function attachJobsWindow(window: BrowserWindow | null): void {
  win = window;
}
