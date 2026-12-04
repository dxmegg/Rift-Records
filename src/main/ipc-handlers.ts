import { ipcMain, BrowserWindow, dialog, app, shell, clipboard } from "electron";
import fs from "fs";
import * as db from "./db";
import * as lcu from "./lcu";
import * as riot from "./riot-api";
import * as dragon from "./dragon";
import * as updater from "./updater";
import * as backup from "./backup";
import * as dataDownload from "./data-download";
import { attachJobsWindow, jobs, setOutsideWriter, writeBlocker } from "./jobs";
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
import { cacheDragonAsset } from "./dragon-assets";
import { getBackupDir, getDbDir } from "./paths";
import { databaseFacts, getDiagnostics } from "./diagnostics";
import { runScanJob } from "./scan-job";
import { planForGame, planFromLastScan, runRepairPlanJob, runRepairTool } from "./repair-job";
import { notifyGamesUpdated } from "./lcu/backfill";
import { compareBackup, verifyBackup } from "./backup-check";
import { refreshAccountData } from "./account-data-job";
import { deleteGame, deleteGamePreview, storedGameRaw } from "./db/matches";
import { anonymizeRaw } from "../shared/anonymize-raw";
import { REPAIR_TOOLS } from "../shared/repairs";
import { getLogsDir } from "./logger";
import { changeBackupFolder, changeDbFolder, getStorageInfo } from "./storage";
import { openExternalUrl } from "./security";
import { applyAutoStart, isAutoStartSupported } from "./autostart";
import { dbg } from "../shared/debug";
import {
  getCachedDashboard,
  invalidateDashboardCache,
  invalidateDashboardCacheForAccount,
  setCachedDashboard,
} from "./db/dashboard-cache";
import { invalidateAllCaches } from "./db/cache";
import { backfillTeamsLocal } from "./db/backfill-teams-local";
import { backfillTimelineLocal } from "./db/backfill-timeline-local";
import type { BackfillProgress } from "./db/timeline";
import type {
  GameDeleteResult,
  RepairRunResult,
  AccountRefreshResult,
  DashboardData,
  HomeAccountFilter,
  HomeDashboardPayload,
  HomeTimePeriod,
  OwnedItemStats,
  OwnedItemStatsResult,
  RecordsData,
  TrendsRange,
} from "../shared/api";

