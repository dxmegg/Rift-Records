import { ipcMain, BrowserWindow, dialog, app, shell, clipboard, ClipboardItem } from "electron";
import { read } from "./read-client";
import { registerPresenceIpc } from "./presence";
import { hasMatchPngBorder, MATCH_PNG_BORDER, type MatchPngCapture } from "../shared/match-png";
import { getMatchAnnotations, getMatchTags, saveMatchAnnotations } from "./db/match-annotations";
import { deletePersonalGoal, savePersonalGoal } from "./db/personal-goals";
import fs from "fs";
import path from "path";
import * as db from "./db";
import * as lcu from "./lcu";
import { openClip } from "./lcu/local-files";
import * as dragon from "./dragon";
import { completedItemIds, coreItemIds, tierItemIds } from "../shared/tiers";
import * as updater from "./updater";
import * as backup from "./backup";
import * as dataDownload from "./data-download";
import { attachJobsWindow, jobs, setOutsideWriter, writeBlocker } from "./jobs";
import { currentTransfer, isBusy, onBusyChange, setTransfer, tracked } from "./activity";
import {
  checkSteps,
  preflightBlocks,
  checkTargetFilter,
  type DataDownloadOptions,
  type TargetFilter,
} from "../shared/data-download";
import { backupFirst } from "./backup-choice";
import { confirm, registerConfirmIpc } from "./confirm";
import type { ConfirmOptions } from "../shared/confirm";
import type {
  AccountComparisonFilter,
  MatchFilters,
  MatchHistoryRefresh,
  OwnedBuildComparisonFilter,
  PatchComparisonFilter,
} from "../shared/api";
import { isStoredPatch } from "../shared/version";
import { cacheDragonAsset } from "./dragon-assets";
import { getBackupDir, getDataDir, getDbDir } from "./paths";
import { databaseFacts, getDiagnostics } from "./diagnostics";
import { sendReport } from "./report";
import { lastCoverage, runCoverageJob, runScanJob } from "./scan-job";
import { compactState, lastMeasure, measureDatabase, setCompactPending } from "./maintenance";
import { browseTable, countTableRows, tableSchema } from "./db/table-browser";
import { planForGame, planFromLastScan, runRepairPlanJob, runRepairTool } from "./repair-job";
import { notifyGamesUpdated } from "./lcu/backfill";
import { compareBackup, verifyBackup } from "./backup-check";
import { refreshAccountData } from "./account-data-job";
import { refreshStaticData, staticDataState } from "./static-data-job";
import { deleteGame, deleteGamePreview, storedGameRaw } from "./db/matches";
import { anonymizeRaw } from "../shared/anonymize-raw";
import { REPAIR_TOOLS } from "../shared/repairs";
import { getLogsDir } from "./logger";
import { changeBackupFolder, changeDbFolder, getStorageInfo } from "./storage";
import { openExternalUrl, requireRenderer } from "./security";
import { applyAutoStart, isAutoStartSupported } from "./autostart";
import {
  fetchLadderRecords,
  fetchLeaderboard,
  ladderAvailable,
  sendPendingLadderGames,
  setLadderEnabled,
} from "./ladder";
import type { LadderMode, LadderPeriod } from "../shared/ladder";
import { dbg } from "../shared/debug";
import type { BrowseQuery } from "../shared/table-browser";
import { invalidateDashboardCache } from "./db/dashboard-cache";
import { invalidateAllCaches } from "./db/cache";
import type {
  DeathSummaryFilter,
  GameDeleteResult,
  RepairRunResult,
  AccountRefreshResult,
  HomeAccountFilter,
  HomeTimePeriod,
  TeammatePick,
  TrendsRange,
} from "../shared/api";

// The settings table doubles as internal bookkeeping — sgp_host, the
// per-account backfill_complete_* flags, score_formula_version — none of which
// the renderer has any business reading or rewriting. Only the keys backing the
// Settings page are exposed.
const RENDERER_SETTINGS = new Set([
  "auto_start",
  "report_enabled",
  "ladder_enabled",
  "minimize_to_tray",
  "hidden_queues",
  "hidden_accounts",
  "hide_remakes",
  "auto_backup",
  "auto_update",
  "update_attempted",
  "remember_filters",
  "restore_scroll",
  "riot_game_name",
  "riot_tag_line",
  "riot_platform",
  "active_account",
  "active_mode",
  "show_all_mode",
  "profile_splash",
  "appearance_motion",
  "appearance_art",
  "appearance_brightness",
  "appearance_accent",
  "appearance_density",
  "appearance_scale",
  "appearance_theme",
]);

// Registered once for the lifetime of the app — ipcMain.handle throws on a
// second registration for the same channel. Anything needing a window resolves
// it from the sender rather than closing over one, so a window that is replaced
// doesn't leave handlers pointing at a destroyed instance.
function senderWindow(event: { sender: Electron.WebContents }): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender);
}

// Start and Continue end the same way: nothing else writing, the backup question, then the run
async function startDownloadAfterBackup(
  event: Electron.IpcMainInvokeEvent,
  options: DataDownloadOptions,
) {
  const by = writeBlocker();
  if (by) return { started: false as const, reason: "already-running" as const, by };
  const win = senderWindow(event);
  if (!(await askBackupFirst(win, "downloading match data", "pre-download", true))) {
    return { started: false as const, reason: "cancelled" as const };
  }
  const started = dataDownload.startDataDownload(options, win);
  return started.started
    ? { started: true as const }
    : { started: false as const, reason: "already-running" as const, by: started.by };
}

// Download options as the window sent them: null when anything is malformed
function downloadOptions(raw: unknown): DataDownloadOptions | null {
  const options = raw as Partial<DataDownloadOptions> | null;
  if (
    !options ||
    typeof options.source !== "string" ||
    typeof options.mode !== "string" ||
    !["current", "picked", "all"].includes(String(options.scope)) ||
    (options.puuids !== undefined &&
      !(Array.isArray(options.puuids) && options.puuids.every((p) => typeof p === "string")))
  ) {
    return null;
  }
  let filter: TargetFilter | undefined;
  if (options.filter !== undefined) {
    const valid = checkTargetFilter(options.filter);
    if (!valid) return null;
    // An empty filter means all games
    if (Object.keys(valid).length > 0) filter = valid;
  }
  if (options.steps === undefined) return { ...(options as DataDownloadOptions), filter };
  const steps = checkSteps(options.steps);
  if (!steps) return null;
  // The first step stands for the run where one source is expected
  return { ...(options as DataDownloadOptions), ...steps[0], steps, filter };
}

// Offers a snapshot before an operation that overwrites or removes data. False means don't do it.
// mayContinue: whether the user may go ahead anyway when the snapshot fails.
// While something else writes, nothing is offered: a mid-write snapshot would replace the good one.
async function askBackupFirst(
  win: BrowserWindow | null,
  action: string,
  reason: backup.BackupReason,
  mayContinue: boolean,
): Promise<boolean> {
  const box = (options: ConfirmOptions) => confirm(win, options);
  const busy = writeBlocker();
  if (busy) {
    await box({
      tone: "warning",
      message: `Not available while ${busy} is running`,
      detail: "Nothing was changed and no backup was taken. Try again when it finishes.",
      buttons: ["OK"],
      defaultId: 0,
      cancelId: 0,
    });
    return false;
  }
  return backupFirst(
    async () => {
      const response = await box({
        tone: "question",
        message: `Back up the database before ${action}?`,
        detail: "The new backup replaces the previous manual one.",
        buttons: ["Back up first", "Continue without backup", "Cancel"],
        defaultId: 0,
        cancelId: 2,
      });
      return (["backup", "skip", "cancel"] as const)[response];
    },
    async () => {
      // A writer may have started while the question was open
      const by = writeBlocker();
      if (by) throw new Error(`${by} is running`);
      return backup.createBackup(reason);
    },
    async (error) => {
      if (!mayContinue) throw new Error(`Backup failed, nothing was changed: ${error}`);
      const response = await box({
        tone: "warning",
        message: "The backup failed. Continue without it?",
        detail: error,
        buttons: ["Continue anyway", "Cancel"],
        defaultId: 1,
        cancelId: 1,
      });
      return response === 0;
    },
  );
}

