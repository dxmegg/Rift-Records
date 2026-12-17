// Asks a question in the app window; falls back to a Windows dialog while no window can answer
import { BrowserWindow, dialog, ipcMain } from "electron";
import type { ConfirmOptions } from "../shared/confirm";
import { createConfirmRegistry } from "./confirm-registry";

const registry = createConfirmRegistry();
// webContents ids whose ConfirmHost is mounted and listening
const ready = new Set<number>();

// Resolves once the window can show a question itself; a question asked earlier would get the Windows
// box. A window that never loads gets that box after a minute, so the question is still asked.
export function whenConfirmReady(win: BrowserWindow): Promise<void> {
  const id = win.webContents.id;
  if (ready.has(id)) return Promise.resolve();
  return new Promise((resolve) => {
    const giveUp = setTimeout(() => {
      ipcMain.off("confirm:ready", listen);
      resolve();
    }, 60_000);
    const listen = (event: Electron.IpcMainEvent) => {
      if (event.sender.id !== id) return;
      clearTimeout(giveUp);
      ipcMain.off("confirm:ready", listen);
      resolve();
    };
    ipcMain.on("confirm:ready", listen);
  });
}

export async function confirm(win: BrowserWindow | null, options: ConfirmOptions): Promise<number> {
  if (win && !win.isDestroyed() && ready.has(win.webContents.id)) {
    // Never pulls the window over a game: a window in the tray comes back minimized, and the
    // taskbar button flashes until the user opens it, so the question cannot go unseen
    if (!win.isVisible()) win.minimize();
    if (!win.isFocused()) {
      win.flashFrame(true);
      win.once("focus", () => win.flashFrame(false));
    }
    const { request, answer } = registry.ask(win.webContents.id, options);
    win.webContents.send("confirm:ask", request);
    return answer;
  }
  const box: Electron.MessageBoxOptions = {
    type: options.tone,
    message: options.message,
    detail: options.detail,
    buttons: options.buttons,
    defaultId: options.defaultId,
    cancelId: options.cancelId,
    noLink: true,
  };
  const result =
    win && !win.isDestroyed()
      ? await dialog.showMessageBox(win, box)
      : await dialog.showMessageBox(box);
  return result.response;
}

export function registerConfirmIpc(): void {
  const hooked = new Set<number>();
  ipcMain.on("confirm:ready", (event) => {
    const id = event.sender.id;
    ready.add(id);
    if (hooked.has(id)) return;
    hooked.add(id);
    // A reload or a closed window can no longer answer: its questions count as Cancel.
    // Not "did-start-loading": it also fires on every page change inside the app.
    const forget = () => {
      ready.delete(id);
      registry.cancelAll(id);
    };
    event.sender.on("did-navigate", forget);
    event.sender.once("destroyed", () => {
      hooked.delete(id);
      forget();
    });
  });
  ipcMain.handle("confirm:answer", (_event, id: unknown, response: unknown) => {
    if (typeof id !== "number" || typeof response !== "number") return;
    registry.answer(id, response);
  });
}