// The settings table doubles as internal bookkeeping — sgp_host, the
// per-account backfill_complete_* flags, score_formula_version — none of which
// the renderer has any business reading or rewriting. Only the keys backing the
// Settings page are exposed.
const RENDERER_SETTINGS = new Set([
  "auto_start",
  "minimize_to_tray",
  "hidden_queues",
  "hidden_accounts",
  "hide_remakes",
  "auto_backup",
  "auto_update",
  "update_attempted",
  "remember_filters",
  "riot_game_name",
  "riot_tag_line",
  "riot_platform",
  "active_account",
  "active_mode",
  "show_all_mode",
  "profile_splash",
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
function askBackupFirst(
  win: BrowserWindow | null,
  action: string,
  reason: backup.BackupReason,
  mayContinue: boolean,
): Promise<boolean> {
  const box = (options: ConfirmOptions) => confirm(win, options);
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
    () => backup.createBackup(reason),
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

const inFlightRequests = new Map<string, Promise<unknown>>();
let activeTimelineBackfill: {
  signal: { cancelled: boolean };
  progress: BackfillProgress;
} | null = null;

function dedupe<T>(key: string, factory: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = factory();
  inFlightRequests.set(key, promise);
  const cleanup = () => {
    if (inFlightRequests.get(key) === promise) inFlightRequests.delete(key);
  };
  promise.then(cleanup, cleanup);
  return promise;
}

function assertQueueFilter(queue: number | number[] | undefined) {
  if (queue === undefined) return;
  const values = Array.isArray(queue) ? queue : [queue];
  if (!values.every((id) => typeof id === "number" && Number.isFinite(id))) {
    throw new TypeError("queue must be a finite number, an array of finite numbers, or undefined");
  }
}

export function registerIpcHandlers() {
  registerConfirmIpc();
  ipcMain.handle(
    "db:match-history",
    (
      _event,
      limit: number,
      offset: number,
      filters?: {
        championId?: number;
        patch?: string;
        queue?: number;
        account?: string;
        sort?: string;
        sortDir?: string;
        multikills?: string[];
        favorites?: boolean;
        result?: "win" | "loss";
        timePeriod?: "24h" | "7d" | "30d" | "full";
      },
    ) => {
      return db.getMatchHistory(limit, offset, filters, filters?.timePeriod);
    },
  );

  ipcMain.handle(
    "db:match-filters",
    (
      _event,
      filters?: { championId?: number; patch?: string; queue?: number; account?: string },
    ) => {
      return db.getMatchFilterOptions(filters);
    },
  );

  // Unlike the queue list in db:match-filters, this one ignores the hidden
  // queues — it backs the switches that decide which queues are hidden.
  ipcMain.handle("db:stored-queues", () => {
    return db.getStoredQueues();
  });

  ipcMain.handle("db:match-detail", (_event, gameId: number) => {
    return db.getMatchDetail(gameId);
  });

  ipcMain.handle("db:timeline-get", (_event, gameId: number) => db.getTimeline(gameId));

  ipcMain.handle("db:timeline-reparse", (_event, limit: number) => db.reparsedTimelines(limit));

  ipcMain.handle("db:timeline-backfill-start", (event, options: { limit: number }) => {
    if (activeTimelineBackfill !== null || jobs.writer()) {
      return { started: false, reason: "already-running" as const };
    }

    const signal = { cancelled: false };
    activeTimelineBackfill = {
      signal,
      progress: {
        current: 0,
        total: 0,
        succeeded: 0,
        failed: 0,
        skipped: 0,
        currentGameId: null,
      },
    };
    const win = senderWindow(event);
    void db
      .backfillTimeline({
        limit: options.limit,
        signal,
        onProgress: (progress) => {
          if (activeTimelineBackfill?.signal !== signal) return;
          activeTimelineBackfill.progress = progress;
          if (win && !win.isDestroyed()) {
            win.webContents.send("db:timeline-backfill-progress", progress);
          }
        },
      })
      .catch((error: unknown) => {
        console.error("[db] timeline backfill failed:", error);
      })
      .finally(() => {
        if (win && !win.isDestroyed()) {
          win.webContents.send("db:timeline-backfill-done", {
            cancelled: signal.cancelled,
            progress: activeTimelineBackfill?.progress ?? null,
          });
        }
        if (activeTimelineBackfill?.signal === signal) {
          activeTimelineBackfill = null;
        }
      });

    return { started: true as const };
  });

  ipcMain.handle("db:timeline-backfill-status", () => activeTimelineBackfill?.progress ?? null);

  ipcMain.handle("db:timeline-backfill-stop", () => {
    if (!activeTimelineBackfill) return { stopped: false };
    activeTimelineBackfill.signal.cancelled = true;
    return { stopped: true };
  });

  ipcMain.handle("db:backfill-teams-local", (_event, options?: { limit?: number }) => {
    const result = backfillTeamsLocal(options);
    console.log("[db] backfill-teams-local handler done:", result);
    return result;
  });

  ipcMain.handle("db:backfill-timeline-local", (_event, options?: { limit?: number }) => {
    const result = backfillTimelineLocal(options);
    console.log("[db] backfill-timeline-local handler done:", result);
    return result;
  });

  ipcMain.handle("db:toggle-favorite", (_event, gameId: number) => {
    return db.toggleFavorite(gameId);
  });

  ipcMain.handle(
    "db:champion-stats",
    (_event, patch?: string, queue?: number, account?: string, timePeriod?: HomeTimePeriod) => {
      return db.getChampionStatsAll(patch, queue, account, timePeriod);
    },
  );

  ipcMain.handle(
    "db:activity-heatmap",
    (_event, account?: string, timePeriod?: "24h" | "7d" | "30d" | "full", queue?: number) => {
      return db.getActivityHeatmap(account, timePeriod, queue);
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
    ) => {
      return db.getChampionDetailStats(championId, patch, queue, account, timePeriod);
    },
  );

  ipcMain.handle(
    "db:get-champion-challenge-aggregates",
    (_event, puuid: string, championId: number) => {
      if (typeof puuid !== "string" || !Number.isInteger(championId) || championId <= 0) {
        throw new TypeError("puuid and championId are required");
      }
      return db.getChampionChallengeAggregates(puuid, championId);
    },
  );

  ipcMain.handle("db:get-champion-team-objectives", (_event, puuid: string, championId: number) => {
    if (typeof puuid !== "string" || !Number.isInteger(championId) || championId <= 0) {
      throw new TypeError("puuid and championId are required");
    }
    return db.getChampionTeamObjectives(puuid, championId);
  });

  ipcMain.handle(
    "db:champion-stat-baseline",
    (_event, championId: number, patch?: string, queue?: number, account?: string) => {
      if (!Number.isInteger(championId) || championId <= 0) {
        throw new TypeError("championId must be a positive integer");
      }
      return db.getChampionStatBaseline(
        championId,
        patch,
        queue == null ? undefined : String(queue),
        account,
      );
    },
  );

  ipcMain.handle(
    "db:champion-skill-orders",
    (_event, championId: number, patch?: string, queue?: number, account?: string) => {
      return db.getChampionSkillOrders(championId, patch, queue, account);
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
    ) => {
      return db.getChampionRecords(championId, patch, queue, account, timePeriod);
    },
  );

  ipcMain.handle(
    "db:champion-timeline-averages",
    (_event, championId: number | null, patch?: string, queue?: number, account?: string) => {
      if (championId !== null && (!Number.isInteger(championId) || championId <= 0)) {
        throw new TypeError("championId must be a positive integer");
      }
      return db.getChampionTimelineAverages(championId, patch, queue, account);
    },
  );

  ipcMain.handle(
    "db:champion-kill-death-positions",
    (_event, championId: number, limit = 500, account?: string) => {
      if (!Number.isInteger(championId) || championId <= 0) {
        throw new TypeError("championId must be a positive integer");
      }
      return db.getChampionKillDeathPositions(championId, limit, account);
    },
  );

  ipcMain.handle(
    "db:champion-queue-stats",
    (_event, championId: number | null, account?: string, queue?: number) => {
      return db.getChampionQueueStats(championId, account, queue);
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
      return db.getChampionRoleStats(championId, patch, queue, account, timePeriod);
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
    ) => {
      return db.getChampionKeystones(championId, account, timePeriod, queue);
    },
  );

  ipcMain.handle(
    "db:champion-rune-stats",
    (_event, championId: number | null, patch?: string, queue?: number, account?: string) => {
      return db.getChampionRuneStats(championId, patch, queue, account);
    },
  );

  ipcMain.handle(
    "db:champion-weekly-winrate",
    (_event, championId: number | null, account?: string, queue?: number) => {
      return db.getChampionWeeklyWinRate(championId, account, queue);
    },
  );

  ipcMain.handle(
    "db:champion-weekly-metrics",
    async (_event, championId: number, patch?: string, queue?: string, account?: string) => {
      return db.getChampionWeeklyMetrics(championId, patch, queue, account);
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
    ) => {
      return db.getChampionMatchupList(championId, patch, queue, account, timePeriod, days);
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
    ) => {
      return db.getChampionAllyStats(championId, patch, queue, account, timePeriod);
    },
  );

  ipcMain.handle("db:other-players-stats", (_event, queue?: number) =>
    db.getOtherPlayersStats(queue),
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
    ) => {
      return db.getAugmentStatsAll(championId, patch, queue, account, timePeriod);
    },
  );

  ipcMain.handle(
    "db:augment-detail",
    (_event, augmentId: number, patch?: string, queue?: number, account?: string) => {
      return db.getAugmentDetail(augmentId, patch, queue, account);
    },
  );

  ipcMain.handle(
    "db:augment-stats-detailed",
    (_event, patch?: string, queue?: number, account?: string) => {
      return db.getAugmentStatsWithChampions(patch, queue, account);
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
      return db.getDashboardData(filters, filters?.timePeriod);
    },
  );

  ipcMain.handle(
    "db:home-dashboard",
    (
      _event,
      account: HomeAccountFilter,
      timePeriod: HomeTimePeriod,
      queue: number | number[] | undefined,
    ): HomeDashboardPayload => {
      // No account and "all" read different tables, so they need different keys
      const cacheKey = `${account ?? ""}|${timePeriod}|${queue ?? "all"}`;
      const cached = getCachedDashboard(cacheKey);
      if (cached) return cached;
      if (account !== undefined && typeof account !== "string") {
        throw new TypeError("account must be a string or undefined");
      }
      if (!["24h", "7d", "30d", "full"].includes(timePeriod)) {
        throw new TypeError("timePeriod must be 24h, 7d, 30d, or full");
      }
      assertQueueFilter(queue);
      const startedAt = Date.now();
      const dashboard = db.getDashboardData({ account, queue }, timePeriod) as DashboardData & {
        avgDamageDealt: number;
        avgDamageTaken: number;
        avgDamageHealed: number;
        avgCs: number;
        csTotal: number;
        statsEligibleGames: number;
        statsEligibleDuration: number;
        totalTimeSeconds: number;
        recentStreak: number;
        avgGold: number;
        goldTotal: number;
        teamAvgScore: number;
      };
      const records = db.getRecords(queue, account, timePeriod) as RecordsData;
      const championStats = db.getChampionStatsAll(undefined, queue, account, timePeriod) as Array<{
        champion_id: number;
        games: number;
        wins: number;
      }>;
      const toHomeRecord = (record: RecordsData["bests"]["kills"] | null | undefined) =>
        record
          ? {
              value: record.value,
              championId: record.match.champion_id,
              gameId: record.match.game_id,
              gameCreation: record.match.game_creation,
              win: record.match.win,
            }
          : null;
      const result: HomeDashboardPayload = {
        summary: {
          totalGames: dashboard.totalGames,
          remakes: (dashboard as { remakes?: number }).remakes ?? 0,
          wins: dashboard.wins,
          losses: dashboard.totalGames - dashboard.wins,
          totalKills: dashboard.totalKills,
          totalDeaths: dashboard.totalDeaths,
          totalAssists: dashboard.totalAssists,
          avgKills:
            dashboard.statsEligibleGames > 0
              ? dashboard.totalKills / dashboard.statsEligibleGames
              : 0,
          avgDeaths:
            dashboard.statsEligibleGames > 0
              ? dashboard.totalDeaths / dashboard.statsEligibleGames
              : 0,
          avgAssists:
            dashboard.statsEligibleGames > 0
              ? dashboard.totalAssists / dashboard.statsEligibleGames
              : 0,
          avgKda:
            dashboard.totalGames > 0
              ? (dashboard.totalKills + dashboard.totalAssists) / Math.max(dashboard.totalDeaths, 1)
              : 0,
          totalDuration: dashboard.totalDuration,
          totalTimeSeconds: dashboard.totalTimeSeconds,
          recentStreak: dashboard.recentStreak,
          statsEligibleDuration: dashboard.statsEligibleDuration,
          statsEligibleGames: dashboard.statsEligibleGames,
          accounts: dashboard.accounts,
          recentForm: dashboard.recentForm,
          avgDamageDealt: dashboard.avgDamageDealt,
          damageDealtTotal: dashboard.damageDealtTotal,
          avgDamageTaken: dashboard.avgDamageTaken,
          damageTakenTotal: dashboard.damageTakenTotal,
          avgDamageHealed: dashboard.avgDamageHealed,
          damageHealedTotal: dashboard.damageHealedTotal,
          avgCs: dashboard.avgCs,
          csTotal: dashboard.csTotal,
          csPerMin: dashboard.csPerMin ?? 0,
          avgGameLength:
            dashboard.statsEligibleGames > 0
              ? dashboard.statsEligibleDuration / dashboard.statsEligibleGames
              : 0,
          avgGold: dashboard.avgGold,
          goldTotal: dashboard.goldTotal,
          teamAvgScore: dashboard.teamAvgScore,
          multikills: dashboard.multikills,
        },
        records: {
          mostKills: toHomeRecord(records.bests.kills),
          mostDeaths: toHomeRecord(records.bests.deaths),
          mostAssists: toHomeRecord(records.bests.assists),
          mostDamage: toHomeRecord(records.bests.damage),
          biggestCrit: toHomeRecord(records.bests.criticalStrike),
          mostCs: toHomeRecord(records.bests.cs),
          mostGold: toHomeRecord(records.bests.gold),
          wardsPlaced: toHomeRecord(records.wardsPlaced ?? null),
          damageTaken: toHomeRecord(records.bests.damageTaken),
          longestGame: toHomeRecord(records.bests.longestGame),
          visionScore: toHomeRecord(records.visionScore),
          turretDamage: toHomeRecord(records.turretDamage),
        },
        topChampions: championStats.map((champion) => ({
          championId: champion.champion_id,
          games: champion.games,
          wins: champion.wins,
          winRate: champion.games > 0 ? champion.wins / champion.games : 0,
        })),
      };

      setCachedDashboard(cacheKey, result);
      console.log("[db] home-dashboard computed:", { cacheKey, ms: Date.now() - startedAt });
      return result;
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
      return db.getMatchHistory(limit, 0, { account, queue });
    },
  );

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
    ) => {
      return db.getChampionMatchHistory(
        championId,
        limit,
        offset,
        patch,
        queue,
        account,
        timePeriod,
      );
    },
  );

  ipcMain.handle("lcu:refresh", async (event) => {
    // Return errors as data instead of throwing, so the renderer gets a clean
    // message rather than Electron's "Error invoking remote method" wrapper
    const win = senderWindow(event);
    try {
      await lcu.pollTick(win!);
      invalidateDashboardCache();
      win?.webContents.send("lcu:games-updated");
      return { newGames: 0, totalGames: 0 };
    } catch (err) {
      return { error: lcu.friendlyErrorMessage(err) };
    }
  });

  ipcMain.handle("riot:sync", async (event, options?: { refreshExisting?: boolean }) => {
    const win = senderWindow(event);
    try {
      const result = await riot.syncRiotHistory({
        refreshExisting: options?.refreshExisting === true,
        onProgress: (info) => {
          if (win && !win.isDestroyed()) {
            win.webContents.send("riot:sync-progress", info);
          }
        },
      });
      if (result.error) {
        console.warn("[riot] returning partial sync result:", {
          added: result.added,
          scanned: result.scanned,
          error: result.error,
        });
      }
      invalidateDashboardCache();
      win?.webContents.send("lcu:games-updated");
      return result;
    } catch (err) {
      return { error: riot.friendlyRiotError(err, "match") };
    }
  });
  ipcMain.handle("riot:cancel-sync", () => {
    riot.cancelRiotSync();
    return { cancelled: true as const };
  });
  ipcMain.handle(
    "riot:profile",
    async (_event, gameName: string, tagLine: string, platform: string, force = false) => {
      const key = `profile:${platform.toLowerCase()}:${gameName.toLowerCase()}:${tagLine.toLowerCase()}:${force}`;
      return dedupe(key, async () => {
        try {
          return await riot.getProfileDataByRiotId(gameName, tagLine, platform, force);
        } catch (err) {
          if (err instanceof riot.RiotApiError && err.status === 404) return null;
          console.error("Failed to load profile:", riot.friendlyRiotError(err, "account"));
          return { error: riot.friendlyRiotError(err, "account") };
        }
      });
    },
  );
  ipcMain.handle("riot:list-accounts", () => {
    return riot.getRiotAccounts();
  });
  ipcMain.handle("riot:remove-account", (_event, payload: { id: string }) => {
    if (!payload || typeof payload.id !== "string" || !payload.id.trim()) {
      throw new Error("Riot account id is required");
    }
    riot.removeRiotAccount(payload.id);
    invalidateDashboardCacheForAccount(payload.id);
    invalidateDashboardCache();
    const accounts = riot.getRiotAccounts();
    console.log("[riot] remove-account handler done:", { count: accounts.length });
    return accounts;
  });

  ipcMain.handle("lcu:backfill", async (event, forceFull = false) => {
    const writing = jobs.writer();
    if (writing) return { error: `${writing} is running; try again when it ends` };
    try {
      return await lcu.backfillHistory(senderWindow(event), forceFull);
    } catch (err) {
      return { error: lcu.friendlyErrorMessage(err) };
    }
  });

  ipcMain.handle("lcu:bulk-download-start", async (event, puuids: unknown) => {
    if (
      !Array.isArray(puuids) ||
      puuids.length === 0 ||
      !puuids.every((p) => typeof p === "string")
    ) {
      return { started: false, reason: "no-accounts" as const };
    }
    if (lcu.isBulkDownloadRunning() || jobs.writer()) {
      return { started: false, reason: "already-running" as const };
    }
    const win = senderWindow(event);
    // The download adds data and replaces the stored timeline of each game it completes
    if (!(await askBackupFirst(win, "downloading full match data", "pre-download", true))) {
      return { started: false, reason: "cancelled" as const };
    }
    void lcu.startBulkDownload(puuids, win);
    return { started: true as const };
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
    if (lcu.isBulkDownloadRunning()) return "Bulk download";
    if (lcu.isBackfillRunning()) return "Match history backfill";
    return activeTimelineBackfill ? "Timeline backfill" : null;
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

  ipcMain.handle("lcu:bulk-download-status", () => lcu.getBulkDownloadProgress());

  ipcMain.handle("lcu:bulk-download-stop", () => {
    lcu.cancelBulkDownload();
  });

  ipcMain.handle("lcu:cancel-backfill", () => {
    lcu.cancelBackfill();
  });

  ipcMain.handle("lcu:backfill-running", () => {
    return lcu.isBackfillRunning();
  });

  ipcMain.handle("lcu:status", () => {
    return lcu.getStatus();
  });

  ipcMain.handle("lcu:live-full", () => lcu.fetchLiveFull());

  ipcMain.handle("lcu:live-game", async () => {
    return lcu.fetchLiveGameData();
  });

  ipcMain.handle("lcu:live-session", async () => {
    return lcu.fetchLiveSessionData();
  });

  ipcMain.handle(
    "stats:records",
    (_event, filters?: { championId?: number; stat?: string; queueId?: number }) =>
      db.getStatRecords(filters),
  );

  ipcMain.handle("stats:game-peaks", (_event, gameId: number) =>
    db.getGameStatPeaks(Number(gameId)),
  );

  ipcMain.handle("stats:post-game", () => db.getRecentPostGameData());
  ipcMain.handle("stats:game-live", (_event, gameId: number) => db.getLiveGameData(Number(gameId)));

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

  ipcMain.handle("dragon:items", async (_event, patch?: string) => {
    try {
      const items = await dragon.loadItemData(patch);
      // A patch's own data already holds what that patch had
      return patch ? items : await dragon.withRemovedItems(items, db.listUsedItemIds());
    } catch {
      return {};
    }
  });

  ipcMain.handle("dragon:summoner-spells", async () => {
    try {
      return await dragon.loadSummonerSpellData();
    } catch {
      return {};
    }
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
    (_event, championId: number | null, patch?: string, queue?: number, account?: string) => {
      return db.getChampionItemStats(championId, patch, queue, account);
    },
  );

  ipcMain.handle(
    "db:teammate-stats",
    (_event, queue?: number, relation?: "friends" | "enemies") => {
      return db.getTeammateStats(queue, relation);
    },
  );

  ipcMain.handle("db:teammate-groups", (_event, queue?: number) => db.getTeammateGroups(queue));

  ipcMain.handle("db:match-insights", (_event, queue?: number, account?: string, days?: number) =>
    db.getMatchInsights(queue, account, days),
  );

  ipcMain.handle(
    "db:get-teammate-champions",
    (_event, queue?: number, relation?: "friends" | "enemies") => {
      return db.getTeammateChampions(queue, relation);
    },
  );

  ipcMain.handle(
    "db:teammate-detail",
    async (_event, key: string, queue?: number, relation?: "friends" | "enemies") => {
      // Teammate scores are computed on the fly and need champion classes
      await dragon.waitForChampionData();
      return db.getTeammateDetail(key, queue, relation);
    },
  );
  ipcMain.handle(
    "db:owned-item-stats",
    (_event, patch?: string, queue?: number, account?: string) => {
      const result: OwnedItemStatsResult & OwnedItemStats[] = db.getOwnedItemStats(
        patch,
        queue,
        account,
      );
      return result;
    },
  );
  ipcMain.handle(
    "db:owned-rune-stats",
    (_event, queue?: number, patch?: string, account?: string) => {
      return db.getOwnedRuneStats(queue, patch, account);
    },
  );
  ipcMain.handle(
    "db:owned-item-detail",
    (_event, itemIds: number[], patch?: string, queue?: number, account?: string) => {
      return db.getOwnedItemDetail(itemIds, patch, queue, account);
    },
  );

  ipcMain.handle(
    "db:trends",
    (_event, queue?: number, account?: string, timePeriod?: TrendsRange, patch?: string) => {
      return db.getTrendsData(queue, account, timePeriod, patch);
    },
  );

  ipcMain.handle(
    "db:trends-augments",
    (_event, queue?: number, account?: string, timePeriod?: TrendsRange) => {
      return db.getTrendsAugments(queue, account, timePeriod);
    },
  );

  ipcMain.handle("db:records", (_event, queue?: number, account?: string) => {
    return db.getRecords(queue, account);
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
    ) => {
      return db.getGlobalChampionDetail(championId, patch, queue, account, timePeriod);
    },
  );

  ipcMain.handle("db:all-summoner-puuids", () => {
    return db.getAllPuuids();
  });

  ipcMain.handle("db:list-accounts", () => {
    return db.listAccountsWithData();
  });

  ipcMain.handle("db:get-resolved-platform", () => {
    const platform = db.getResolvedPlatform();
    if (!platform) {
      console.warn("[db] get resolved platform handler: no platform configured");
      return {
        error: "No platform configured. Start the League client once.",
      };
    }
    const route = riot.regionalRoute(platform);
    return { platform, route };
  });

  ipcMain.handle("db:get-account-snapshot", (_event, puuid: string) => {
    return db.getAccountSnapshot(puuid);
  });

  ipcMain.handle("db:saved-summoners", () => {
    return db.listSavedSummoners();
  });

  ipcMain.handle("db:merge-duplicate-accounts", (event) => {
    const result = db.mergeDuplicateAccounts();
    invalidateDashboardCache();
    invalidateAllCaches();
    senderWindow(event)?.webContents.send("lcu:games-updated");
    console.log("[db] merge duplicate accounts handler done:", { merged: result.merged });
    return result;
  });

  ipcMain.handle("db:delete-summoner", async (event, puuid: string) => {
    const go = await askBackupFirst(
      senderWindow(event),
      "deleting this account",
      "pre-delete",
      false,
    );
    if (!go) return { cancelled: true };
    const result = db.deleteSavedSummoner(puuid);
    invalidateDashboardCacheForAccount(puuid);
    invalidateAllCaches();
    senderWindow(event)?.webContents.send("lcu:games-updated");
    return result;
  });

  ipcMain.handle("db:restore-older-games", () => {
    const result = db.restoreOlderGames();
    invalidateDashboardCache();
    return result;
  });

  ipcMain.handle("db:profile", () => {
    return db.getProfile();
  });

  // Settings
  ipcMain.handle("settings:get", (_event, key: string) => {
    if (!RENDERER_SETTINGS.has(key)) return null;
    return db.getSetting(key);
  });

  ipcMain.handle("settings:set", (_event, key: string, value: string) => {
    if (!RENDERER_SETTINGS.has(key)) {
      console.warn("Refused to write non-renderer setting:", key);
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
    if (key === "hidden_accounts") senderWindow(_event)?.webContents.send("lcu:games-updated");
  });
  ipcMain.handle("dbg:get", () => {
    const enabled = db.getSetting("debug_enabled") === "true";
    dbg.setEnabled(enabled);
    return enabled;
  });
  ipcMain.handle("dbg:set", (_event, enabled: boolean) => {
    const value = enabled === true;
    db.setSetting("debug_enabled", String(value));
    dbg.setEnabled(value);
  });

  // Auto-start registers the app by its own path, which an unpackaged run does
  // not have — the Settings page reads this to say so rather than offering a
  // switch that would quietly do nothing.
  ipcMain.handle("autostart:supported", () => isAutoStartSupported());

  // Window controls (custom title bar). The maximize/unmaximize events that
  // pair with these are wired up in createWindow, where the window lives.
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
    return updater.downloadAndInstall(win, assetUrl);
  });

  ipcMain.handle("app:open-url", (_event, url: string) => {
    openExternalUrl(url);
  });

  // Data export/import
  ipcMain.handle("data:export", async (event) => {
    const win = senderWindow(event);
    // Mirrors parseMode in the renderer: anything but an explicit "all" means Mayhem
    const mayhemOnly = db.getSetting("active_mode") !== "all";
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
    try {
      const exportResult = await db.writeExportTo(
        result.filePath,
        (progress) => {
          if (win && !win.isDestroyed()) {
            win.webContents.send("data:export-progress", progress);
          }
        },
        mayhemOnly,
      );
      return { success: true, path: result.filePath, games: exportResult.games };
    } catch (err: any) {
      // A partial file would still look like a backup, so don't leave one
      try {
        fs.rmSync(result.filePath, { force: true });
      } catch {
        /* nothing more we can do */
      }
      return { success: false, error: `Export failed: ${err.message}` };
    }
  });

  ipcMain.handle("data:get-db-stats", () => db.getDbStats());

  ipcMain.handle("db:achievement-totals", (_event, queue?: number, account?: string) =>
    db.getAchievementTotals(queue, account),
  );

  ipcMain.handle("lcu:challenges", () => lcu.getChallenges());

  ipcMain.handle("data:import", async (event) => {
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
      const result = await db.importData(dialogResult.filePaths[0], (progress) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send("data:import-progress", progress);
        }
      });
      invalidateDashboardCache();
      return {
        success: true,
        imported: result.imported,
        total: result.total,
        skipped: result.skipped,
      };
    } catch (err: any) {
      // An import that stops halfway has still written games
      invalidateDashboardCache();
      const reason = err instanceof SyntaxError ? "it isn't valid JSON" : err.message;
      return { success: false, error: `Import failed: ${reason}` };
    }
  });

  ipcMain.handle("data:repair-puuids", async (event) => {
    // Repair rescoring needs champion classes; wait so a repair triggered
    // right after launch doesn't score with default weights.
    await dragon.waitForChampionData();
    // A repair reassigns game ownership and rewrites every derived stat, so
    // there is no undo for it short of the snapshot offered here.
    const win = senderWindow(event);
    if (!(await askBackupFirst(win, "repairing data", "pre-repair", true))) {
      return { cancelled: true };
    }
    const result = db.repairPuuids();
    invalidateDashboardCache();
    return result;
  });

  ipcMain.handle("data:recalculate-scores", async (event) => {
    try {
      // Scoring weights by champion class, so wait for the class data on a fresh launch
      await dragon.waitForChampionData();
      const result = db.recalculateAllScores();
      invalidateDashboardCache();
      senderWindow(event)?.webContents.send("lcu:games-updated");
      return result;
    } catch (err: any) {
      return { error: err.message as string };
    }
  });

  // Backups
  ipcMain.handle("backup:list", () => {
    return backup.listBackups();
  });

  ipcMain.handle("accounts:data", () => db.listAccountData());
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
      : { ok: false, reason: "failed", message: "Not a backup file name" },
  );
  ipcMain.handle("backup:compare", (_event, file: unknown) =>
    typeof file === "string"
      ? compareBackup(file)
      : { ok: false, reason: "failed", message: "Not a backup file name" },
  );

  ipcMain.handle("backup:create", async () => {
    try {
      return { success: true, backup: await backup.createBackup("manual") };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle("backup:restore", async (event, file: string) => {
    try {
      const result = await backup.restoreBackup(file, () =>
        askBackupFirst(senderWindow(event), "restoring", "pre-restore", true),
      );
      if (!result) return { success: false, cancelled: true };
      // Everything on screen was read from the database that just got replaced
      invalidateDashboardCache();
      senderWindow(event)?.webContents.send("lcu:games-updated");
      return { success: true, games: result.games };
    } catch (err: any) {
      return { success: false, error: err.message };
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
    notifyGamesUpdated(win);
    return { ok: true, tables: deleted.tables };
  });
  ipcMain.handle("db:inspect-game", (_event, gameId: unknown) =>
    typeof gameId === "number" && Number.isInteger(gameId)
      ? db.inspectGame(gameId, Object.keys(dragon.getChampionData()).map(Number))
      : null,
  );
  ipcMain.handle("app:diagnostics", (_event, probe: unknown) => getDiagnostics(probe === true));
  ipcMain.handle("db:facts", () => databaseFacts());
  // The page itself is refused the clipboard (security.ts denies every permission)
  ipcMain.handle("app:copy-text", (_event, text: unknown) => {
    if (typeof text === "string") clipboard.writeText(text);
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
    return win ? changeDbFolder(win, reset === true) : { status: "cancelled" };
  });
  ipcMain.handle("storage:change-backup", (event, reset: unknown) => {
    const win = senderWindow(event);
    return win ? changeBackupFolder(win, reset === true) : { status: "cancelled" };
  });
  ipcMain.handle("storage:open-db", () => {
    void shell.openPath(getDbDir());
  });

  ipcMain.handle("backup:open-folder", () => {
    void shell.openPath(getBackupDir());
  });
}
