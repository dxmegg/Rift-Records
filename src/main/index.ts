import "./identity";
import "./logger";
import { app, BrowserWindow, Tray, Menu, nativeImage, screen, dialog } from "electron";
import fs from "fs";
import path from "path";
import {
  closeDatabase,
  optimizeDatabase,
  getSetting,
  setSetting,
  checkScoreBackfill,
  fixStoredPositions,
  repairDerivedScores,
  backfillMissingTrackedRows,
  runScoreBackfillIfNeeded,
  reconcileOwnerPuuids,
  adoptOrphanedRiotRows,
  handOverOwnedGames,
  reconcileAllParticipantNames,
} from "./db";
import { repairDue, repairStamp } from "../shared/schedule";
import { initDatabaseWithRecovery, startBackupSchedule, stopBackupSchedule } from "./backup";
import { registerIpcHandlers } from "./ipc-handlers";
import { deleteUserData, ensureDbFolderAvailable, migrateLegacyBackups } from "./storage";
import {
  startPolling,
  stopPolling,
  isClientConnected,
  fetchNewGames,
  startAccountWatcher,
  stopAccountWatcher,
} from "./lcu";
import {
  loadChampionData,
  loadAugmentData,
  loadQueueNames,
  waitForChampionData,
  flushAugmentIconCache,
} from "./dragon";
import { applySecurityPolicy } from "./security";
import { removeOldShortcut } from "./shortcut";
import { syncAutoStart, takeStartHiddenNote, HIDDEN_FLAG } from "./autostart";
import { removeUpdateLeftovers } from "./updater";
import { startReports } from "./report";
import { startPresence } from "./presence";
import { startLadder } from "./ladder";
import { registerDragonAssetProtocol, registerDragonAssetScheme } from "./dragon-assets";
import { invalidateDashboardCache } from "./db/dashboard-cache";
import { leagueBusy, getStatus } from "./lcu/connection";
import { currentTransfer } from "./activity";

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let didFinalFetch = false;
const startupWork = new Set<NodeJS.Timeout>();

function runWhenLeagueIsIdle(work: () => void, delay = 0) {
  const timer = setTimeout(() => {
    startupWork.delete(timer);
    if (isQuitting) return;
    if (currentTransfer() || leagueBusy() || getStatus() === "connecting")
      runWhenLeagueIsIdle(work, 30_000);
    else work();
  }, delay);
  startupWork.add(timer);
}

// How long quitting will wait on the last sync before giving up and exiting
const FINAL_FETCH_TIMEOUT_MS = 5_000;

registerDragonAssetScheme();

// The uninstaller asks the program to delete its data, because only it knows where that is
const uninstalling = app.isPackaged && process.argv.includes("--delete-user-data");
if (uninstalling) {
  deleteUserData();
  app.exit(0);
}

const gotTheLock = !uninstalling && app.requestSingleInstanceLock();

