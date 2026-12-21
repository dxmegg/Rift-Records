import { contextBridge, ipcRenderer, webFrame } from "electron";
import type { DataDownloadOptions, DataDownloadState } from "../shared/data-download";
import type { JobsUpdate } from "../shared/jobs";
import type { BrowseQuery } from "../shared/table-browser";
import type { ConfirmRequest } from "../shared/confirm";
import type { RepairToolId } from "../shared/repairs";
import type {
  DeathSummaryFilter,
  ScanMode,
  BackfillProgress,
  GamesUpdate,
  BackfillResult,
  ChampionChallengeAggregates,
  ChampionDetailStats,
  ActivityHeatmapDay,
  ChampionStatBaseline,
  ChampionKillDeathPosition,
  ChampionRoleStat,
  ChampionTimelineAverages,
  ChampionWeeklyMetrics,
  ElectronAPI,
  LcuStatus,
  MatchFilters,
  HomeAccountFilter,
  HomeTimePeriod,
  ExportProgress,
  ImportProgress,
  OwnedItemStats,
  OwnedItemStatsResult,
  ChampionTeamObjectives,
  TrendsRange,
  EditCommand,
  EditMenuRequest,
} from "../shared/api";

// Annotated rather than inferred, so the compiler checks this object against
// the contract the renderer calls through. Written freehand the two could
// disagree silently, and the disagreement surfaces as a call failing at
// runtime instead of as a build error.
//
// The annotation is also what gives call sites their return types: every
// method here returns ipcRenderer.invoke(...), which is Promise<any>.
const api: ElectronAPI = {
  getMatchHistory: (limit: number, offset: number, filters?: MatchFilters) =>
    ipcRenderer.invoke("db:match-history", limit, offset, filters),

  getMatchSummary: (filters?: MatchFilters) => ipcRenderer.invoke("db:match-summary", filters),

  getMatchFilterOptions: (
    filters?: Pick<MatchFilters, "championId" | "patch" | "queue" | "account">,
  ) => ipcRenderer.invoke("db:match-filters", filters),

  getStoredQueues: () => ipcRenderer.invoke("db:stored-queues"),

  getMatchDetail: (gameId: number, account?: string) =>
    ipcRenderer.invoke("db:match-detail", gameId, account),

  getTimeline: (gameId: number) => ipcRenderer.invoke("db:timeline-get", gameId),

  getChampionTimelineAverages: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
  ): Promise<ChampionTimelineAverages> =>
    ipcRenderer.invoke("db:champion-timeline-averages", championId, patch, queue, account),

  getChampionKillDeathPositions: (
    championId: number,
    limit?: number,
    account?: string,
  ): Promise<ChampionKillDeathPosition[]> =>
    ipcRenderer.invoke("db:champion-kill-death-positions", championId, limit, account),

  reparseTimelines: (limit: number): Promise<number> =>
    ipcRenderer.invoke("db:timeline-reparse", limit),

  onExportProgress: (callback: (progress: ExportProgress) => void) => {
    const handler = (_event: unknown, progress: ExportProgress) => callback(progress);
    ipcRenderer.on("data:export-progress", handler);
    return () => ipcRenderer.removeListener("data:export-progress", handler);
  },

  onImportProgress: (callback: (progress: ImportProgress) => void) => {
    const handler = (_event: unknown, progress: ImportProgress) => callback(progress);
    ipcRenderer.on("data:import-progress", handler);
    return () => ipcRenderer.removeListener("data:import-progress", handler);
  },

  toggleFavorite: (gameId: number) => ipcRenderer.invoke("db:toggle-favorite", gameId),

  getChampionStats: (
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) => ipcRenderer.invoke("db:champion-stats", patch, queue, account, timePeriod),

  getActivityHeatmap: (
    account?: string,
    timePeriod?: HomeTimePeriod,
    queue?: number,
  ): Promise<ActivityHeatmapDay[]> =>
    ipcRenderer.invoke("db:activity-heatmap", account, timePeriod, queue),

  getChampionDetailStats: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ): Promise<ChampionDetailStats> =>
    ipcRenderer.invoke("db:champion-detail-stats", championId, patch, queue, account, timePeriod),

  getChampionChallengeAggregates: (
    puuid: string,
    championId: number,
  ): Promise<ChampionChallengeAggregates> =>
    ipcRenderer.invoke("db:get-champion-challenge-aggregates", puuid, championId),

  getChampionTeamObjectives: (puuid: string, championId: number): Promise<ChampionTeamObjectives> =>
    ipcRenderer.invoke("db:get-champion-team-objectives", puuid, championId),

  getChampionStatBaseline: (
    championId: number,
    patch?: string,
    queue?: number,
    account?: string,
  ): Promise<ChampionStatBaseline> =>
    ipcRenderer.invoke("db:champion-stat-baseline", championId, patch, queue, account),

  getChampionQueueStats: (
    championId: number | null,
    account?: string,
    queue?: number,
    patch?: string,
    timePeriod?: HomeTimePeriod,
  ) => ipcRenderer.invoke("db:champion-queue-stats", championId, account, queue, patch, timePeriod),

  getChampionRoleStats: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ): Promise<ChampionRoleStat[]> =>
    ipcRenderer.invoke("db:champion-role-stats", championId, patch, queue, account, timePeriod),

  getChampionKeystones: (
    championId: number | null,
    account?: string,
    timePeriod?: HomeTimePeriod,
    queue?: number,
    patch?: string,
  ) => ipcRenderer.invoke("db:champion-keystones", championId, account, timePeriod, queue, patch),

  getChampionRuneStats: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
  ) => ipcRenderer.invoke("db:champion-rune-stats", championId, patch, queue, account),

  getChampionWeeklyWinRate: (
    championId: number | null,
    account?: string,
    queue?: number,
    patch?: string,
    timePeriod?: HomeTimePeriod,
  ) =>
    ipcRenderer.invoke("db:champion-weekly-winrate", championId, account, queue, patch, timePeriod),

  getChampionWeeklyMetrics: (
    championId: number,
    patch?: string,
    queue?: string,
    account?: string,
  ): Promise<ChampionWeeklyMetrics[]> =>
    ipcRenderer.invoke("db:champion-weekly-metrics", championId, patch, queue, account),

  getChampionMatchupList: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    days?: number,
  ) =>
    ipcRenderer.invoke(
      "db:champion-matchup-list",
      championId,
      patch,
      queue,
      account,
      timePeriod,
      days,
    ),

  getChampionAllyStats: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) => ipcRenderer.invoke("db:champion-ally-stats", championId, patch, queue, account, timePeriod),

  getOtherPlayersStats: (queue?: number) => ipcRenderer.invoke("db:other-players-stats", queue),

  getAugmentStats: (
    championId?: number,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) => ipcRenderer.invoke("db:augment-stats", championId, patch, queue, account, timePeriod),

  getAugmentDetail: (augmentId: number, patch?: string, queue?: number, account?: string) =>
    ipcRenderer.invoke("db:augment-detail", augmentId, patch, queue, account),

  getAugmentStatsDetailed: (patch?: string, queue?: number, account?: string) =>
    ipcRenderer.invoke("db:augment-stats-detailed", patch, queue, account),

  getDashboard: (
    filters?: Pick<MatchFilters, "championId" | "patch" | "queue" | "account" | "timePeriod">,
  ) => ipcRenderer.invoke("db:dashboard", filters),

  getHomeDashboard: (
    account: HomeAccountFilter,
    timePeriod: HomeTimePeriod,
    queue: number | number[] | undefined,
  ) => ipcRenderer.invoke("db:home-dashboard", account, timePeriod, queue),

  getHomeMatchList: (
    account: HomeAccountFilter,
    queue: number | number[] | undefined,
    limit: number,
  ) => ipcRenderer.invoke("db:home-match-list", account, queue, limit),

  getLastGame: (account: string, queue: number | undefined, versus?: "everyone" | "mine") =>
    ipcRenderer.invoke("db:last-game", account, queue, versus),

  getChampionMatchHistory: (
    championId: number | null,
    limit: number,
    offset: number,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) =>
    ipcRenderer.invoke(
      "db:champion-match-history",
      championId,
      limit,
      offset,
      patch,
      queue,
      account,
      timePeriod,
    ),

  getChampionRecords: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) => ipcRenderer.invoke("db:champion-records", championId, patch, queue, account, timePeriod),

  refreshGames: () => ipcRenderer.invoke("lcu:refresh"),

  getProfileData: (gameName: string, tagLine: string, platform: string, force = false) =>
    ipcRenderer.invoke("riot:profile", gameName, tagLine, platform, force),
  startDataDownload: (options: DataDownloadOptions) =>
    ipcRenderer.invoke("data-download:start", options),
  continueDataDownload: () => ipcRenderer.invoke("data-download:continue"),
  getDataDownloadState: () => ipcRenderer.invoke("data-download:state"),
  preflightDataDownload: (options: DataDownloadOptions) =>
    ipcRenderer.invoke("data-download:preflight", options),
  planDataDownload: (options: DataDownloadOptions) =>
    ipcRenderer.invoke("data-download:plan", options),
  planSmartFill: (options: DataDownloadOptions) =>
    ipcRenderer.invoke("data-download:smart-plan", options),
  onSmartPlanProgress: (callback: (text: string) => void) => {
    const handler = (_event: unknown, text: string) => callback(text);
    ipcRenderer.on("data-download:smart-plan-progress", handler);
    return () => ipcRenderer.removeListener("data-download:smart-plan-progress", handler);
  },
  onDataDownloadUpdate: (callback: (update: DataDownloadState) => void) => {
    const handler = (_event: unknown, update: DataDownloadState) => callback(update);
    ipcRenderer.on("data-download:update", handler);
    return () => ipcRenderer.removeListener("data-download:update", handler);
  },

  getJobsState: () => ipcRenderer.invoke("jobs:state"),
  stopJob: (id: string) => ipcRenderer.invoke("jobs:stop", id),
  pauseJob: (id: string) => ipcRenderer.invoke("jobs:pause", id),
  resumeJob: (id: string) => ipcRenderer.invoke("jobs:resume", id),
  onJobsUpdate: (callback: (update: JobsUpdate) => void) => {
    const handler = (_event: unknown, update: JobsUpdate) => callback(update);
    ipcRenderer.on("jobs:update", handler);
    return () => ipcRenderer.removeListener("jobs:update", handler);
  },

  cancelBackfill: () => ipcRenderer.invoke("lcu:cancel-backfill"),

  isBackfillRunning: () => ipcRenderer.invoke("lcu:backfill-running"),

  isAppBusy: () => ipcRenderer.invoke("app:busy"),

  onAppBusy: (callback: (busy: boolean) => void) => {
    const handler = (_event: unknown, busy: boolean) => callback(busy);
    ipcRenderer.on("app:busy", handler);
    return () => ipcRenderer.removeListener("app:busy", handler);
  },

  onBackfillDone: (callback: (result: BackfillResult | { error: string }) => void) => {
    const handler = (_event: unknown, result: BackfillResult | { error: string }) =>
      callback(result);
    ipcRenderer.on("lcu:backfill-done", handler);
    return () => ipcRenderer.removeListener("lcu:backfill-done", handler);
  },

  onBackfillProgress: (callback: (progress: BackfillProgress) => void) => {
    const handler = (_event: unknown, progress: BackfillProgress) => callback(progress);
    ipcRenderer.on("lcu:backfill-progress", handler);
    return () => ipcRenderer.removeListener("lcu:backfill-progress", handler);
  },

  getLcuStatus: () => ipcRenderer.invoke("lcu:status"),
  getLiveGame: () => ipcRenderer.invoke("lcu:live-game"),
  getLiveFull: () => ipcRenderer.invoke("lcu:live-full"),
  getLiveHistory: () => ipcRenderer.invoke("lcu:live-history"),
  getLiveSession: () => ipcRenderer.invoke("lcu:live-session"),
  getStatRecords: (filters?: {
    championId?: number;
    stat?: string;
    queueId?: number;
    excludeGameId?: number;
  }) => ipcRenderer.invoke("stats:records", filters),
  getGameStatPeaks: (gameId: number) => ipcRenderer.invoke("stats:game-peaks", gameId),
  getGameLiveData: (gameId: number) => ipcRenderer.invoke("stats:game-live", gameId),
  getPostGameData: () => ipcRenderer.invoke("stats:post-game"),
  getChampionDataVersion: () => ipcRenderer.invoke("dragon:version"),

  getChampionData: () => ipcRenderer.invoke("dragon:champions"),

  getQueueNames: () => ipcRenderer.invoke("dragon:queue-names"),

  getAugmentData: (patch?: string) => ipcRenderer.invoke("dragon:augments", patch),

  resolveAugmentIcon: (id: number, patch?: string) =>
    ipcRenderer.invoke("dragon:augment-icon", id, patch),
  cacheDragonAsset: (remoteUrl: string) => ipcRenderer.invoke("dragon:asset-cache", remoteUrl),
  getItemData: (patch?: string) => ipcRenderer.invoke("dragon:items", patch),

  getSummonerSpellData: () => ipcRenderer.invoke("dragon:summoner-spells"),
  getDeathSummary: (filter: DeathSummaryFilter) => ipcRenderer.invoke("db:death-summary", filter),
  onDeathProgress: (callback: (progress: { done: number; total: number }) => void) => {
    const handler = (_event: unknown, progress: { done: number; total: number }) =>
      callback(progress);
    ipcRenderer.on("db:death-progress", handler);
    return () => ipcRenderer.removeListener("db:death-progress", handler);
  },
  getChampionAbilities: (championIds: number[]) =>
    ipcRenderer.invoke("dragon:champion-abilities", championIds),

  getChampionSkins: (championId: number) => ipcRenderer.invoke("dragon:champion-skins", championId),

  getChampionItemStats: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
  ) => ipcRenderer.invoke("db:champion-item-stats", championId, patch, queue, account),

  getChampionSkillOrders: (championId: number, patch?: string, queue?: number, account?: string) =>
    ipcRenderer.invoke("db:champion-skill-orders", championId, patch, queue, account),

  getTeammateStats: (
    queue?: number,
    relation?: "friends" | "enemies",
    timePeriod?: HomeTimePeriod,
  ) => ipcRenderer.invoke("db:teammate-stats", queue, relation, timePeriod),
  getTeammateGroups: (queue?: number) => ipcRenderer.invoke("db:teammate-groups", queue),
  getScoreSpread: (queue: number, champion: number, puuid?: string) =>
    ipcRenderer.invoke("db:score-spread", queue, champion, puuid),
  getScoreParts: (gameId: number, participantId?: number, account?: string) =>
    ipcRenderer.invoke("db:score-parts", gameId, participantId, account),
  getMatchInsights: (queue?: number, account?: string, days?: number) =>
    ipcRenderer.invoke("db:match-insights", queue, account, days),

  getTeammateChampions: (queue?: number, relation?: "friends" | "enemies") =>
    ipcRenderer.invoke("db:get-teammate-champions", queue, relation),

  getTeammateDetail: (key: string, queue?: number, relation?: "friends" | "enemies") =>
    ipcRenderer.invoke("db:teammate-detail", key, queue, relation),
  getOwnedItemStats: (
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ): Promise<OwnedItemStatsResult & OwnedItemStats[]> =>
    ipcRenderer.invoke("db:owned-item-stats", patch, queue, account, timePeriod),
  getOwnedRuneStats: (queue?: number, patch?: string, account?: string) =>
    ipcRenderer.invoke("db:owned-rune-stats", queue, patch, account),
  getRuneData: () => ipcRenderer.invoke("dragon:runes"),
  getRuneTrees: () => ipcRenderer.invoke("dragon:rune-trees"),
  getOwnedItemDetail: (itemIds: number[], patch?: string, queue?: number, account?: string) =>
    ipcRenderer.invoke("db:owned-item-detail", itemIds, patch, queue, account),

  getTrends: (queue?: number, account?: string, timePeriod?: TrendsRange, patch?: string) =>
    ipcRenderer.invoke("db:trends", queue, account, timePeriod, patch),

  getTrendsAugments: (queue?: number, account?: string, timePeriod?: TrendsRange) =>
    ipcRenderer.invoke("db:trends-augments", queue, account, timePeriod),

  getRecords: (queue?: number, account?: string) =>
    ipcRenderer.invoke("db:records", queue, account),

  getGlobalChampionDetail: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) =>
    ipcRenderer.invoke("db:global-champion-detail", championId, patch, queue, account, timePeriod),

  getAllSummonerPuuids: () => ipcRenderer.invoke("db:all-summoner-puuids"),
  listAccountsWithData: (scope?: { queue?: number | number[]; timePeriod?: HomeTimePeriod }) =>
    ipcRenderer.invoke("db:list-accounts", scope),
  getAccountSnapshot: (puuid: string) => ipcRenderer.invoke("db:get-account-snapshot", puuid),
  getCurrentPuuid: () => ipcRenderer.invoke("lcu:current-puuid"),

  getSavedSummoners: () => ipcRenderer.invoke("db:saved-summoners"),
  deleteSummoner: (puuid: string) => ipcRenderer.invoke("db:delete-summoner", puuid),

  getProfile: () => ipcRenderer.invoke("db:profile"),
  getCurrentSummonerProfileIcon: () => ipcRenderer.invoke("lcu:current-summoner-icon"),
  getCurrentSummoner: () => ipcRenderer.invoke("lcu:current-summoner"),
  getProfileExtras: () => ipcRenderer.invoke("lcu:profile-extras"),
  getDebugEnabled: () => ipcRenderer.invoke("dbg:get"),
  setDebugEnabled: (enabled: boolean) => ipcRenderer.invoke("dbg:set", enabled),

  onStatusChanged: (callback: (status: LcuStatus) => void) => {
    const handler = (_event: unknown, status: LcuStatus) => callback(status);
    ipcRenderer.on("lcu:status-changed", handler);
    return () => ipcRenderer.removeListener("lcu:status-changed", handler);
  },

  onGamesUpdated: (callback: (update: GamesUpdate) => void) => {
    // Other senders pass nothing: no game to announce
    const handler = (_event: unknown, update?: GamesUpdate) => callback(update ?? { added: [] });
    ipcRenderer.on("lcu:games-updated", handler);
    return () => ipcRenderer.removeListener("lcu:games-updated", handler);
  },

  onEditMenu: (callback: (request: EditMenuRequest) => void) => {
    const handler = (_event: unknown, request: EditMenuRequest) => callback(request);
    ipcRenderer.on("edit-menu:open", handler);
    return () => ipcRenderer.removeListener("edit-menu:open", handler);
  },
  runEdit: (command: EditCommand) => ipcRenderer.invoke("edit-menu:run", command),

  onConfirmAsk: (callback: (request: ConfirmRequest) => void) => {
    const handler = (_event: unknown, request: ConfirmRequest) => callback(request);
    ipcRenderer.on("confirm:ask", handler);
    return () => ipcRenderer.removeListener("confirm:ask", handler);
  },
  answerConfirm: (id: number, response: number) =>
    ipcRenderer.invoke("confirm:answer", id, response),
  confirmReady: () => ipcRenderer.send("confirm:ready"),

  getSetting: (key: string) => ipcRenderer.invoke("settings:get", key),

  isAutoStartSupported: () => ipcRenderer.invoke("autostart:supported"),

  setSetting: (key: string, value: string) => ipcRenderer.invoke("settings:set", key, value),
  setZoom: (factor: number) => webFrame.setZoomFactor(factor),

  exportData: () => ipcRenderer.invoke("data:export"),
  getDbStats: () => ipcRenderer.invoke("data:get-db-stats"),
  getAchievementTotals: (queue?: number, account?: string) =>
    ipcRenderer.invoke("db:achievement-totals", queue, account),
  getChallenges: () => ipcRenderer.invoke("lcu:challenges"),

  importData: (): Promise<{
    success: boolean;
    imported?: number;
    total?: number;
    skipped?: number;
    skippedTimelines?: number;
    error?: string;
  }> => ipcRenderer.invoke("data:import"),

  listBackups: () => ipcRenderer.invoke("backup:list"),
  getAccountData: () => ipcRenderer.invoke("accounts:data"),
  getStaticDataState: () => ipcRenderer.invoke("static:state"),
  refreshStaticData: () => ipcRenderer.invoke("static:refresh"),
  refreshAccountData: (puuids: string[] | null) =>
    ipcRenderer.invoke("accounts:refresh-data", puuids),
  verifyBackup: (file: string) => ipcRenderer.invoke("backup:verify", file),
  compareBackup: (file: string) => ipcRenderer.invoke("backup:compare", file),

  createBackup: () => ipcRenderer.invoke("backup:create"),

  restoreBackup: (file: string) => ipcRenderer.invoke("backup:restore", file),

  getRecoveryReport: () => ipcRenderer.invoke("backup:recovery-report"),

  openBackupFolder: () => ipcRenderer.invoke("backup:open-folder"),

  getStorageInfo: () => ipcRenderer.invoke("storage:info"),
  scanMissingData: (options: {
    puuid: string | null;
    puuids?: string[];
    everything?: boolean;
    mode?: ScanMode;
    queue?: number;
    only?: string;
  }) => ipcRenderer.invoke("db:scan-missing", options),
  countCoverage: () => ipcRenderer.invoke("scan:coverage"),
  getLastCoverage: () => ipcRenderer.invoke("scan:coverage-last"),
  measureDatabase: () => ipcRenderer.invoke("maintenance:measure"),
  getLastMeasure: () => ipcRenderer.invoke("maintenance:last"),
  getTableSchema: () => ipcRenderer.invoke("tables:schema"),
  countTableRows: (table: string) => ipcRenderer.invoke("tables:count", table),
  browseTable: (query: BrowseQuery, showIds: boolean) =>
    ipcRenderer.invoke("tables:browse", query, showIds),
  getCompactState: () => ipcRenderer.invoke("maintenance:compact-state"),
  setCompactPending: (on: boolean) => ipcRenderer.invoke("maintenance:compact", on),
  repairPlan: (checks: string[]) => ipcRenderer.invoke("repair:plan", checks),
  runRepair: (checks: string[], gameId?: number) =>
    ipcRenderer.invoke("repair:run", checks, gameId),
  inspectorRaw: (gameId: number) => ipcRenderer.invoke("inspector:raw", gameId),
  deleteGame: (gameId: number) => ipcRenderer.invoke("inspector:delete", gameId),
  runRepairTool: (id: RepairToolId) => ipcRenderer.invoke("repair:tool", id),
  inspectGame: (gameId: number) => ipcRenderer.invoke("db:inspect-game", gameId),
  getDiagnostics: (probe: boolean) => ipcRenderer.invoke("app:diagnostics", probe),
  sendReport: () => ipcRenderer.invoke("app:send-report"),
  getDatabaseFacts: () => ipcRenderer.invoke("db:facts"),
  copyText: (text: string) => ipcRenderer.invoke("app:copy-text", text),
  saveReport: (text: string, data: unknown) => ipcRenderer.invoke("app:save-report", text, data),
  openLogsFolder: () => ipcRenderer.invoke("app:open-logs-folder"),
  openProgramFolder: () => ipcRenderer.invoke("app:open-program-folder"),
  changeDbFolder: (reset: boolean) => ipcRenderer.invoke("storage:change-db", reset),
  changeBackupFolder: (reset: boolean) => ipcRenderer.invoke("storage:change-backup", reset),
  openDbFolder: () => ipcRenderer.invoke("storage:open-db"),

  getVersion: () => ipcRenderer.invoke("app:version"),

  checkForUpdate: () => ipcRenderer.invoke("app:check-update"),

  cancelDownload: () => ipcRenderer.invoke("app:cancel-download"),
  downloadUpdate: (assetUrl: string) => ipcRenderer.invoke("app:download-update", assetUrl),

  onUpdateProgress: (callback: (progress: import("../shared/api").UpdateProgress) => void) => {
    const handler = (_event: unknown, progress: import("../shared/api").UpdateProgress) =>
      callback(progress);
    ipcRenderer.on("update:progress", handler);
    return () => ipcRenderer.removeListener("update:progress", handler);
  },

  openUrl: (url: string) => ipcRenderer.invoke("app:open-url", url),

  minimizeWindow: () => ipcRenderer.invoke("window:minimize"),

  toggleMaximizeWindow: () => ipcRenderer.invoke("window:toggle-maximize"),

  closeWindow: () => ipcRenderer.invoke("window:close"),

  isWindowMaximized: () => ipcRenderer.invoke("window:is-maximized"),

  onMaximizedChanged: (callback: (maximized: boolean) => void) => {
    const handler = (_event: unknown, maximized: boolean) => callback(maximized);
    ipcRenderer.on("window:maximized-changed", handler);
    return () => ipcRenderer.removeListener("window:maximized-changed", handler);
  },
};

contextBridge.exposeInMainWorld("api", api);