function assertQueueFilter(queue: number | number[] | undefined) {
  if (queue === undefined) return;
  const values = Array.isArray(queue) ? queue : [queue];
  if (!values.every((id) => typeof id === "number" && Number.isFinite(id))) {
    throw new TypeError("queue must be a finite number, an array of finite numbers, or undefined");
  }
}

export function registerIpcHandlers() {
  registerPresenceIpc();
  registerConfirmIpc();
  ipcMain.handle("db:match-summary", (_event, filters?: MatchFilters) =>
    read("getMatchSummary", filters, filters?.timePeriod),
  );
  ipcMain.handle(
    "db:match-history",
    (
      event,
      limit: number,
      offset: number,
      filters?: MatchFilters,
      refresh?: MatchHistoryRefresh,
    ) => {
      requireRenderer(event);
      const wholeStatsHistory = limit === -1 && filters?.statsOnly === true && offset === 0;
      if (
        (!wholeStatsHistory && (!Number.isSafeInteger(limit) || limit < 1 || limit > 500)) ||
        !Number.isSafeInteger(offset) ||
        offset < 0
      ) {
        throw new TypeError("Invalid match history page.");
      }
      if (refresh !== undefined) {
        const validIds = (ids: unknown) =>
          Array.isArray(ids) && ids.every((id) => Number.isSafeInteger(id) && id > 0);
        if (
          offset !== 0 ||
          wholeStatsHistory ||
          !validIds(refresh?.known) ||
          !validIds(refresh?.changed)
        ) {
          throw new TypeError("Invalid match history refresh.");
        }
      }
      return read("getMatchHistory", limit, offset, filters, filters?.timePeriod, refresh);
    },
  );

  ipcMain.handle(
    "db:match-filters",
    (
      _event,
      filters?: { championId?: number; patch?: string; queue?: number; account?: string },
    ) => {
      return read("getMatchFilterOptions", filters);
    },
  );

  // Unlike the queue list in db:match-filters, this one ignores the hidden
  // queues — it backs the switches that decide which queues are hidden.
  ipcMain.handle("db:stored-queues", () => {
    return read("getStoredQueues");
  });

  ipcMain.handle("db:match-detail", (event, gameId: number, account?: string) => {
    requireRenderer(event);
    if (!Number.isSafeInteger(gameId) || (account !== undefined && typeof account !== "string")) {
      throw new TypeError("Invalid match details request.");
    }
    return read("getMatchDetail", gameId, account);
  });

  ipcMain.handle("files:open-clip", (_event, gameId: number, name: string) =>
    openClip(Number(gameId), name),
  );

  ipcMain.handle("db:timeline-get", (event, gameId: number) => {
    requireRenderer(event);
    if (!Number.isSafeInteger(gameId)) throw new TypeError("Invalid match ID.");
    return read("getTimeline", gameId);
  });

  ipcMain.handle("db:toggle-favorite", (event, gameId: number) => {
    const favorite = db.toggleFavorite(gameId);
    invalidateDashboardCache();
    senderWindow(event)?.webContents.send("lcu:games-updated", { added: [], changed: [gameId] });
    return favorite;
  });

  ipcMain.handle("db:match-annotations", (_event, gameId: number) => getMatchAnnotations(gameId));
  ipcMain.handle("db:match-tags", () => getMatchTags());
  ipcMain.handle("db:save-match-annotations", (event, gameId: number, input: unknown) => {
    const transfer = currentTransfer();
    if (transfer) throw new Error(`Notes and tags cannot be changed while ${transfer} is running.`);
    const annotations = saveMatchAnnotations(gameId, input);
    invalidateDashboardCache();
    senderWindow(event)?.webContents.send("lcu:games-updated", { added: [], changed: [gameId] });
    return annotations;
  });
  ipcMain.handle("db:personal-goals", () => read("getPersonalGoals"));
  ipcMain.handle("db:update-personal-goal", (_event, id: unknown, input: unknown) => {
    const by = writeBlocker();
    if (by) throw new Error(`Goals cannot be changed while ${by} is running.`);
    if (input === null) deletePersonalGoal(id);
    else savePersonalGoal(id, input);
  });

  ipcMain.handle(
    "db:champion-stats",
    (
      _event,
      patch?: string,
      queue?: number,
      account?: string,
      timePeriod?: HomeTimePeriod,
      position?: string,
    ) => {
      return read("getChampionStatsAll", patch, queue, account, timePeriod, position);
    },
  );

  ipcMain.handle(
    "db:activity-heatmap",
    (_event, account?: string, timePeriod?: "24h" | "7d" | "30d" | "full", queue?: number) => {
      return read("getActivityHeatmap", account, timePeriod, queue);
    },
  );

  ipcMain.handle(
    "db:champion-detail-stats",
    (
      _event,
      championId: number | null,
      patch?: string,
      queue?: number,
      account?: string,
      timePeriod?: HomeTimePeriod,
      position?: string,
    ) => {
      return read(
        "getChampionDetailStats",
        championId,
        patch,
        queue,
        account,
        timePeriod,
        position,
      );
    },
  );

  ipcMain.handle(
    "db:champion-skill-orders",
    (_event, championId: number, patch?: string, queue?: number, account?: string) => {
      return read("getChampionSkillOrders", championId, patch, queue, account);
    },
  );

  ipcMain.handle(
    "db:champion-records",
    (
      _event,
      championId: number | null,
      patch?: string,
      queue?: number,
      account?: string,
      timePeriod?: HomeTimePeriod,
      position?: string,
    ) => {
      return read("getChampionRecords", championId, patch, queue, account, timePeriod, position);
    },
  );

  ipcMain.handle(
    "db:champion-queue-stats",
    (
      _event,
      championId: number | null,
      account?: string,
      queue?: number,
      patch?: string,
      timePeriod?: HomeTimePeriod,
      position?: string,
    ) => {
      return read("getChampionQueueStats", championId, account, queue, patch, timePeriod, position);
    },
  );

  ipcMain.handle(
    "db:champion-role-stats",
    (
      _event,
      championId: number | null,
      patch?: string,
      queue?: number,
      account?: string,
      timePeriod?: HomeTimePeriod,
    ) => {
      return read("getChampionRoleStats", championId, patch, queue, account, timePeriod);
    },
  );

  ipcMain.handle(
    "db:champion-keystones",
    (
      _event,
      championId: number | null,
      account?: string,
      timePeriod?: HomeTimePeriod,
      queue?: number,
      patch?: string,
      position?: string,
    ) => {
      return read("getChampionKeystones", championId, account, timePeriod, queue, patch, position);
    },
  );

  ipcMain.handle(
    "db:champion-weekly-winrate",
    (
      _event,
      championId: number | null,
      account?: string,
      queue?: number,
      patch?: string,
      timePeriod?: HomeTimePeriod,
      position?: string,
    ) => {
      return read(
        "getChampionWeeklyWinRate",
        championId,
        account,
        queue,
        patch,
        timePeriod,
        position,
      );
    },
  );

  ipcMain.handle(
    "db:champion-matchup-list",
    (
      _event,
      championId: number | null,
      patch?: string,
      queue?: number,
      account?: string,
      timePeriod?: HomeTimePeriod,
      days?: number,
      position?: string,
    ) => {
      return read(
        "getChampionMatchupList",
        championId,
        patch,
        queue,
        account,
        timePeriod,
        days,
        position,
      );
    },
  );

  ipcMain.handle(
    "db:champion-ally-stats",
    (
      _event,
      championId: number | null,
      patch?: string,
      queue?: number,
      account?: string,
      timePeriod?: HomeTimePeriod,
      position?: string,
    ) => {
      return read("getChampionAllyStats", championId, patch, queue, account, timePeriod, position);
    },
  );

  ipcMain.handle("db:other-players-stats", (_event, queue?: number) =>
    read("getOtherPlayersStats", queue),
  );

  ipcMain.handle(
    "db:augment-stats",
    (
      _event,
      championId?: number,
      patch?: string,
      queue?: number,
      account?: string,
      timePeriod?: HomeTimePeriod,
      position?: string,
    ) => {
      return read("getAugmentStatsAll", championId, patch, queue, account, timePeriod, position);
    },
  );

  ipcMain.handle(
    "db:augment-detail",
    (
      _event,
      augmentId: number,
      patch?: string,
      queue?: number,
      account?: string,
      timePeriod?: HomeTimePeriod,
    ) => {
      return read("getAugmentDetail", augmentId, patch, queue, account, timePeriod);
    },
  );

  ipcMain.handle(
    "db:augment-stats-detailed",
    (_event, patch?: string, queue?: number, account?: string, timePeriod?: HomeTimePeriod) => {
      return read("getAugmentStatsWithChampions", patch, queue, account, timePeriod);
    },
  );

  ipcMain.handle(
    "db:dashboard",
    (
      _event,
      filters?: {
        championId?: number;
        patch?: string;
        queue?: number;
        account?: string;
        timePeriod?: "24h" | "7d" | "30d" | "full";
      },
    ) => {
      return read("getDashboardData", filters, filters?.timePeriod);
    },
  );

  ipcMain.handle(
    "db:home-dashboard",
    (
      _event,
      account: HomeAccountFilter,
      timePeriod: HomeTimePeriod,
      queue: number | number[] | undefined,
    ) => {
      if (account !== undefined && typeof account !== "string") {
        throw new TypeError("account must be a string or undefined");
      }
      if (!["24h", "7d", "30d", "full"].includes(timePeriod)) {
        throw new TypeError("timePeriod must be 24h, 7d, 30d, or full");
      }
      assertQueueFilter(queue);
      return read("getHomeDashboard", account, timePeriod, queue);
    },
  );
  ipcMain.handle(
    "db:home-match-list",
    (_event, account: HomeAccountFilter, queue: number | number[] | undefined, limit: number) => {
      if (account !== undefined && typeof account !== "string") {
        throw new TypeError("account must be a string or undefined");
      }
      assertQueueFilter(queue);
      if (!Number.isInteger(limit) || limit < 1) {
        throw new RangeError("limit must be a positive integer");
      }
      return read("getMatchHistory", limit, 0, { account, queue, lean: true });
    },
  );

  ipcMain.handle("db:last-game", (_event, account: string, queue?: number, versus?: string) => {
    if (typeof account !== "string") throw new TypeError("account must be a string");
    assertQueueFilter(queue);
    if (versus !== undefined && versus !== "everyone" && versus !== "mine")
      throw new TypeError("versus must be everyone or mine");
    return read("getLastGame", account, queue, versus);
  });

  ipcMain.handle(
    "db:champion-match-history",
    (
      _event,
      championId: number | null,
      limit: number,
      offset: number,
      patch?: string,
      queue?: number,
      account?: string,
      timePeriod?: HomeTimePeriod,
      position?: string,
    ) => {
      return read(
        "getChampionMatchHistory",
        championId,
        limit,
        offset,
        patch,
        queue,
        account,
        timePeriod,
        position,
      );
    },
  );

  ipcMain.handle("lcu:refresh", async (event) => {
    // Return errors as data instead of throwing, so the renderer gets a clean
    // message rather than Electron's "Error invoking remote method" wrapper
    const win = senderWindow(event);
    const error = await lcu.pollTick(win!);
    if (error) return { error };
    invalidateDashboardCache();
    win?.webContents.send("lcu:games-updated");
    return { newGames: 0, totalGames: 0 };
  });

  ipcMain.handle("data-download:start", async (event, raw: unknown) => {
    const checked = downloadOptions(raw);
    if (!checked) return { started: false, reason: "unsupported" as const };
    const refusal = dataDownload.checkDataDownload(checked);
    if (refusal) return { started: false, reason: refusal };
    return startDownloadAfterBackup(event, checked);
  });

  // The stopped run's rest: its options never leave the main process, so the checks run here
  ipcMain.handle("data-download:continue", async (event) => {
    const options = dataDownload.continuePoint();
    if (!options) return { started: false as const, reason: "cannot-continue" as const };
    const checks = await dataDownload.runPreflight(options);
    if (preflightBlocks(checks))
      return { started: false as const, reason: "blocked" as const, checks };
    return startDownloadAfterBackup(event, options);
  });

  ipcMain.handle("data-download:state", () => dataDownload.getDataDownloadState());

  // Both only read: the checks before a start, and what the run would work through
  ipcMain.handle("data-download:preflight", async (_event, raw: unknown) => {
    const options = downloadOptions(raw);
    if (!options || dataDownload.checkDataDownload(options)) return [];
    return dataDownload.runPreflight(options);
  });
  ipcMain.handle("data-download:plan", async (_event, raw: unknown) => {
    const options = downloadOptions(raw);
    if (!options) return { error: "The download options are not valid." };
    const refusal = dataDownload.checkDataDownload(options);
    if (refusal === "unsupported") return { error: "A source cannot run in that mode." };
    if (refusal) return { error: "New games can only be narrowed by game id." };
    try {
      return await dataDownload.planDataDownload(options);
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle("data-download:smart-plan", async (event, raw: unknown) => {
    const options = downloadOptions(raw);
    if (!options) return { error: "The download options are not valid." };
    try {
      return await dataDownload.planSmartFill(options, (text) => {
        if (!event.sender.isDestroyed())
          event.sender.send("data-download:smart-plan-progress", text);
      });
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  });

  setOutsideWriter(() => {
    if (lcu.isBackfillRunning()) return "Match history backfill";
    // Mid-fetch it would store games again after a delete, or have an import mark them
    if (lcu.isSyncing()) return "League sync";
    return currentTransfer();
  });

  ipcMain.handle("jobs:state", (event) => {
    attachJobsWindow(senderWindow(event));
    return jobs.state();
  });

  for (const [channel, act] of [
    ["jobs:stop", jobs.stop],
    ["jobs:pause", jobs.pause],
    ["jobs:resume", jobs.resume],
  ] as const) {
    ipcMain.handle(channel, (_event, id: unknown) => {
      if (typeof id === "string") act(id);
    });
  }

  ipcMain.handle("lcu:cancel-backfill", () => {
    lcu.cancelBackfill();
  });

  ipcMain.handle("lcu:backfill-running", () => {
    return lcu.isBackfillRunning();
  });

  ipcMain.handle("app:busy", () => isBusy());
  onBusyChange((busy) => {
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send("app:busy", busy);
  });

  ipcMain.handle("lcu:status", () => {
    return lcu.getStatus();
  });

  ipcMain.handle("lcu:live-full", () => lcu.fetchLiveFull(true));

  ipcMain.handle("lcu:live-history", (_event, hydratedGameId?: number) =>
    lcu.getLiveHistory(hydratedGameId),
  );

  ipcMain.handle("lcu:live-session", async () => {
    return lcu.fetchLiveSessionData();
  });

  ipcMain.handle("stats:records", (_event, filters?: Parameters<typeof db.getStatRecords>[0]) =>
    db.getStatRecords(filters),
  );

  ipcMain.handle("stats:game-peaks", (event, gameId: number) => {
    requireRenderer(event);
    if (!Number.isSafeInteger(gameId)) throw new TypeError("Invalid match ID.");
    return read("getGameStatPeaks", gameId);
  });

  ipcMain.handle("stats:post-game", () => db.getRecentPostGameData());
  ipcMain.handle("stats:game-live", (event, gameId: number) => {
    requireRenderer(event);
    if (!Number.isSafeInteger(gameId)) throw new TypeError("Invalid match ID.");
    return read("getLiveGameData", gameId);
  });

  ipcMain.handle("lcu:current-puuid", async () => {
    if (!lcu.isClientConnected()) {
      return null;
    }

    try {
      const summoner = await lcu.getCurrentSummoner();
      return summoner.puuid || null;
    } catch (err) {
      console.warn("[lcu] current puuid unavailable:", err);
      return null;
    }
  });

  ipcMain.handle("lcu:current-summoner-icon", async () => {
    try {
      const summoner = await lcu.getCurrentSummoner();
      return typeof summoner?.profileIconId === "number" && summoner.profileIconId > 0
        ? summoner.profileIconId
        : null;
    } catch (err) {
      console.warn("[lcu] currentSummonerProfileIcon failed:", err);
      return null;
    }
  });

  ipcMain.handle("lcu:current-summoner", async () => {
    const result = await lcu.getCurrentSummoner();
    void lcu.collectAndSaveSnapshot().catch((err) => {
      console.warn("[lcu-watcher] explicit summoner snapshot failed:", err);
    });
    return result;
  });

  ipcMain.handle("lcu:champion-mastery", (_event, championId: number) =>
    lcu.getChampionMastery(Number(championId)),
  );

  ipcMain.handle("lcu:profile-extras", async () => {
    const result = await lcu.getProfileExtras();
    void lcu.collectAndSaveSnapshot().catch((err) => {
      console.warn("[lcu-watcher] explicit extras snapshot failed:", err);
    });
    return result;
  });

  ipcMain.handle("dragon:champions", async () => {
    await dragon.waitForChampionData();
    return dragon.getChampionData();
  });

  ipcMain.handle("dragon:queue-names", () => dragon.loadQueueNames());

  ipcMain.handle("dragon:version", async () => {
    await dragon.waitForChampionData();
    return dragon.getChampionDataVersion();
  });

  ipcMain.handle("dragon:augments", async (_event, patch?: string) => {
    try {
      return await dragon.loadAugmentData(patch);
    } catch {
      return {};
    }
  });

  ipcMain.handle("dragon:augment-icon", async (_event, id: number, patch?: string) => {
    try {
      return await dragon.resolveAugmentIcon(id, patch);
    } catch {
      return null;
    }
  });

  ipcMain.handle("dragon:asset-cache", (_event, remoteUrl: string) => cacheDragonAsset(remoteUrl));

  const loadStatsItems = async (patch?: string) => {
    try {
      const items = await dragon.loadItemData(patch);
      // A patch's own data already holds what that patch had
      return patch ? items : await dragon.withRemovedItems(items, await read("listUsedItemIds"));
    } catch {
      return {};
    }
  };
  ipcMain.handle("dragon:items", (_event, patch?: string) => loadStatsItems(patch));

  ipcMain.handle("dragon:summoner-spells", async () => {
    try {
      return await dragon.loadSummonerSpellData();
    } catch {
      return {};
    }
  });
  ipcMain.handle("db:kill-map", (_event, filter: DeathSummaryFilter) => read("getKillMap", filter));
  ipcMain.handle("db:death-summary", async (event, filter: DeathSummaryFilter) => {
    await db.fillTimelineDeaths((done, total) => {
      if (!event.sender.isDestroyed()) event.sender.send("db:death-progress", { done, total });
    });
    return read("getDeathSummary", filter);
  });
  ipcMain.handle("dragon:champion-abilities", async (_event, championIds: number[]) => {
    const ids = championIds.filter((id) => Number.isSafeInteger(id) && id > 0).slice(0, 20);
    // A champion that cannot be fetched is left out; the view then shows the ability letter
    const loaded = await Promise.allSettled(ids.map((id) => dragon.loadChampionAbilities(id)));
    return Object.fromEntries(
      loaded.flatMap((r, i) => (r.status === "fulfilled" ? [[ids[i], r.value]] : [])),
    );
  });
  ipcMain.handle("dragon:champion-skins", async (_event, championId: number) => {
    if (!Number.isSafeInteger(championId) || championId <= 0) return [];
    return dragon.loadChampionSkins(championId);
  });
  ipcMain.handle("dragon:runes", async () => {
    try {
      return await dragon.loadRuneData();
    } catch {
      return {};
    }
  });
  ipcMain.handle("dragon:rune-trees", async () => {
    try {
      return await dragon.loadRuneTreeLayout();
    } catch {
      return {};
    }
  });

  ipcMain.handle(
    "db:champion-item-stats",
    (_event, championId: number, patch?: string, queue?: number, account?: string) => {
      return read("getChampionItemStats", championId, patch, queue, account);
    },
  );

  ipcMain.handle("db:tier-list", (_event, queue: number, patch?: string) =>
    read("getTierList", queue, patch),
  );
  ipcMain.handle("db:augment-tier-list", (_event, queue: number, patch?: string) =>
    read("getAugmentTierList", queue, patch),
  );
  ipcMain.handle("db:rune-tier-list", (_event, queue: number, patch?: string) =>
    read("getRuneTierList", queue, patch),
  );
  ipcMain.handle("db:item-tier-list", async (_event, queue: number, patch?: string) => {
    const ranked = tierItemIds(await dragon.loadItemData(patch));
    // Without item data the list would read as empty; fail so the page offers a retry
    if (Object.keys(ranked).length === 0) throw new Error("Item data is unavailable");
    return read("getItemTierList", queue, ranked, patch);
  });
  ipcMain.handle(
    "db:champion-meta",
    async (_event, championId: number, queue: number, patch?: string) => {
      const completed = completedItemIds(await dragon.loadItemData(patch));
      // Without item data every build would read as empty; fail so the page offers a retry
      if (Object.keys(completed).length === 0) throw new Error("Item data is unavailable");
      return read("getChampionMeta", championId, queue, completed, patch);
    },
  );
  ipcMain.handle(
    "db:champion-builds",
    async (_event, championId: number, queue: number, patch?: string) => {
      const items = await dragon.loadItemData(patch);
      const completed = completedItemIds(items);
      if (Object.keys(completed).length === 0) throw new Error("Item data is unavailable");
      return read("getChampionBuilds", championId, queue, completed, coreItemIds(items), patch);
    },
  );
  ipcMain.handle(
    "db:owned-build-comparison",
    async (_event, filters: OwnedBuildComparisonFilter) => {
      if (!isStoredPatch(filters?.patch)) throw new Error("Choose a patch.");
      const items = await dragon.loadItemData(filters.patch, true);
      const completed = completedItemIds(items);
      if (!Object.keys(completed).length) throw new Error("Item data is unavailable");
      const catalog = Object.fromEntries(
        Object.entries(items).map(([id, item]) => [
          id,
          { name: item.name, completedId: completed[Number(id)] },
        ]),
      );
      return read("getOwnedBuildComparison", filters, catalog);
    },
  );

  ipcMain.handle(
    "db:teammate-stats",
    (
      _event,
      queue?: number,
      relation?: "friends" | "enemies",
      timePeriod?: HomeTimePeriod,
      account?: string,
      pick?: TeammatePick,
    ) => {
      return read("getTeammateStats", queue, relation, timePeriod, account, pick);
    },
  );

  ipcMain.handle(
    "db:score-parts",
    (_event, gameId: number, participantId?: number, account?: string) => {
      if (!Number.isInteger(gameId)) throw new TypeError("gameId must be an integer");
      if (participantId !== undefined && !Number.isInteger(participantId))
        throw new TypeError("participantId must be an integer");
      if (account !== undefined && typeof account !== "string")
        throw new TypeError("account must be a string");
      return read("getScoreParts", gameId, participantId, account);
    },
  );

  ipcMain.handle(
    "db:teammate-group",
    (_event, id: string, queue?: number, timePeriod?: HomeTimePeriod, account?: string) =>
      read("getTeammateGroup", id, queue, timePeriod, account),
  );
  ipcMain.handle(
    "db:friend-impact",
    (_event, key: string, queue?: number, timePeriod?: HomeTimePeriod, account?: string) =>
      read("getFriendImpact", key, queue, timePeriod, account),
  );
  ipcMain.handle(
    "db:teammate-groups",
    (_event, queue?: number, timePeriod?: HomeTimePeriod, account?: string) =>
      read("getTeammateGroups", queue, timePeriod, account),
  );

  ipcMain.handle("db:score-spread", (_event, queue: number, champion: number, puuid?: string) => {
    if (puuid !== undefined && typeof puuid !== "string")
      throw new TypeError("puuid must be a string");
    return read("getScoreSpread", queue, champion, puuid);
  });

  ipcMain.handle("db:match-insights", (_event, queue?: number, account?: string, days?: number) =>
    read("getMatchInsights", queue, account, days),
  );

  ipcMain.handle(
    "db:get-teammate-champions",
    (
      _event,
      queue?: number,
      relation?: "friends" | "enemies",
      timePeriod?: HomeTimePeriod,
      account?: string,
    ) => {
      return read("getTeammateChampions", queue, relation, timePeriod, account);
    },
  );

  ipcMain.handle(
    "db:teammate-detail",
    async (
      _event,
      key: string,
      queue?: number,
      relation?: "friends" | "enemies",
      timePeriod?: HomeTimePeriod,
      account?: string,
    ) => {
      // Teammate scores are computed on the fly and need champion classes
      await dragon.waitForChampionData();
      return db.getTeammateDetail(key, queue, relation, timePeriod, account);
    },
  );
  ipcMain.handle(
    "db:owned-item-stats",
    async (
      _event,
      patch?: string,
      queue?: number,
      account?: string,
      timePeriod?: HomeTimePeriod,
    ) => {
      const byName = new Map<string, number>();
      const itemGroups: Record<number, number> = {};
      for (const [key, { name }] of Object.entries(await loadStatsItems(patch))) {
        if (!name) continue;
        const id = Number(key);
        const first = byName.get(name);
        if (first === undefined) byName.set(name, id);
        else itemGroups[id] = first;
      }
      return read("getOwnedItemStats", patch, queue, account, timePeriod, itemGroups);
    },
  );
  ipcMain.handle(
    "db:owned-rune-pages",
    (_event, queue?: number, patch?: string, account?: string) => {
      return read("getOwnedRunePages", queue, patch, account);
    },
  );
  ipcMain.handle("db:rune-history", (_event, queue?: number, patch?: string, account?: string) =>
    read("getRuneHistory", queue, patch, account),
  );
  ipcMain.handle(
    "db:owned-item-detail",
    (
      _event,
      itemIds: number[],
      patch?: string,
      queue?: number,
      account?: string,
      timePeriod?: HomeTimePeriod,
    ) => {
      return read("getOwnedItemDetail", itemIds, patch, queue, account, timePeriod);
    },
  );

  ipcMain.handle(
    "db:trends",
    (_event, queue?: number, account?: string, timePeriod?: TrendsRange, patch?: string) => {
      return read("getTrendsData", queue, account, timePeriod, patch);
    },
  );

  ipcMain.handle(
    "db:trends-augments",
    (_event, queue?: number, account?: string, timePeriod?: TrendsRange) => {
      return read("getTrendsAugments", queue, account, timePeriod);
    },
  );
  ipcMain.handle("db:patch-comparison", (_event, filters: PatchComparisonFilter) =>
    read("getPatchComparison", filters),
  );
  ipcMain.handle("db:patch-comparison-patches", (_event, account: string, queue?: number) =>
    read("getPatchComparisonPatches", account, queue),
  );
  ipcMain.handle("db:account-comparison", (_event, filters: AccountComparisonFilter) =>
    read("getAccountComparison", filters),
  );

  ipcMain.handle("db:recap-games", (_event, queue?: number, account?: string) => {
    return read("getRecapGames", queue, account);
  });

  ipcMain.handle("db:records", (_event, queue?: number, account?: string) => {
    return read("getRecords", queue, account);
  });

  ipcMain.handle(
    "db:global-champion-detail",
    (
      _event,
      championId: number | null,
      patch?: string,
      queue?: number,
      account?: string,
      timePeriod?: HomeTimePeriod,
      position?: string,
    ) => {
      return read(
        "getGlobalChampionDetail",
        championId,
        patch,
        queue,
        account,
        timePeriod,
        position,
      );
    },
  );

  ipcMain.handle("db:all-summoner-puuids", () => {
    return db.getAllPuuids();
  });

  ipcMain.handle(
    "db:list-accounts",
    (_event, scope?: { queue?: number | number[]; timePeriod?: HomeTimePeriod }) => {
      return db.listAccountsWithData(scope);
    },
  );

  ipcMain.handle("db:get-account-snapshot", (_event, puuid: string) => {
    return db.getAccountSnapshot(puuid);
  });

  ipcMain.handle("db:saved-summoners", () => {
    return db.listSavedSummoners();
  });

  ipcMain.handle("db:delete-summoner", async (event, puuid: string) => {
    const blocked = (by: string) => ({
      cancelled: true as const,
      error: `Delete is unavailable while ${by} is running`,
    });
    const before = writeBlocker();
    if (before) return blocked(before);
    const go = await askBackupFirst(
      senderWindow(event),
      "deleting this account",
      "pre-delete",
      false,
    );
    if (!go) return { cancelled: true as const };
    // A writer may have started while the question was open
    const by = writeBlocker();
    if (by) return blocked(by);
    const result = db.deleteSavedSummoner(puuid);
    invalidateAllCaches();
    senderWindow(event)?.webContents.send("lcu:games-updated");
    return result;
  });

  ipcMain.handle("db:profile", () => {
    return db.getProfile();
  });

  // Settings
  ipcMain.handle("settings:startup", (event, keys: unknown) => {
    requireRenderer(event);
    if (
      !Array.isArray(keys) ||
      keys.length > RENDERER_SETTINGS.size ||
      !keys.every((key): key is string => typeof key === "string" && RENDERER_SETTINGS.has(key))
    ) {
      throw new TypeError("Invalid startup settings.");
    }
    return keys.map((key) => db.getSetting(key));
  });

  ipcMain.handle("settings:get", (event, key: string) => {
    requireRenderer(event);
    if (!RENDERER_SETTINGS.has(key)) return null;
    return db.getSetting(key);
  });

  ipcMain.handle("settings:set", (event, key: string, value: string) => {
    requireRenderer(event);
    if (typeof value !== "string") throw new TypeError("Invalid setting value.");
    if (!RENDERER_SETTINGS.has(key)) {
      console.warn("Refused to write non-renderer setting:", key);
      return;
    }
    // Turning the ranking on also marks from when games are sent
    if (key === "ladder_enabled") {
      setLadderEnabled(value === "true");
      void sendPendingLadderGames();
      return;
    }
    db.setSetting(key, value);

    // The one setting with a home outside the database: the login item has to be
    // rewritten to match, and only this handler knows the answer just changed.
    if (key === "auto_start") applyAutoStart(value === "true");
    // These decide which games every cached stat counts
    if (["active_account", "hidden_queues", "hide_remakes", "hidden_accounts"].includes(key)) {
      invalidateDashboardCache();
    }
    // The account list in the top bar has to drop or regain the account right away
    if (key === "hidden_accounts")
      senderWindow(event)?.webContents.send("lcu:games-updated", { added: [] });
  });
  ipcMain.handle("dbg:get", () => {
    const enabled = db.getSetting("debug_enabled") === "true";
    dbg.setEnabled(enabled);
    return enabled;
  });

  // Auto-start registers the app by its own path, which an unpackaged run does
  // not have — the Settings page reads this to say so rather than offering a
  // switch that would quietly do nothing.
  ipcMain.handle("autostart:supported", () => isAutoStartSupported());
  ipcMain.handle("ladder:available", () => ladderAvailable());
  const checkLadderQuery = (period: LadderPeriod, mode: LadderMode) => {
    if (!["all", "30d", "7d"].includes(period) || !["mayhem", "aram"].includes(mode)) {
      throw new Error("Unknown ranking period or mode");
    }
  };
  ipcMain.handle("ladder:leaderboard", (_event, period: LadderPeriod, mode: LadderMode) => {
    checkLadderQuery(period, mode);
    return fetchLeaderboard(period, mode);
  });
  ipcMain.handle("ladder:records", (_event, period: LadderPeriod, mode: LadderMode) => {
    checkLadderQuery(period, mode);
    return fetchLadderRecords(period, mode);
  });

  // Window controls (custom title bar). The maximize/unmaximize events that
  // pair with these are wired up in createWindow, where the window lives.
  // The items of the window's own right-click menu
  ipcMain.handle("edit-menu:run", (event, command: unknown) => {
    if (command === "cut" || command === "copy" || command === "paste" || command === "selectAll")
      event.sender[command]();
  });

  ipcMain.handle("window:minimize", (event) => {
    senderWindow(event)?.minimize();
  });

  ipcMain.handle("window:toggle-maximize", (event) => {
    const win = senderWindow(event);
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });

  ipcMain.handle("window:close", (event) => {
    senderWindow(event)?.close();
  });

  ipcMain.handle("window:is-maximized", (event) => {
    return senderWindow(event)?.isMaximized() ?? false;
  });

  // Version & updates
  ipcMain.handle("app:version", () => {
    return app.getVersion();
  });

  ipcMain.handle("app:check-update", () => {
    return updater.checkForUpdate();
  });

  ipcMain.handle("app:download-update", (event, assetUrl: string) => {
    const win = senderWindow(event);
    if (!win) return { success: false, error: "No window to report progress to" };
    return updater.downloadAndInstall(
      win,
      assetUrl,
      // Installing quits the app, so it waits for every writer, backup and export
      () => writeBlocker() ?? (isBusy() ? "a backup or export" : null),
    );
  });

  ipcMain.handle("app:cancel-download", (event) => {
    const win = senderWindow(event);
    return win ? updater.cancelDownload(win) : false;
  });

  ipcMain.handle("app:open-url", (_event, url: string) => {
    openExternalUrl(url);
  });

  // Data export/import
  ipcMain.handle("data:export", async (event) => {
    const by = writeBlocker();
    if (by) return { success: false, error: `Export is unavailable while ${by} is running` };
    const win = senderWindow(event);
    // Only Mayhem mode (also the default, when none is saved) narrows the file; every other mode exports all games
    const mayhemOnly = (db.getSetting("active_mode") ?? "mayhem") === "mayhem";
    const options = {
      title: mayhemOnly ? "Export Mayhem Games Only" : "Export All Games",
      defaultPath: `${mayhemOnly ? "mayhem" : "all"}-backup-${new Date().toISOString().slice(0, 10)}.json.gz`,
      filters: [{ name: "Rift Records backup", extensions: ["json.gz", "gz"] }],
    };
    // Parented to the window when there is one, so the dialog is modal
    const result = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { success: false };
    // Written beside the target and moved over it at the end, so a failed export
    // never replaces or deletes the backup the user chose to overwrite
    const partial = `${result.filePath}.part`;
    try {
      const exportResult = await tracked(
        db.writeExportTo(
          partial,
          (progress) => {
            if (win && !win.isDestroyed()) {
              win.webContents.send("data:export-progress", progress);
            }
          },
          mayhemOnly,
        ),
      );
      fs.renameSync(partial, result.filePath);
      return { success: true, path: result.filePath, ...exportResult };
    } catch (err: any) {
      // A partial file would still look like a backup, so don't leave one
      try {
        fs.rmSync(partial, { force: true });
      } catch {
        /* nothing more we can do */
      }
      return { success: false, error: `Export failed: ${err.message}` };
    }
  });

  ipcMain.handle("data:get-db-stats", () =>
    read("getDbStats", db.getDbPath(), getBackupDir(), path.join(getDataDir(), "dragon-images")),
  );

  ipcMain.handle(
    "db:achievement-totals",
    (_event, queue?: number, account?: string, without?: number) =>
      read("getAchievementTotals", queue, account, without),
  );

  ipcMain.handle("lcu:challenges", () => lcu.getChallenges());

  ipcMain.handle("data:import", async (event) => {
    // An import writes into every table, so it waits for any other writer
    const by = writeBlocker();
    if (by) return { success: false, error: `Import is unavailable while ${by} is running` };
    const win = senderWindow(event);
    const options = {
      title: "Import Games (all modes)",
      filters: [{ name: "Rift Records backup", extensions: ["json.gz", "gz", "json"] }],
      properties: ["openFile" as const],
    };
    const dialogResult = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    if (dialogResult.canceled || !dialogResult.filePaths[0]) return { success: false };
    // Anything can be chosen in that dialog, so unreadable files, malformed
    // JSON and well-formed JSON that isn't a backup all have to come back as
    // messages rather than as a thrown "Error invoking remote method".
    try {
      // Offered first: an import writes into every table, and this is the last
      // moment the database is known to be in the state the user chose it from.
      if (!(await askBackupFirst(win, "importing", "pre-import", true))) return { success: false };
      // The import ends by rescoring everything, which needs the champion classes
      await dragon.waitForChampionData();
      // A writer may have started while the questions were open
      const now = writeBlocker();
      if (now) return { success: false, error: `Import is unavailable while ${now} is running` };
      setTransfer("Import");
      const result = await tracked(
        db.importData(dialogResult.filePaths[0], (progress) => {
          if (win && !win.isDestroyed()) {
            win.webContents.send("data:import-progress", progress);
          }
        }),
      ).finally(() => {
        setTransfer(null);
        // A partial import can also change the library, including saved goals.
        invalidateDashboardCache();
        if (win && !win.isDestroyed()) win.webContents.send("lcu:games-updated");
      });
      return {
        success: true,
        imported: result.imported,
        total: result.total,
        skipped: result.skipped,
        skippedTimelines: result.skippedTimelines,
      };
    } catch (err: any) {
      const reason = err instanceof SyntaxError ? "it isn't valid JSON" : err.message;
      return { success: false, error: `Import failed: ${reason}` };
    }
  });

  // Backups
  ipcMain.handle("backup:list", () => {
    return backup.listBackups();
  });

  ipcMain.handle("accounts:data", () => db.listAccountData());
  ipcMain.handle("static:state", () => staticDataState());
  ipcMain.handle("static:refresh", () => refreshStaticData());
  ipcMain.handle(
    "accounts:refresh-data",
    async (event, puuids: unknown): Promise<AccountRefreshResult> => {
      const picked =
        Array.isArray(puuids) && puuids.every((p) => typeof p === "string") ? puuids : null;
      // Rewrites the stored ranks, mastery and challenges of the accounts
      if (
        !(await askBackupFirst(
          senderWindow(event),
          "refreshing account data",
          "pre-download",
          true,
        ))
      ) {
        return { ok: false, reason: "cancelled", message: "Cancelled" };
      }
      return refreshAccountData(picked);
    },
  );

  ipcMain.handle("backup:verify", (_event, file: unknown) =>
    typeof file === "string"
      ? verifyBackup(file)
      : ({ ok: false, reason: "failed", message: "Not a backup file name" } as const),
  );
  ipcMain.handle("backup:compare", (_event, file: unknown) =>
    typeof file === "string"
      ? compareBackup(file)
      : ({ ok: false, reason: "failed", message: "Not a backup file name" } as const),
  );

  ipcMain.handle("backup:create", async () => {
    const by = writeBlocker();
    if (by) return { success: false, error: `Backup is unavailable while ${by} is running` };
    try {
      return { success: true, backup: await backup.createBackup("manual") };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle("backup:restore", async (event, file: string) => {
    requireRenderer(event);
    // The restore closes the database under anything still using it
    const by = writeBlocker() ?? jobs.active() ?? (lcu.isRecording() ? "Live recording" : null);
    if (by) return { success: false, error: `Restore is unavailable while ${by} is running` };
    let late: string | null = null;
    let mine = false;
    try {
      const result = await tracked(
        backup.restoreBackup(
          file,
          async () => {
            if (!(await askBackupFirst(senderWindow(event), "restoring", "pre-restore", true))) {
              return false;
            }
            // A job may have started while the question was open
            late = writeBlocker() ?? jobs.active() ?? (lcu.isRecording() ? "Live recording" : null);
            if (late) return false;
            setTransfer("Restore");
            mine = true;
            if (await lcu.flushFinishedRecordings()) return true;
            return (
              (await confirm(senderWindow(event), {
                tone: "warning",
                message: "A finished Live recording could not be saved",
                detail:
                  "Restoring this backup will discard the unsaved recording. Cancel to keep it available for retry.",
                buttons: ["Restore anyway", "Cancel"],
                defaultId: 1,
                cancelId: 1,
              })) === 0
            );
          },
          lcu.discardFinishedRecordings,
        ),
      );
      if (late) return { success: false, error: `Restore is unavailable while ${late} is running` };
      if (!result) return { success: false, cancelled: true };
      // Everything on screen was read from the database that just got replaced
      invalidateDashboardCache();
      senderWindow(event)?.webContents.send("lcu:games-updated");
      return { success: true, games: result.games };
    } catch (err: any) {
      return { success: false, error: err.message };
    } finally {
      if (mine) setTransfer(null);
    }
  });

  ipcMain.handle("backup:recovery-report", () => {
    return backup.getRecoveryReport();
  });

  // No renderer input reaches this: the path is ours, and the folder is the
  // one place a user needs to reach to copy a backup somewhere safer.
  // The folders come from native dialogs in the main process, never from the renderer
  ipcMain.handle("storage:info", () => getStorageInfo());
  ipcMain.handle("db:scan-missing", (_event, options: unknown) => {
    const { puuid, puuids, everything, queue, only, mode } = (options ?? {}) as Record<
      string,
      unknown
    >;
    const picked =
      Array.isArray(puuids) &&
      puuids.length > 0 &&
      puuids.every((p) => typeof p === "string" && p !== "")
        ? (puuids as string[])
        : undefined;
    return runScanJob({
      puuid: !picked && typeof puuid === "string" && puuid !== "" ? puuid : null,
      puuids: picked,
      everything: everything === true,
      mode: mode === "deep" || mode === "integrity" ? mode : "quick",
      queue: typeof queue === "number" && Number.isFinite(queue) ? queue : undefined,
      only: typeof only === "string" ? only : undefined,
    });
  });
  ipcMain.handle("scan:coverage", () => runCoverageJob());
  ipcMain.handle("scan:coverage-last", () => lastCoverage());
  ipcMain.handle("maintenance:measure", () => measureDatabase());
  ipcMain.handle("maintenance:last", () => lastMeasure());
  ipcMain.handle("tables:schema", () => {
    const schema = tableSchema();
    const measured = new Map(lastMeasure()?.objects.map((o) => [o.name, o.rows]) ?? []);
    return {
      schema,
      rows: Object.fromEntries(
        Object.keys(schema).map((name) => [name, measured.get(name) ?? null]),
      ),
    };
  });
  ipcMain.handle("tables:count", (_event, table: unknown) => countTableRows(String(table)));
  // The query is checked against the database's own names in browseSql; anything else fails there
  ipcMain.handle("tables:browse", (_event, query: unknown, showIds: unknown) => {
    try {
      return { ok: true as const, ...browseTable(query as BrowseQuery, showIds === true) };
    } catch (err) {
      // A refused query is an answer for the page, not a failure of the app
      return { ok: false as const, message: err instanceof Error ? err.message : String(err) };
    }
  });
  ipcMain.handle("maintenance:compact-state", () => compactState());
  ipcMain.handle("maintenance:compact", (_event, on: unknown) => setCompactPending(on === true));
  // The window names checks of the last scan; the plan is worked out here, never taken from it
  const checkIds = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  ipcMain.handle("repair:plan", (_event, checks: unknown) => planFromLastScan(checkIds(checks)));
  ipcMain.handle(
    "repair:run",
    async (event, checks: unknown, gameId: unknown): Promise<RepairRunResult> => {
      // With a game id, the inspector's Rebuild of that one game; the checks are not used
      const planned =
        typeof gameId === "number" && Number.isInteger(gameId)
          ? planForGame(gameId)
          : planFromLastScan(checkIds(checks));
      if (!planned.ok) return { ok: false, reason: "failed", message: planned.message };
      const win = senderWindow(event);
      if (
        planned.plan.some((action) => action.needsBackup && action.id !== "download") &&
        !(await askBackupFirst(win, "repairing these games", "pre-repair", true))
      ) {
        return { ok: false, reason: "cancelled", message: "Cancelled" };
      }
      return runRepairPlanJob(planned.plan, win);
    },
  );
  ipcMain.handle("repair:tool", async (event, id: unknown): Promise<RepairRunResult> => {
    const tool = REPAIR_TOOLS.find((t) => t.id === id);
    if (!tool) return { ok: false, reason: "failed", message: "Unknown repair" };
    const win = senderWindow(event);
    if (
      tool.needsBackup &&
      !(await askBackupFirst(win, `running ${tool.title}`, "pre-repair", true))
    ) {
      return { ok: false, reason: "cancelled", message: "Cancelled" };
    }
    return runRepairTool(tool.id, win);
  });
  ipcMain.handle("inspector:raw", (_event, gameId: unknown) => {
    if (typeof gameId !== "number" || !Number.isInteger(gameId)) return null;
    const raw = storedGameRaw(gameId);
    if (raw === null) return null;
    const json = JSON.stringify(anonymizeRaw(raw), null, 2);
    return { json, bytes: Buffer.byteLength(json) };
  });
  ipcMain.handle("inspector:delete", async (event, gameId: unknown): Promise<GameDeleteResult> => {
    if (typeof gameId !== "number" || !Number.isInteger(gameId)) {
      return { ok: false, reason: "failed", message: "Not a game id" };
    }
    const blocked = writeBlocker();
    if (blocked) return { ok: false, reason: "busy", message: blocked };
    const { tables } = deleteGamePreview(gameId);
    const rows = Object.values(tables).reduce((sum, n) => sum + n, 0);
    if (rows === 0) return { ok: false, reason: "failed", message: "No such game is stored" };
    const win = senderWindow(event);
    const answer = await confirm(win, {
      tone: "warning",
      message: `Delete game ${gameId}? Removes ${rows} rows from ${Object.keys(tables).length} tables`,
      detail: Object.entries(tables)
        .map(([name, n]) => `${name}: ${n}`)
        .concat("Sync and downloads skip it afterwards; only a backup brings it back.")
        .join("\n"),
      buttons: ["Delete", "Cancel"],
      defaultId: 1,
      cancelId: 1,
    });
    if (answer !== 0 || !(await askBackupFirst(win, "deleting this game", "pre-delete", true))) {
      return { ok: false, reason: "cancelled", message: "Cancelled" };
    }
    // A writer may have started while the questions were open
    const by = writeBlocker();
    if (by) return { ok: false, reason: "busy", message: by };
    const deleted = deleteGame(gameId);
    console.log(`[inspector] deleted game ${gameId}:`, deleted.tables);
    invalidateAllCaches();
    notifyGamesUpdated(win, [], [gameId]);
    return { ok: true, tables: deleted.tables };
  });
  ipcMain.handle("db:inspect-game", (_event, gameId: unknown) =>
    typeof gameId === "number" && Number.isInteger(gameId)
      ? db.inspectGame(gameId, Object.keys(dragon.getChampionData()).map(Number))
      : null,
  );
  ipcMain.handle("app:diagnostics", (_event, probe: unknown) => getDiagnostics(probe === true));
  ipcMain.handle("app:send-report", () => sendReport("manual"));
  ipcMain.handle("db:facts", () => databaseFacts());
  // The page itself is refused the clipboard (security.ts denies every permission)
  ipcMain.handle("app:copy-text", (_event, text: unknown) => {
    if (typeof text === "string") clipboard.writeText(text);
  });
  ipcMain.handle(
    "app:copy-image",
    async (event, area: { x: number; y: number; width: number; height: number }) => {
      const zoom = event.sender.getZoomFactor();
      const image = await event.sender.capturePage({
        x: Math.round(area.x * zoom),
        y: Math.round(area.y * zoom),
        width: Math.round(area.width * zoom),
        height: Math.round(area.height * zoom),
      });
      if (image.isEmpty()) return false;
      const png = new Blob([new Uint8Array(image.toPNG())], { type: "image/png" });
      await clipboard.write([new ClipboardItem({ "image/png": png })]);
      return true;
    },
  );
  ipcMain.handle("app:save-match-png", async (event, area?: MatchPngCapture) => {
    const win = senderWindow(event);
    if (
      !win ||
      !area ||
      ![area.x, area.y, area.width, area.height].every(Number.isFinite) ||
      !Number.isInteger(area.color) ||
      area.color < 0 ||
      area.color > 0xffffff
    )
      return "failed";
    const zoom = event.sender.getZoomFactor();
    const [width, height] = win.getContentSize();
    const left = Math.ceil(area.x * zoom);
    const top = Math.ceil(area.y * zoom);
    const right = Math.floor((area.x + area.width) * zoom);
    const bottom = Math.floor((area.y + area.height) * zoom);
    const border = Math.ceil(MATCH_PNG_BORDER * zoom);
    if (
      left < 0 ||
      top < 0 ||
      right > width ||
      bottom > height ||
      right - left <= 2 * border ||
      bottom - top <= 2 * border
    )
      return "failed";

    try {
      const image = await event.sender.capturePage({
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
      });
      if (image.isEmpty()) return "failed";
      const size = image.getSize(1);
      const inset = Math.floor(border / 2);
      if (
        size.width !== right - left ||
        size.height !== bottom - top ||
        !hasMatchPngBorder(
          image.toBitmap({ scaleFactor: 1 }),
          size.width,
          size.height,
          inset,
          area.color,
        )
      )
        return "failed";
      const card = image.crop({
        x: border,
        y: border,
        width: size.width - 2 * border,
        height: size.height - 2 * border,
      });
      if (card.isEmpty()) return "failed";
      const png = card.toPNG();
      const result = await dialog.showSaveDialog(win, {
        title: "Save match card",
        defaultPath: `rift-records-match-${new Date().toISOString().slice(0, 10)}.png`,
        filters: [{ name: "PNG image", extensions: ["png"] }],
      });
      if (result.canceled || !result.filePath) return "canceled";
      if (path.extname(result.filePath).toLowerCase() !== ".png") return "failed";
      await fs.promises.writeFile(result.filePath, png);
      return "saved";
    } catch {
      return "failed";
    }
  });
  ipcMain.handle("app:save-report", async (event, text: unknown, data: unknown) => {
    if (typeof text !== "string") return false;
    const win = senderWindow(event);
    const options = {
      title: "Save diagnostics report",
      defaultPath: `rift-records-diagnostics-${new Date().toISOString().slice(0, 10)}.txt`,
      filters: [
        { name: "Text", extensions: ["txt"] },
        { name: "JSON", extensions: ["json"] },
      ],
    };
    const result = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return false;
    const asJson = result.filePath.toLowerCase().endsWith(".json");
    await fs.promises.writeFile(result.filePath, asJson ? JSON.stringify(data, null, 2) : text);
    return true;
  });
  ipcMain.handle("app:open-logs-folder", () => {
    void shell.openPath(getLogsDir());
  });
  ipcMain.handle("app:open-program-folder", () => {
    void shell.openPath(app.getPath("userData"));
  });
  ipcMain.handle("storage:change-db", (event, reset: unknown) => {
    const win = senderWindow(event);
    return win ? changeDbFolder(win, reset === true) : { status: "cancelled" as const };
  });
  ipcMain.handle("storage:change-backup", (event, reset: unknown) => {
    const win = senderWindow(event);
    return win ? changeBackupFolder(win, reset === true) : { status: "cancelled" as const };
  });
  ipcMain.handle("storage:open-db", () => {
    void shell.openPath(getDbDir());
  });

  ipcMain.handle("backup:open-folder", () => {
    void shell.openPath(getBackupDir());
  });
}