if (!gotTheLock) {
  // exit, not quit: quit() before "ready" is advisory, so this process could still
  // reach whenReady and stand up a second window, tray, database handle and poller
  // on its way out. requestSingleInstanceLock has already handed our argv to the
  // instance that owns the app, leaving nothing here worth shutting down cleanly.
  app.exit(0);
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// The die without the frame, so it stays readable on a small taskbar; the UI keeps assets/icon.png
const iconPath = path.join(app.getAppPath(), "assets/die.png");

// Set by the login item when auto-start is on: come up in the tray only.
const launchedHidden = takeStartHiddenNote() || process.argv.includes(HIDDEN_FLAG);

// Without this a failed start is a process that quietly disappears, and nobody has anything to
// report. The reason goes to a file next to the database and into a dialog.
function reportFatal(where: string, err: unknown): void {
  const detail = err instanceof Error ? (err.stack ?? err.message) : String(err);
  const logPath = path.join(app.getPath("userData"), "startup.log");
  try {
    fs.appendFileSync(logPath, `${new Date().toISOString()} ${where}\n${detail}\n\n`);
  } catch {
    // The folder may be the very thing that is broken; the dialog below still shows the reason.
  }
  console.error(where, err);
  dialog.showErrorBox("Rift Records could not start", `${where}\n\n${detail}\n\nLog: ${logPath}`);
}

// A broken graphics driver can kill the GPU process before the first frame, which looks exactly
// like "nothing opens". The first time that happens, start again once with software rendering.
const SOFTWARE_RENDER_FLAG = "--software-render";
const softwareRender = process.argv.includes(SOFTWARE_RENDER_FLAG);
if (softwareRender) app.disableHardwareAcceleration();
app.on("child-process-gone", (_event, details) => {
  // In dev the relaunched copy is detached from electron-vite, which stops the renderer server
  // on exit and leaves a blank window; Chromium restarts the GPU process on its own instead.
  if (details.type !== "GPU" || softwareRender || !app.isPackaged) return;
  console.error("GPU process gone, restarting with software rendering:", details.reason);
  app.relaunch({
    args: [...process.argv.slice(1), SOFTWARE_RENDER_FLAG],
  });
  app.exit(0);
});

// Only while a database upgrade runs ahead of the main window, which would otherwise look like a
// program that never started. The spinner is CSS, so it keeps turning between updates.
let migrationWindow: BrowserWindow | null = null;
function showMigrationProgress(text: string): void {
  if (!migrationWindow) {
    migrationWindow = new BrowserWindow({
      title: "Rift Records",
      width: 440,
      height: 160,
      resizable: false,
      frame: false,
      icon: iconPath,
      backgroundColor: "#030303",
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    const html = `<title>Rift Records</title><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#030303;color:#f4f4f5;font:14px 'Segoe UI',sans-serif;user-select:none">
      <style>@keyframes spin{to{transform:rotate(360deg)}}</style>
      <div style="width:24px;height:24px;border:3px solid #334155;border-top-color:#c8aa6e;border-radius:50%;animation:spin 1s linear infinite"></div>
      <div id="step"></div>
      <div style="color:#94a3b8;font-size:12px">This can take a minute or two.</div></body>`;
    void migrationWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  }
  migrationWindow.webContents
    .executeJavaScript(`document.getElementById("step").textContent = ${JSON.stringify(text)}`)
    .catch(() => {});
}

function createWindow(): BrowserWindow {
  const { width: workAreaWidth } = screen.getPrimaryDisplay().workAreaSize;

  const win = new BrowserWindow({
    title: "Rift Records",
    width: Math.min(1440, workAreaWidth - 40),
    height: 820,
    minWidth: 1440,
    minHeight: 600,
    icon: iconPath,
    show: !launchedHidden,
    frame: false,
    backgroundColor: "#030303",
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      // The preload only touches contextBridge and ipcRenderer, so it runs
      // fine sandboxed. These are all Electron defaults; stated explicitly so
      // a future default change can't quietly relax them.
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
    },
  });
  mainWindow = win;

  // Load renderer
  const loadRenderer = () => {
    if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
      void win.loadURL(process.env.ELECTRON_RENDERER_URL).catch(() => undefined);
    } else {
      void win.loadFile(path.join(__dirname, "../renderer/index.html")).catch(() => undefined);
    }
  };

  // A page that fails to load, a renderer that dies, or one that loads but never draws anything
  // (the dev server still warming up, a network-service restart) used to leave a blank window until
  // someone pressed Ctrl+R. Reload by itself a couple of times instead.
  let reloads = 0;
  let lastReload = 0;
  let loadFailed = false;
  let reloadTimer: ReturnType<typeof setTimeout> | undefined;
  let renderProbe: ReturnType<typeof setTimeout> | undefined;
  const clearRenderProbe = () => {
    clearTimeout(renderProbe);
    renderProbe = undefined;
  };
  const reload = (why: string) => {
    if (reloadTimer || win.isDestroyed()) return;
    if (Date.now() - lastReload > 10 * 60_000) reloads = 0;
    lastReload = Date.now();
    if (reloads >= 3) return;
    reloadTimer = setTimeout(
      () => {
        reloadTimer = undefined;
        reloads++;
        console.warn(`[window] reloading renderer (${why}), attempt ${reloads}`);
        loadRenderer();
      },
      600 * (reloads + 1),
    );
  };
  win.webContents.on("did-fail-load", (_e, code, _desc, _url, isMainFrame) => {
    // -3 is a navigation superseded by another one, not a failure
    if (!isMainFrame || code === -3) return;
    loadFailed = true;
    reload(`load failed ${code}`);
  });
  win.webContents.on("render-process-gone", (_e, details) => {
    loadFailed = true;
    clearRenderProbe();
    if (details.reason !== "clean-exit") reload(`renderer ${details.reason}`);
  });
  win.webContents.on("did-start-loading", () => {
    loadFailed = false;
    clearRenderProbe();
  });
  win.webContents.on("did-finish-load", () => {
    if (loadFailed) return;
    clearTimeout(reloadTimer);
    reloadTimer = undefined;
    clearRenderProbe();
    const probe = setTimeout(() => {
      void win.webContents
        .executeJavaScript("document.getElementById('root')?.childElementCount ?? 0")
        .then((n: number) => {
          if (renderProbe === probe && n === 0) reload("nothing rendered");
        })
        .catch(() => undefined);
    }, 6_000);
    renderProbe = probe;
  });

  // Electron shows no right-click menu of its own: the window draws one for copy and paste.
  // Views with their own menu prevent the default, and then this event does not fire.
  mainWindow.webContents.on("context-menu", (_event, params) => {
    const { x, y, editFlags, isEditable, selectionText } = params;
    if (!isEditable && !selectionText.trim()) return;
    // Electron reports window pixels; the menu is placed in CSS pixels, which Interface size scales
    const zoom = mainWindow?.webContents.getZoomFactor() ?? 1;
    mainWindow?.webContents.send("edit-menu:open", {
      x: x / zoom,
      y: y / zoom,
      editable: isEditable,
      canCut: editFlags.canCut,
      canCopy: editFlags.canCopy,
      canPaste: editFlags.canPaste,
    });
  });

  // A frameless window carries no menu bar, so Electron's default
  // View > Toggle Developer Tools accelerator never reaches it. Bind the usual
  // keys directly instead — in the packaged build too, since a user reporting a
  // problem needs some way to read the console.
  mainWindow.webContents.on("before-input-event", (_event, input) => {
    if (input.type !== "keyDown") return;
    const toggle =
      input.key === "F12" || (input.control && input.shift && input.key.toLowerCase() === "i");
    if (toggle) mainWindow?.webContents.toggleDevTools();
  });

  // Close behavior: minimize to tray (default) or quit
  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      let minimizeToTray: string | null = null;
      try {
        minimizeToTray = getSetting("minimize_to_tray");
      } catch {
        // A restore has the database closed: hide, the safe choice
      }
      if (minimizeToTray !== "false") {
        event.preventDefault();
        mainWindow?.hide();
      } else {
        isQuitting = true;
        app.quit();
      }
    }
  });

  mainWindow.on("closed", () => {
    clearTimeout(reloadTimer);
    clearRenderProbe();
    mainWindow = null;
  });

  // Paired with the window:is-maximized handler so the custom title bar can
  // track state it can't observe from the renderer
  mainWindow.on("maximize", () => mainWindow?.webContents.send("window:maximized-changed", true));
  mainWindow.on("unmaximize", () =>
    mainWindow?.webContents.send("window:maximized-changed", false),
  );

  loadRenderer();
  return win;
}

