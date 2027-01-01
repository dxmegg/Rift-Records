import { contextBridge, ipcRenderer, webFrame } from "electron";
import type { DataDownloadOptions, DataDownloadState } from "../shared/data-download";
import type { JobsUpdate } from "../shared/jobs";
import type { BrowseQuery } from "../shared/table-browser";
import type { ConfirmRequest } from "../shared/confirm";
import type { RepairToolId } from "../shared/repairs";
import type { LadderMode, LadderPeriod } from "../shared/ladder";
import type {
  DeathSummaryFilter,
  ScanMode,
  BackfillProgress,
  GamesUpdate,
  BackfillResult,
  ChampionDetailStats,
  ActivityHeatmapDay,
  ChampionRoleStat,
  ElectronAPI,
  LcuStatus,
  MatchFilters,
  HomeAccountFilter,
  HomeTimePeriod,
  TeammatePick,
  ExportProgress,
  ImportProgress,
  OwnedItemStats,
  OwnedItemStatsResult,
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
  getPresenceSharing: () => ipcRenderer.invoke("presence:setting"),
  setPresenceSharing: (enabled) => ipcRenderer.invoke("presence:set", enabled),
  onPresenceSharingChanged: (callback) => {
    const handler = (_event: unknown, enabled: boolean) => callback(enabled);
    ipcRenderer.on("presence:changed", handler);
    return () => ipcRenderer.removeListener("presence:changed", handler);
  },
  getMatchHistory: (limit, offset, filters, refresh) =>
    ipcRenderer.invoke("db:match-history", limit, offset, filters, refresh),

  getMatchSummary: (filters?: MatchFilters) => ipcRenderer.invoke("db:match-summary", filters),

  getMatchFilterOptions: (
    filters?: Pick<MatchFilters, "championId" | "patch" | "queue" | "account">,
  ) => ipcRenderer.invoke("db:match-filters", filters),

  getStoredQueues: () => ipcRenderer.invoke("db:stored-queues"),

  getMatchDetail: (gameId: number, account?: string) =>
    ipcRenderer.invoke("db:match-detail", gameId, account),
  openClip: (gameId: number, name: string) => ipcRenderer.invoke("files:open-clip", gameId, name),

  getTimeline: (gameId: number) => ipcRenderer.invoke("db:timeline-get", gameId),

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
  getMatchAnnotations: (gameId: number) => ipcRenderer.invoke("db:match-annotations", gameId),
  getMatchTags: () => ipcRenderer.invoke("db:match-tags"),
  saveMatchAnnotations: (
    gameId: number,
    input: Parameters<ElectronAPI["saveMatchAnnotations"]>[1],
  ) => ipcRenderer.invoke("db:save-match-annotations", gameId, input),

  getChampionStats: (
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) => ipcRenderer.invoke("db:champion-stats", patch, queue, account, timePeriod, position),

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
    position?: string,
  ): Promise<ChampionDetailStats> =>
    ipcRenderer.invoke(
      "db:champion-detail-stats",
      championId,
      patch,
      queue,
      account,
      timePeriod,
      position,
    ),

  getChampionQueueStats: (
    championId: number | null,
    account?: string,
    queue?: number,
    patch?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) =>
    ipcRenderer.invoke(
      "db:champion-queue-stats",
      championId,
      account,
      queue,
      patch,
      timePeriod,
      position,
    ),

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
    position?: string,
  ) =>
    ipcRenderer.invoke(
      "db:champion-keystones",
      championId,
      account,
      timePeriod,
      queue,
      patch,
      position,
    ),

  getChampionWeeklyWinRate: (
    championId: number | null,
    account?: string,
    queue?: number,
    patch?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) =>
    ipcRenderer.invoke(
      "db:champion-weekly-winrate",
      championId,
      account,
      queue,
      patch,
      timePeriod,
      position,
    ),

  getChampionMatchupList: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    days?: number,
    position?: string,
  ) =>
    ipcRenderer.invoke(
      "db:champion-matchup-list",
      championId,
      patch,
      queue,
      account,
      timePeriod,
      days,
      position,
    ),

  getChampionAllyStats: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) =>
    ipcRenderer.invoke(
      "db:champion-ally-stats",
      championId,
      patch,
      queue,
      account,
      timePeriod,
      position,
    ),

  getOtherPlayersStats: (queue?: number) => ipcRenderer.invoke("db:other-players-stats", queue),

  getAugmentStats: (
    championId?: number,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) =>
    ipcRenderer.invoke("db:augment-stats", championId, patch, queue, account, timePeriod, position),

  getAugmentDetail: (
    augmentId: number,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) => ipcRenderer.invoke("db:augment-detail", augmentId, patch, queue, account, timePeriod),

  getAugmentStatsDetailed: (
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) => ipcRenderer.invoke("db:augment-stats-detailed", patch, queue, account, timePeriod),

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
    position?: string,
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
      position,
    ),

  getChampionRecords: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) =>
    ipcRenderer.invoke(
      "db:champion-records",
      championId,
      patch,
      queue,
      account,
      timePeriod,
      position,
    ),

  refreshGames: () => ipcRenderer.invoke("lcu:refresh"),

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
  getLiveFull: () => ipcRenderer.invoke("lcu:live-full"),
  getLiveHistory: (hydratedGameId?: number) =>
    ipcRenderer.invoke("lcu:live-history", hydratedGameId),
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
  getKillMap: (filter: DeathSummaryFilter) => ipcRenderer.invoke("db:kill-map", filter),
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

  getChampionItemStats: (championId: number, patch?: string, queue?: number, account?: string) =>
    ipcRenderer.invoke("db:champion-item-stats", championId, patch, queue, account),

  getTierList: (queue: number, patch?: string) => ipcRenderer.invoke("db:tier-list", queue, patch),

  getAugmentTierList: (queue: number, patch?: string) =>
    ipcRenderer.invoke("db:augment-tier-list", queue, patch),

  getItemTierList: (queue: number, patch?: string) =>
    ipcRenderer.invoke("db:item-tier-list", queue, patch),

  getRuneTierList: (queue: number, patch?: string) =>
    ipcRenderer.invoke("db:rune-tier-list", queue, patch),

  getChampionMeta: (championId: number, queue: number, patch?: string) =>
    ipcRenderer.invoke("db:champion-meta", championId, queue, patch),

  getChampionBuilds: (championId: number, queue: number, patch?: string) =>
    ipcRenderer.invoke("db:champion-builds", championId, queue, patch),
  getOwnedBuildComparison: (filters: Parameters<ElectronAPI["getOwnedBuildComparison"]>[0]) =>
    ipcRenderer.invoke("db:owned-build-comparison", filters),

  getChampionSkillOrders: (championId: number, patch?: string, queue?: number, account?: string) =>
    ipcRenderer.invoke("db:champion-skill-orders", championId, patch, queue, account),

  getTeammateStats: (
    queue?: number,
    relation?: "friends" | "enemies",
    timePeriod?: HomeTimePeriod,
    account?: string,
    pick?: TeammatePick,
  ) => ipcRenderer.invoke("db:teammate-stats", queue, relation, timePeriod, account, pick),
  getTeammateGroup: (id: string, queue?: number, timePeriod?: HomeTimePeriod, account?: string) =>
    ipcRenderer.invoke("db:teammate-group", id, queue, timePeriod, account),
  getFriendImpact: (key: string, queue?: number, timePeriod?: HomeTimePeriod, account?: string) =>
    ipcRenderer.invoke("db:friend-impact", key, queue, timePeriod, account),
  getTeammateGroups: (queue?: number, timePeriod?: HomeTimePeriod, account?: string) =>
    ipcRenderer.invoke("db:teammate-groups", queue, timePeriod, account),
  getScoreSpread: (queue: number, champion: number, puuid?: string) =>
    ipcRenderer.invoke("db:score-spread", queue, champion, puuid),
  getScoreParts: (gameId: number, participantId?: number, account?: string) =>
    ipcRenderer.invoke("db:score-parts", gameId, participantId, account),
  getMatchInsights: (queue?: number, account?: string, days?: number) =>
    ipcRenderer.invoke("db:match-insights", queue, account, days),

  getTeammateChampions: (
    queue?: number,
    relation?: "friends" | "enemies",
    timePeriod?: HomeTimePeriod,
    account?: string,
  ) => ipcRenderer.invoke("db:get-teammate-champions", queue, relation, timePeriod, account),

  getTeammateDetail: (
    key: string,
    queue?: number,
    relation?: "friends" | "enemies",
    timePeriod?: HomeTimePeriod,
    account?: string,
  ) => ipcRenderer.invoke("db:teammate-detail", key, queue, relation, timePeriod, account),
  getOwnedItemStats: (
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ): Promise<OwnedItemStatsResult & OwnedItemStats[]> =>
    ipcRenderer.invoke("db:owned-item-stats", patch, queue, account, timePeriod),
  getOwnedRunePages: (queue?: number, patch?: string, account?: string) =>
    ipcRenderer.invoke("db:owned-rune-pages", queue, patch, account),
  getRuneHistory: (queue?: number, patch?: string, account?: string) =>
    ipcRenderer.invoke("db:rune-history", queue, patch, account),
  getRuneData: () => ipcRenderer.invoke("dragon:runes"),
  getRuneTrees: () => ipcRenderer.invoke("dragon:rune-trees"),
  getOwnedItemDetail: (
    itemIds: number[],
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) => ipcRenderer.invoke("db:owned-item-detail", itemIds, patch, queue, account, timePeriod),

  getTrends: (queue?: number, account?: string, timePeriod?: TrendsRange, patch?: string) =>
    ipcRenderer.invoke("db:trends", queue, account, timePeriod, patch),
  getPatchComparison: (filters: Parameters<ElectronAPI["getPatchComparison"]>[0]) =>
    ipcRenderer.invoke("db:patch-comparison", filters),
  getPatchComparisonPatches: (account: string, queue?: number) =>
    ipcRenderer.invoke("db:patch-comparison-patches", account, queue),
  getAccountComparison: (filters: Parameters<ElectronAPI["getAccountComparison"]>[0]) =>
    ipcRenderer.invoke("db:account-comparison", filters),

  getTrendsAugments: (queue?: number, account?: string, timePeriod?: TrendsRange) =>
    ipcRenderer.invoke("db:trends-augments", queue, account, timePeriod),

  getRecapGames: (queue?: number, account?: string) =>
    ipcRenderer.invoke("db:recap-games", queue, account),

  getRecords: (queue?: number, account?: string) =>
    ipcRenderer.invoke("db:records", queue, account),

  getGlobalChampionDetail: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) =>
    ipcRenderer.invoke(
      "db:global-champion-detail",
      championId,
      patch,
      queue,
      account,
      timePeriod,
      position,
    ),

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
  getChampionMastery: (championId: number) =>
    ipcRenderer.invoke("lcu:champion-mastery", championId),
  getDebugEnabled: () => ipcRenderer.invoke("dbg:get"),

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
  getStartupSettings: (keys: string[]) => ipcRenderer.invoke("settings:startup", keys),
  getPersonalGoals: () => ipcRenderer.invoke("db:personal-goals"),
  updatePersonalGoal: (...args: Parameters<ElectronAPI["updatePersonalGoal"]>) =>
    ipcRenderer.invoke("db:update-personal-goal", ...args),

  isAutoStartSupported: () => ipcRenderer.invoke("autostart:supported"),
  isLadderAvailable: () => ipcRenderer.invoke("ladder:available"),
  getLeaderboard: (period: LadderPeriod, mode: LadderMode) =>
    ipcRenderer.invoke("ladder:leaderboard", period, mode),
  getLadderRecords: (period: LadderPeriod, mode: LadderMode) =>
    ipcRenderer.invoke("ladder:records", period, mode),

  setSetting: (key: string, value: string) => ipcRenderer.invoke("settings:set", key, value),
  setZoom: (factor: number) => webFrame.setZoomFactor(factor),

  exportData: () => ipcRenderer.invoke("data:export"),
  getDbStats: () => ipcRenderer.invoke("data:get-db-stats"),
  getAchievementTotals: (queue?: number, account?: string, without?: number) =>
    ipcRenderer.invoke("db:achievement-totals", queue, account, without),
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
  copyImage: (area: { x: number; y: number; width: number; height: number }) =>
    ipcRenderer.invoke("app:copy-image", area),
  saveMatchPng: (area: Parameters<ElectronAPI["saveMatchPng"]>[0]) =>
    ipcRenderer.invoke("app:save-match-png", area),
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
