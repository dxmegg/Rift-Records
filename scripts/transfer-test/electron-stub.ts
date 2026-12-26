// What the database code reaches for in Electron, when the transfer test runs it as plain Node
export const app = {
  isPackaged: true,
  getPath: () => process.env.RR_TEST_DIR as string,
  getVersion: () => "0.0.0-test",
  on: () => {},
  relaunch: () => {},
  quit: () => {},
};
export class BrowserWindow {
  static getAllWindows(): BrowserWindow[] {
    return [];
  }
  static fromWebContents(): unknown {
    return null;
  }
  isDestroyed() {
    return true;
  }
}
export const dialog = {
  showMessageBox: async ({ buttons }: { buttons: string[] }) => ({
    response: buttons.length === 3 ? 2 : 0,
  }),
};
export const ipcMain = { handle: () => {}, on: () => {} };
// Imported by the main process modules behind the IPC handlers; nothing here calls them
export const shell = {};
export const clipboard = {};
export class ClipboardItem {}
export const session = {};
export const screen = {};
export const Menu = {};
export const Tray = {};
export const nativeImage = {};
export const Notification = {};
export const net = {};
export const powerMonitor = {};
export const globalShortcut = {};
export const nativeTheme = {};
export const utilityProcess = {};
export const safeStorage = {};
export const webContents = {};
export const protocol = { registerSchemesAsPrivileged: () => {}, handle: () => {} };