function createTray() {
  const trayIcon = nativeImage
    .createFromPath(iconPath)
    .resize({ width: 32, height: 32, quality: "best" });
  tray = new Tray(trayIcon);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Show Window",
      click: () => {
        mainWindow?.show();
        mainWindow?.focus();
      },
    },
    { type: "separator" },
    {
      label: "Quit",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setToolTip("Rift Records");
  tray.setContextMenu(contextMenu);
  tray.on("double-click", () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
}

app
  .whenReady()
  .then(async () => {
    // Windows groups taskbar entries and attributes notifications by this id;
    // without it the app is identified by the Electron executable instead.
    app.setAppUserModelId("com.dxmegg.leaguetracker");

    removeOldShortcut();
    void removeUpdateLeftovers();

    // Before any window exists, so no web contents escapes the policy
    applySecurityPolicy();

    // Initialize the database first. Through the backup module rather than
    // directly: a database that has been deleted or damaged since the last launch
    // is restored from the newest good snapshot here, before anything reads it.
    try {
      if (!ensureDbFolderAvailable()) {
        app.quit();
        return;
      }
      await migrateLegacyBackups();
      await initDatabaseWithRecovery(
        showMigrationProgress,
        // A start into the tray stays silent
        launchedHidden ? undefined : () => showMigrationProgress("Checking the database"),
      );
    } catch (err: unknown) {
      // Recovery handles expected missing/corrupt databases. Keep an unexpected
      // migration failure from becoming an unhandled rejection in whenReady.
      migrationWindow?.destroy();
      migrationWindow = null;
      reportFatal("Database initialization failed", err);
      app.quit();
      return;
    } finally {
      migrationWindow?.destroy();
      migrationWindow = null;
    }

    try {
      reconcileOwnerPuuids();
      adoptOrphanedRiotRows();
      handOverOwnedGames();
    } catch (err: unknown) {
      console.error("[startup] Failed to run tracked-row diagnostic:", err);
    }

    // Needs the database, which holds the answer. Keeps the login item pointing at
    // the installed exe.
    syncAutoStart();

    // Load assets in background
    loadChampionData();
    loadAugmentData().catch((err) => console.error("Failed to load augment data:", err));
    void loadQueueNames();

    // Recompute stored scores once champion class data is available, so the
    // backfill uses the same class weights as insert-time scoring.
    waitForChampionData()
      .then(() =>
        runWhenLeagueIsIdle(() => {
          void repairStartupScores().catch((err: unknown) =>
            console.error("[score] startup rescore failed:", err),
          );
        }),
      )
      .catch((err: unknown) => console.error("[score] startup rescore failed:", err));

    async function repairStartupScores() {
      const trackedRowsAdded = backfillMissingTrackedRows();
      const positioned = fixStoredPositions();
      const rescored = await checkScoreBackfill();
      let repaired = 0;
      const version = app.getVersion();
      const due = repairDue(getSetting("score_repair_stamp"), version, Date.now());
      if (rescored || due || trackedRowsAdded > 0) {
        if (!rescored) ({ repaired } = await repairDerivedScores());
        setSetting("score_repair_stamp", repairStamp(version, Date.now()));
      }
      runScoreBackfillIfNeeded();
      if (rescored || repaired > 0 || trackedRowsAdded > 0 || positioned > 0) {
        if (rescored) console.log("[score] formula changed, stored scores recomputed");
        invalidateDashboardCache();
        mainWindow?.webContents.send("lcu:games-updated");
      }
    }

    // Registered once, outside createWindow: ipcMain.handle throws if the same
    // channel is claimed twice, which a second createWindow would have done.
    registerIpcHandlers();
    registerDragonAssetProtocol();

    const win = createWindow();
    createTray();

    startPolling(win);
    startAccountWatcher();
    startBackupSchedule(leagueBusy);
    // One notice after the other
    void startReports(win)
      .then(() =>
        startPresence(win).catch(() =>
          console.warn("[startup] Could not initialize the status setting."),
        ),
      )
      .then(() => startLadder(win))
      .catch((err: unknown) => console.warn("[startup] reports or ranking failed to start:", err));
    runWhenLeagueIsIdle(() => {
      try {
        const result = reconcileAllParticipantNames();
        console.log(
          `[startup-reconcile] updated ${result.rows} participant names across ${result.accounts} accounts`,
        );
      } catch (err) {
        console.warn("[startup-reconcile] failed:", err);
      }
    }, 10_000);
  })
  .catch((err: unknown) => {
    // Anything thrown while starting up (before the window) would otherwise be an unhandled rejection
    reportFatal("Startup failed", err);
    app.quit();
  });

let finalFetchRunning = false;
app.on("before-quit", async (event) => {
  isQuitting = true;
  for (const timer of startupWork) clearTimeout(timer);
  startupWork.clear();
  if (finalFetchRunning) {
    event.preventDefault();
    return;
  }

  if (!didFinalFetch && isClientConnected() && !leagueBusy()) {
    event.preventDefault();
    didFinalFetch = true;
    finalFetchRunning = true;
    try {
      console.log("Fetching games before quit...");
      // Bounded: the LCU request has no timeout of its own, and a client that
      // stops answering would otherwise leave the app unable to exit at all.
      // Losing one last sync is a far better outcome than a process that has
      // to be killed.
      await Promise.race([
        fetchNewGames(mainWindow),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("timed out")), FINAL_FETCH_TIMEOUT_MS),
        ),
      ]);
    } catch (err) {
      console.log("Final fetch on quit failed:", err);
    }
    finalFetchRunning = false;
    stopPolling();
    app.quit();
  } else {
    stopPolling();
  }
});

// Runs after before-quit has settled, so the final fetch has already written
// whatever it found by the time the database closes.
app.on("will-quit", () => {
  stopAccountWatcher();
  stopBackupSchedule();
  // The augment icon cache batches its writes; flush the pending batch so a
  // resolved icon does not have to be re-resolved next launch.
  // (augmentIconFlushTimer is a no-op if there is nothing pending.)
  flushAugmentIconCache();
  optimizeDatabase();
  closeDatabase();
});

// Registering this at all is what keeps the app alive once the window closes —
// the default behaviour is to quit. Closing the window means minimise to tray;
// leaving for good goes through the tray's Quit. The empty body is the point,
// and it applies on every platform, so there is no darwin check to make.
app.on("window-all-closed", () => {});

app.on("activate", () => {
  if (mainWindow === null) {
    createWindow();
  } else {
    mainWindow.show();
  }
});
