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
  isDestroyed() {
    return true;
  }
}
export const dialog = {
  showMessageBox: async ({ buttons }: { buttons: string[] }) => ({
    response: buttons.length === 3 ? 2 : 0,
  }),
};
export const ipcMain = { handle: () => {} };
export const protocol = { registerSchemesAsPrivileged: () => {}, handle: () => {} };
