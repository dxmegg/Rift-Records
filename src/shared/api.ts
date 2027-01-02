import type { ReplayStats, TradeOffer } from "./match-extras";
import type { MatchPngCapture } from "./match-png";
import type { MatchAnnotations } from "./match-annotations";
import type { PersonalGoalInput, PersonalGoalsState } from "./personal-goals";
import type { summarizeSession } from "./session";
import type { RuneHistoryGame } from "./rune-history";
// The IPC contract: every shape that crosses the preload bridge, and the
// ElectronAPI interface the bridge is checked against. It lives in shared/ so
// src/preload can import it without the bridge depending on the display layer.
// src/renderer/lib/types.ts re-exports all of it, so renderer imports are
// unchanged.

import type { Leaderboard, LadderMode, LadderPeriod, LadderRecords } from "./ladder";
import type { LastGame } from "./lastGame";
import type {
  DataDownloadOptions,
  DataDownloadState,
  DownloadVerify,
  StepPlan,
  PreflightCheck,
} from "./data-download";
import type { JobsState, JobsUpdate } from "./jobs";
import type { SmartFillPlan } from "./source-capabilities";
import type { ConfirmRequest } from "./confirm";
import type { RepairAction } from "./repair-plan";
import type { RepairToolId } from "./repairs";
import type { CountRow } from "./backup-compare";
import type { SavedAccountData } from "./account-data";
import type { StaticSet } from "./static-data";
import type { QueueCounts } from "./coverage";
import type { BrowseQuery, TableSchema } from "./table-browser";

export interface GameRecord {
  game_id: number;
  queue_id: number;
  game_mode: string;
  game_creation: number;
  game_duration: number;
  is_remake?: number;
  puuid?: string;
  game_version?: string | null;
}

export interface PlayerStatsRecord {
  score?: number | null;
  score_badge?: "MVP" | "ACE" | null;
  score_breakdown_json?: string | null;
  game_id: number;
  champion_id: number;
  win: number;
  kills: number;
  deaths: number;
  assists: number;
  double_kills: number;
  triple_kills: number;
  quadra_kills: number;
  penta_kills: number;
  total_damage_dealt: number;
  total_damage_taken: number;
  gold_earned: number;
  total_heal: number;
  largest_killing_spree: number;
  item0: number | null;
  item1: number | null;
  item2: number | null;
  item3: number | null;
  item4: number | null;
  item5: number | null;
  item6: number | null;
}

export interface CurrentSummoner {
  puuid: string;
  gameName: string;
  tagLine: string;
  displayName: string;
  internalName: string;
  region: string;
  platform: string;
  // Absent when the client's answer lacks them; 0 is a real icon
  profileIconId?: number;
  summonerLevel?: number;
}

export interface LocalProfile {
  puuid: string | null;
  name: string | null;
  profileIcon: number | null;
  platform: string | null;
}

export interface GameAugment {
  game_id: number;
  slot: number;
  augment_id: number;
}

export type EditCommand = "cut" | "copy" | "paste" | "selectAll";

export interface EditMenuRequest {
  x: number;
  y: number;
  editable: boolean;
  canCut: boolean;
  canCopy: boolean;
  canPaste: boolean;
}

export interface MatchListItem {
  score_breakdown_json?: string | null;
  game_id: number;
  puuid?: string | null;
  queue_id: number;
  game_creation: number;
  game_duration: number;
  is_remake: number;
  // Missing on lean reads, which skip the stored payload
  surrender?: boolean;
  // The most gold the winners were behind, when it was a lot; also missing on lean reads
  gold_swing?: number | null;
  favorite: number;
  has_annotations?: number;
  champion_id: number;
  win: number;
  kills: number;
  deaths: number;
  assists: number;
  double_kills: number;
  triple_kills: number;
  quadra_kills: number;
  penta_kills: number;
  total_damage_dealt: number;
  total_damage_taken: number;
  total_heal: number;
  gold_earned: number;
  vision_score: number | null;
  item0: number | null;
  item1: number | null;
  item2: number | null;
  item3: number | null;
  item4: number | null;
  item5: number | null;
  item6: number | null;
  score: number | null;
  score_badge: "MVP" | "ACE" | null;
  augment_ids: string | null;
  rune_ids?: string | null;
  primary_style?: number | null;
  secondary_style?: number | null;
  stat_shard_ids?: string | null;
  cs?: number;
  game_version: string | null;
  game_max_dmg: number;
  game_max_taken: number;
  game_max_heal: number;
}

export type MatchSort =
  | "date"
  | "kda"
  | "kills"
  | "duration"
  | "score"
  | "damageDealt"
  | "damageTaken"
  | "healing"
  | "deaths"
  | "cs"
  | "gold"
  | "doubles"
  | "triples"
  | "quadras"
  | "pentas";

export type MatchSortDir = "asc" | "desc";

export type MultikillType = "doubles" | "triples" | "quadras" | "pentas";

export interface MatchFilters {
  // Local match history day or month, inclusive start and exclusive end
  fromMs?: number;
  untilMs?: number;
  championId?: number;
  patch?: string;
  queue?: number;
  account?: string;
  // Skips unpacking the stored payload, so cs and runes come back empty
  lean?: boolean;
  // For whole-history reads: lean, and no rating breakdown, augments or game maxima
  statsOnly?: boolean;
  sort?: MatchSort;
  sortDir?: MatchSortDir;
  multikills?: MultikillType[];
  favorites?: boolean;
  tag?: string;
  result?: "win" | "loss";
  // Won after being far behind in gold, or lost after a big lead
  turn?: "comeback" | "thrown";
  timePeriod?: HomeTimePeriod;
}

export interface MatchHistoryRefresh {
  known: number[];
  changed: number[];
}

// The record of every game a set of filters covers; remakes add to games and playtime only
export interface MatchSummary {
  games: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  assists: number;
  avgScore: number | null;
  playedSec: number;
}

export interface TrackedAccount {
  puuid: string;
  name: string | null;
  profileIcon: number | null;
}

export interface MatchFilterOptions {
  patches: string[];
  champions: number[];
  queues: number[];
  accounts: TrackedAccount[];
  hasFavorites: boolean;
}

// Per-player numbers for the match Stats tab; every one may be missing on games stored before they were kept.
export interface ParticipantDetailStats {
  // Known only for games recorded live
  premadeGroup?: number | null;
  skinName?: string | null;
  // Both only for games with a stored full summary
  accountLevel?: number | null;
  mayhem?: Record<string, number> | null;
  largestCriticalStrike?: number | null;
  trueDamageToChampions?: number | null;
  physicalDamageToChampions?: number | null;
  magicDamageToChampions?: number | null;
  totalDamageDealtAll?: number | null;
  damageToTurrets?: number | null;
  physicalDamageTaken?: number | null;
  magicDamageTaken?: number | null;
  trueDamageTaken?: number | null;
  damageSelfMitigated?: number | null;
  wardsPlaced?: number | null;
  wardsKilled?: number | null;
  visionWardsBought?: number | null;
  goldSpent?: number | null;
  minionsKilled?: number | null;
  neutralMinionsKilled?: number | null;
  turretKills?: number | null;
  turretPlatesTaken?: number | null;
  inhibitorKills?: number | null;
  champLevel?: number | null;
  totalCcDealt?: number | null;
  longestAlive?: number | null;
  killingSprees?: number | null;
  totalUnitsHealed?: number | null;
  neutralMinionsTeamJungle?: number | null;
  neutralMinionsEnemyJungle?: number | null;
  // Numbers only the end-of-game block has; null for games it was not captured for
  eog?: Record<string, number> | null;
  // What each rune counted, by rune id
  runeStats?: Record<number, number[]>;
  // The quest item of the player's role, on Summoner's Rift only
  roleItem?: number | null;
  // Only for games with a readable replay file
  replay?: ReplayStats | null;
  firstTowerKill?: boolean;
  firstTowerAssist?: boolean;
}

export interface MatchTeamRecord {
  team_id: number;
  win: number | null;
  baron_kills: number;
  dragon_kills: number;
  rift_herald_kills: number;
  horde_kills: number;
  atakhan_kills: number;
  tower_kills: number;
  inhibitor_kills: number;
  first_baron: number;
  first_dragon: number;
  first_herald: number;
  first_tower: number;
  first_blood: number;
}

// One row per player, straight from match_participants — the scoreboard no
// longer reconstructs these from a raw match payload.
export interface MatchParticipantRecord extends ParticipantDetailStats {
  score?: number | null;
  score_badge?: "MVP" | "ACE" | null;
  score_breakdown_json?: string | null;
  participantId: number;
  puuid: string | null;
  gameName: string | null;
  tagLine: string | null;
  championId: number;
  teamId: number;
  playerSubteamId: number | null;
  playerSubteamPlacement: number | null;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  doubleKills: number;
  tripleKills: number;
  quadraKills: number;
  pentaKills: number;
  totalDamageDealtToChampions: number;
  totalDamageTaken: number;
  goldEarned: number;
  totalHeal: number;
  largestKillingSpree: number;
  spell1Id: number | null;
  spell2Id: number | null;
  cs: number | null;
  runeIds: number[];
  primaryStyle: number | null;
  secondaryStyle: number | null;
  statShardIds: number[];
  items: number[];
  augments: number[];
  enemyMissingPings?: number | null;
  dangerPings?: number | null;
  onMyWayPings?: number | null;
  assistMePings?: number | null;
  getBackPings?: number | null;
  visionClearedPings?: number | null;
  needVisionPings?: number | null;
  pushPings?: number | null;
  allInPings?: number | null;
  basicPings?: number | null;
  commandPings?: number | null;
  spell1Casts?: number | null;
  spell2Casts?: number | null;
  spell3Casts?: number | null;
  spell4Casts?: number | null;
  summoner1Casts?: number | null;
  summoner2Casts?: number | null;
  totalHealOnTeammates?: number | null;
  totalDamageShieldedOnTeammates?: number | null;
  // What the Rift and Arena score systems read on top of the damage/gold/heal totals
  teamPosition?: string | null;
  visionScore?: number | null;
  timeCcOthers?: number | null;
  damageToObjectives?: number | null;
  firstBloodKill?: boolean;
  objectivesStolen?: number | null;
  challenges?: Record<string, number>;
}

// Sent on lcu:games-updated. `added` lists games that arrived on their own (after a game or
// by the poll); empty after bulk work, imports and repairs.
// If changed is absent and no games are announced, the scope of the update is unknown.
export type GamesUpdate = { added: number[]; changed?: number[] };

export interface MatchDetail {
  viewPuuid?: string | null;
  hasLiveData?: boolean;
  hasLiveStatPeaks?: boolean;
  game: GameRecord;
  stats?: PlayerStatsRecord;
  augments: GameAugment[];
  participants: MatchParticipantRecord[];
  teams?: MatchTeamRecord[];
  bans?: { team_id: number; champion_id: number }[];
  // Client data captured after the game, keyed by kind (see main/post-game.ts)
  postGame?: Record<string, unknown>;
  surrender?: boolean;
  // The most gold the winners were behind, when it was a lot
  goldSwing?: number | null;
  // File names in the client's Highlights folder
  clips?: string[];
  trades?: TradeOffer[];
  accountXp?: { earned: number; level: number; levelBefore: number } | null;
}

export interface ChampionStats {
  champion_id: number;
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  avg_kills: number;
  avg_deaths: number;
  avg_assists: number;
  avg_damage: number;
  avg_gold: number;
  // Null when none of the champion's games have a stored score
  avg_score: number | null;
  mvps: number;
  aces: number;
  double_kills: number;
  triple_kills: number;
  quadra_kills: number;
  penta_kills: number;
  avg_cs_per_min: number | null;
}

export interface ChampionDetailStats {
  // Averages of stored challenges; only the ones the games carry
  counters?: { key: string; avg: number; games: number }[];
  games: number;
  killParticipation: number; // 0-1, averaged per-game ratio
  damageShare: number; // 0-1, averaged per-game ratio
  avgDamageTaken: number;
  avgDamageTakenInWins?: number | null;
  avgDamageTakenInLosses?: number | null;
  avgHeal: number;
  avgHealInWins?: number | null;
  avgHealInLosses?: number | null;
  avgPhysicalDamageDealt: number;
  avgPhysicalDamageDealtInWins?: number | null;
  avgPhysicalDamageDealtInLosses?: number | null;
  maxPhysicalDamageDealt: number;
  maxPhysicalDamageDealtInWins?: number | null;
  maxPhysicalDamageDealtInLosses?: number | null;
  totalPhysicalDamageDealt: number;
  totalPhysicalDamageDealtInWins?: number | null;
  totalPhysicalDamageDealtInLosses?: number | null;
  avgMagicDamageDealt: number;
  avgMagicDamageDealtInWins?: number | null;
  avgMagicDamageDealtInLosses?: number | null;
  avgTrueDamageDealt?: number | null;
  avgTrueDamageDealtInWins?: number | null;
  avgTrueDamageDealtInLosses?: number | null;
  maxTrueDamageDealt?: number | null;
  maxMagicDamageDealt: number;
  maxMagicDamageDealtInWins?: number | null;
  maxMagicDamageDealtInLosses?: number | null;
  totalMagicDamageDealt: number;
  totalMagicDamageDealtInWins?: number | null;
  totalMagicDamageDealtInLosses?: number | null;
  avgPhysicalDamageTaken: number;
  avgPhysicalDamageTakenInWins?: number | null;
  avgPhysicalDamageTakenInLosses?: number | null;
  maxPhysicalDamageTaken: number;
  maxPhysicalDamageTakenInWins?: number | null;
  maxPhysicalDamageTakenInLosses?: number | null;
  totalPhysicalDamageTaken: number;
  totalPhysicalDamageTakenInWins?: number | null;
  totalPhysicalDamageTakenInLosses?: number | null;
  avgMagicDamageTaken: number;
  avgMagicDamageTakenInWins?: number | null;
  avgMagicDamageTakenInLosses?: number | null;
  maxMagicDamageTaken: number;
  maxMagicDamageTakenInWins?: number | null;
  maxMagicDamageTakenInLosses?: number | null;
  totalMagicDamageTaken: number;
  totalMagicDamageTakenInWins?: number | null;
  totalMagicDamageTakenInLosses?: number | null;
  avgTrueDamageTaken: number;
  avgTrueDamageTakenInWins?: number | null;
  avgTrueDamageTakenInLosses?: number | null;
  maxTrueDamageTaken: number;
  maxTrueDamageTakenInWins?: number | null;
  maxTrueDamageTakenInLosses?: number | null;
  totalTrueDamageTaken: number;
  totalTrueDamageTakenInWins?: number | null;
  totalTrueDamageTakenInLosses?: number | null;
  avgDamageSelfMitigated: number;
  avgDamageSelfMitigatedInWins?: number | null;
  avgDamageSelfMitigatedInLosses?: number | null;
  maxDamageSelfMitigated: number;
  maxDamageSelfMitigatedInWins?: number | null;
  maxDamageSelfMitigatedInLosses?: number | null;
  totalDamageSelfMitigated: number;
  totalDamageSelfMitigatedInWins?: number | null;
  totalDamageSelfMitigatedInLosses?: number | null;
  avgDamageToObjectives: number;
  avgDamageToObjectivesInWins?: number | null;
  avgDamageToObjectivesInLosses?: number | null;
  maxDamageToObjectives: number;
  maxDamageToObjectivesInWins?: number | null;
  maxDamageToObjectivesInLosses?: number | null;
  totalDamageToObjectives: number;
  totalDamageToObjectivesInWins?: number | null;
  totalDamageToObjectivesInLosses?: number | null;
  avgDamageToTurrets: number;
  avgDamageToTurretsInWins?: number | null;
  avgDamageToTurretsInLosses?: number | null;
  maxDamageToTurrets: number;
  maxDamageToTurretsInWins?: number | null;
  maxDamageToTurretsInLosses?: number | null;
  totalDamageToTurrets: number;
  totalDamageToTurretsInWins?: number | null;
  totalDamageToTurretsInLosses?: number | null;
  avgTimeCcOthers: number;
  avgTimeCcOthersInWins?: number | null;
  avgTimeCcOthersInLosses?: number | null;
  maxTimeCcOthers: number;
  maxTimeCcOthersInWins?: number | null;
  maxTimeCcOthersInLosses?: number | null;
  totalTimeCcOthers: number;
  totalTimeCcOthersInWins?: number | null;
  totalTimeCcOthersInLosses?: number | null;
  avgTotalCcDealt: number;
  avgTotalCcDealtInWins?: number | null;
  avgTotalCcDealtInLosses?: number | null;
  maxTotalCcDealt: number;
  maxTotalCcDealtInWins?: number | null;
  maxTotalCcDealtInLosses?: number | null;
  totalTotalCcDealt: number;
  totalTotalCcDealtInWins?: number | null;
  totalTotalCcDealtInLosses?: number | null;
  avgLongestAlive: number;
  avgLongestAliveInWins?: number | null;
  avgLongestAliveInLosses?: number | null;
  maxLongestAlive: number;
  maxLongestAliveInWins?: number | null;
  maxLongestAliveInLosses?: number | null;
  totalLongestAlive: number;
  totalLongestAliveInWins?: number | null;
  totalLongestAliveInLosses?: number | null;
  avgKillingSprees: number;
  avgKillingSpreesInWins?: number | null;
  avgKillingSpreesInLosses?: number | null;
  maxKillingSprees: number;
  maxKillingSpreesInWins?: number | null;
  maxKillingSpreesInLosses?: number | null;
  totalKillingSprees: number;
  totalKillingSpreesInWins?: number | null;
  totalKillingSpreesInLosses?: number | null;
  avgFirstBloodKill: number;
  avgFirstBloodKillInWins?: number | null;
  avgFirstBloodKillInLosses?: number | null;
  maxFirstBloodKill: number;
  maxFirstBloodKillInWins?: number | null;
  maxFirstBloodKillInLosses?: number | null;
  totalFirstBloodKill: number;
  totalFirstBloodKillInWins?: number | null;
  totalFirstBloodKillInLosses?: number | null;
  avgFirstBloodAssist: number;
  avgFirstBloodAssistInWins?: number | null;
  avgFirstBloodAssistInLosses?: number | null;
  maxFirstBloodAssist: number;
  maxFirstBloodAssistInWins?: number | null;
  maxFirstBloodAssistInLosses?: number | null;
  totalFirstBloodAssist: number;
  totalFirstBloodAssistInWins?: number | null;
  totalFirstBloodAssistInLosses?: number | null;
  avgCcPerMin: number;
  avgCcPerMinInWins?: number | null;
  avgCcPerMinInLosses?: number | null;
  avgGoldEarned?: number | null;
  maxGoldEarned?: number | null;
  totalGoldEarned?: number | null;
  avgGoldEarnedInWins?: number | null;
  avgGoldEarnedInLosses?: number | null;
  maxGoldEarnedInWins?: number | null;
  maxGoldEarnedInLosses?: number | null;
  totalGoldEarnedInWins?: number | null;
  totalGoldEarnedInLosses?: number | null;
  avgGoldSpent: number;
  avgGoldSpentInWins?: number | null;
  avgGoldSpentInLosses?: number | null;
  maxGoldSpent: number;
  maxGoldSpentInWins?: number | null;
  maxGoldSpentInLosses?: number | null;
  totalGoldSpent: number;
  totalGoldSpentInWins?: number | null;
  totalGoldSpentInLosses?: number | null;
  maxChampLevel: number;
  maxChampLevelInWins?: number | null;
  maxChampLevelInLosses?: number | null;
  avgTotalMinionsKilled: number;
  avgTotalMinionsKilledInWins?: number | null;
  avgTotalMinionsKilledInLosses?: number | null;
  maxTotalMinionsKilled: number;
  maxTotalMinionsKilledInWins?: number | null;
  maxTotalMinionsKilledInLosses?: number | null;
  totalTotalMinionsKilled: number;
  totalTotalMinionsKilledInWins?: number | null;
  totalTotalMinionsKilledInLosses?: number | null;
  avgNeutralMinionsKilled: number;
  avgNeutralMinionsKilledInWins?: number | null;
  avgNeutralMinionsKilledInLosses?: number | null;
  maxNeutralMinionsKilled: number;
  maxNeutralMinionsKilledInWins?: number | null;
  maxNeutralMinionsKilledInLosses?: number | null;
  totalNeutralMinionsKilled: number;
  totalNeutralMinionsKilledInWins?: number | null;
  totalNeutralMinionsKilledInLosses?: number | null;
  avgNeutralMinionsEnemyJungle: number;
  avgNeutralMinionsEnemyJungleInWins?: number | null;
  avgNeutralMinionsEnemyJungleInLosses?: number | null;
  maxNeutralMinionsEnemyJungle: number;
  maxNeutralMinionsEnemyJungleInWins?: number | null;
  maxNeutralMinionsEnemyJungleInLosses?: number | null;
  totalNeutralMinionsEnemyJungle: number;
  totalNeutralMinionsEnemyJungleInWins?: number | null;
  totalNeutralMinionsEnemyJungleInLosses?: number | null;
  avgNeutralMinionsTeamJungle: number;
  avgNeutralMinionsTeamJungleInWins?: number | null;
  avgNeutralMinionsTeamJungleInLosses?: number | null;
  maxNeutralMinionsTeamJungle: number;
  maxNeutralMinionsTeamJungleInWins?: number | null;
  maxNeutralMinionsTeamJungleInLosses?: number | null;
  totalNeutralMinionsTeamJungle: number;
  totalNeutralMinionsTeamJungleInWins?: number | null;
  totalNeutralMinionsTeamJungleInLosses?: number | null;
  avgTurretKills: number;
  avgTurretKillsInWins?: number | null;
  avgTurretKillsInLosses?: number | null;
  maxTurretKills: number;
  maxTurretKillsInWins?: number | null;
  maxTurretKillsInLosses?: number | null;
  totalTurretKills: number;
  totalTurretKillsInWins?: number | null;
  totalTurretKillsInLosses?: number | null;
  avgInhibitorKills: number;
  avgInhibitorKillsInWins?: number | null;
  avgInhibitorKillsInLosses?: number | null;
  maxInhibitorKills: number;
  maxInhibitorKillsInWins?: number | null;
  maxInhibitorKillsInLosses?: number | null;
  totalInhibitorKills: number;
  totalInhibitorKillsInWins?: number | null;
  totalInhibitorKillsInLosses?: number | null;
  avgTurretPlatesTaken: number;
  avgTurretPlatesTakenInWins?: number | null;
  avgTurretPlatesTakenInLosses?: number | null;
  maxTurretPlatesTaken: number;
  maxTurretPlatesTakenInWins?: number | null;
  maxTurretPlatesTakenInLosses?: number | null;
  totalTurretPlatesTaken: number;
  totalTurretPlatesTakenInWins?: number | null;
  totalTurretPlatesTakenInLosses?: number | null;
  avgBaronKills: number;
  avgBaronKillsInWins?: number | null;
  avgBaronKillsInLosses?: number | null;
  maxBaronKills: number;
  maxBaronKillsInWins?: number | null;
  maxBaronKillsInLosses?: number | null;
  totalBaronKills: number;
  totalBaronKillsInWins?: number | null;
  totalBaronKillsInLosses?: number | null;
  avgObjectivesStolen: number;
  avgObjectivesStolenInWins?: number | null;
  avgObjectivesStolenInLosses?: number | null;
  maxObjectivesStolen: number;
  maxObjectivesStolenInWins?: number | null;
  maxObjectivesStolenInLosses?: number | null;
  totalObjectivesStolen: number;
  totalObjectivesStolenInWins?: number | null;
  totalObjectivesStolenInLosses?: number | null;
  avgObjectivesStolenAssists: number;
  avgObjectivesStolenAssistsInWins?: number | null;
  avgObjectivesStolenAssistsInLosses?: number | null;
  maxObjectivesStolenAssists: number;
  maxObjectivesStolenAssistsInWins?: number | null;
  maxObjectivesStolenAssistsInLosses?: number | null;
  totalObjectivesStolenAssists: number;
  totalObjectivesStolenAssistsInWins?: number | null;
  totalObjectivesStolenAssistsInLosses?: number | null;
  avgVisionScore: number;
  avgVisionScoreInWins?: number | null;
  avgVisionScoreInLosses?: number | null;
  maxVisionScore: number;
  maxVisionScoreInWins?: number | null;
  maxVisionScoreInLosses?: number | null;
  totalVisionScore: number;
  totalVisionScoreInWins?: number | null;
  totalVisionScoreInLosses?: number | null;
  avgWardsPlaced: number;
  avgWardsPlacedInWins?: number | null;
  avgWardsPlacedInLosses?: number | null;
  maxWardsPlaced: number;
  maxWardsPlacedInWins?: number | null;
  maxWardsPlacedInLosses?: number | null;
  totalWardsPlaced: number;
  totalWardsPlacedInWins?: number | null;
  totalWardsPlacedInLosses?: number | null;
  avgWardsKilled: number;
  avgWardsKilledInWins?: number | null;
  avgWardsKilledInLosses?: number | null;
  maxWardsKilled: number;
  maxWardsKilledInWins?: number | null;
  maxWardsKilledInLosses?: number | null;
  totalWardsKilled: number;
  totalWardsKilledInWins?: number | null;
  totalWardsKilledInLosses?: number | null;
  avgVisionWardsBought: number;
  avgVisionWardsBoughtInWins?: number | null;
  avgVisionWardsBoughtInLosses?: number | null;
  maxVisionWardsBought: number;
  maxVisionWardsBoughtInWins?: number | null;
  maxVisionWardsBoughtInLosses?: number | null;
  totalVisionWardsBought: number;
  totalVisionWardsBoughtInWins?: number | null;
  totalVisionWardsBoughtInLosses?: number | null;
  avgSightWardsBought: number;
  avgSightWardsBoughtInWins?: number | null;
  avgSightWardsBoughtInLosses?: number | null;
  maxSightWardsBought: number;
  maxSightWardsBoughtInWins?: number | null;
  maxSightWardsBoughtInLosses?: number | null;
  totalSightWardsBought: number;
  totalSightWardsBoughtInWins?: number | null;
  totalSightWardsBoughtInLosses?: number | null;
  totalFirstTowerKill: number;
  totalFirstTowerKillInWins?: number | null;
  totalFirstTowerKillInLosses?: number | null;
  totalFirstTowerAssist: number;
  totalFirstTowerAssistInWins?: number | null;
  totalFirstTowerAssistInLosses?: number | null;
  totalFirstInhibitorKill: number;
  totalFirstInhibitorKillInWins?: number | null;
  totalFirstInhibitorKillInLosses?: number | null;
  totalFirstInhibitorAssist: number;
  totalFirstInhibitorAssistInWins?: number | null;
  totalFirstInhibitorAssistInLosses?: number | null;
  goldPerMin: number;
  goldPerMinInWins?: number | null;
  goldPerMinInLosses?: number | null;
  avgGameLength: number; // seconds
  avgGameLengthInWins?: number | null;
  avgGameLengthInLosses?: number | null;
  totalTimePlayed: number; // seconds
  totalTimePlayedInWins?: number | null;
  totalTimePlayedInLosses?: number | null;
  longestWinStreak: number; // best consecutive wins ever on this champion
}

export interface ChampionSkillOrder {
  order: string;
  picks: number;
}

export interface ChampionSkillOrdersResult {
  topOrders: ChampionSkillOrder[];
}

export interface ChampionQueueStat {
  queueId: number;
  games: number;
  wins: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  avgGold?: number | null;
  goldPerMin?: number | null;
  avgCs?: number | null;
  csPerMin?: number | null;
  avgScore?: number | null;
  avgGameLength?: number | null;
}

export interface ChampionRoleStat {
  role: string;
  games: number;
  wins: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  avgCsPerMin?: number | null;
  avgScore?: number | null;
}

export interface ChampionKeystoneStat {
  runeId: number;
  picks: number;
  wins: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  avgScore?: number | null;
}

export interface ChampionWeeklyWinRate {
  weekStart: number;
  games: number;
  wins: number;
}

export interface ChampionMatchupRow {
  championId: number;
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  goldEarned: number;
}

export interface OtherPlayersRow {
  id: number;
  count: number;
  wins: number;
}

export interface OtherPlayersStats {
  champions: OtherPlayersRow[];
  augments: OtherPlayersRow[];
  items: OtherPlayersRow[];
}

export interface ChampionAllyRow {
  championId: number;
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
}

export interface AugmentStats {
  augment_id: number;
  picks: number;
  wins: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  avgScore?: number | null;
  // Five champions that took this augment most often
  champions?: Array<{ champion_id: number; picks: number }>;
}

export interface ItemStats {
  item_id: number;
  picks: number;
  wins: number;
  isTrinket: boolean;
}
export interface OwnedItemStats extends ItemStats {
  kills?: number;
  deaths?: number;
  assists?: number;
  avgBuyTimeMs?: number | null;
  timedPicks?: number;
  scopeTotalGames?: number;
}
export interface OwnedItemStatsResult {
  rows: OwnedItemStats[];
  totalGames: number;
}
// One full rune page the user played on one champion
export interface OwnedRunePage {
  championId: number;
  primaryStyle: number | null;
  secondaryStyle: number | null;
  // Keystone, three primary runes, two secondary ones; 0 where the game stored none
  runes: number[];
  games: number;
  wins: number;
}
export interface RuneData {
  [id: number]: {
    name: string;
    longDesc: string;
    icon: string;
    category: "keystone" | "secondary" | "tree";
    // End-of-game texts with @eogvarN@ places for the rune's numbers
    statTexts?: string[];
  };
}
// Full tree layout (all options per slot, in row order) — used by the hover
// tooltip to show unselected alternatives greyed out next to the player's
// actual picks. `slots[0]` is the keystone row for a primary tree; for a
// secondary tree slots[0] is unused (LoL never lets you pick a secondary
// keystone) but is still present because runesReforged.json always ships 4
// rows per tree.
export interface RuneTreeLayout {
  [treeId: number]: {
    id: number;
    key: string;
    name: string;
    icon: string;
    slots: number[][];
  };
}
export interface ItemDetail {
  item_id: number;
  picks: number;
  wins: number;
  totalGames: number;
  avgBuyTimeMs: number | null;
  timedPicks: number;
  patchBreakdown: { patch: string; games: number; wins: number }[];
  topPairings: { item_id: number; games: number; wins: number }[];
  // Games in the same scope where the item was not built; averages are null when there are none
  baseline: {
    games: number;
    wins: number;
    kills: number;
    deaths: number;
    assists: number;
    damage: number | null;
    taken: number | null;
    gold: number | null;
    heal: number | null;
    score: number | null;
    duration: number | null;
  };
  champions: {
    champion_id: number;
    games: number;
    championGames: number;
    championWins: number;
    wins: number;
    matches: {
      game_id: number;
      champion_id: number;
      game_creation: number;
      game_duration: number;
      queue_id: number;
      win: number;
      kills: number;
      deaths: number;
      assists: number;
      damage: number;
      taken: number;
      gold: number;
      heal: number;
      score: number | null;
    }[];
  }[];
}

export type AugmentDetail = Pick<
  ItemDetail,
  "picks" | "wins" | "totalGames" | "champions" | "patchBreakdown"
> & {
  augment_id: number;
  // The same champions without the augment; `cc` is seconds of crowd control on enemies
  baseline: ItemDetail["baseline"] & { cc: number | null };
  // Average crowd control in the games the baseline is compared with
  ccWith: number | null;
  // Other augments and items taken in the same games
  pairings: { id: number; games: number; wins: number }[];
  topItems: { id: number; games: number; wins: number }[];
};

export interface AugmentStatsDetailed {
  augment_id: number;
  picks: number;
  wins: number;
  // Totals over the picks, not averages
  kills: number;
  deaths: number;
  assists: number;
  avgScore: number | null;
  champions: { champion_id: number; picks: number; wins: number }[];
}

export interface AugmentStatsDetailedResult {
  // Games matching the same filters, so pick rate has a real denominator
  totalGames: number;
  augments: AugmentStatsDetailed[];
}

export interface DashboardData {
  totalGames: number;
  remakes: number;
  // Seconds of game time across every counted game
  totalDuration: number;
  totalTimeSeconds: number;
  recentStreak: number;
  statsEligibleDuration: number;
  wins: number;
  statsEligibleGames: number;
  totalKills: number;
  totalDeaths: number;
  totalAssists: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  avgDamageDealt: number;
  damageDealtTotal: number;
  avgDamageTaken: number;
  damageTakenTotal: number;
  avgDamageHealed: number;
  damageHealedTotal: number;
  avgCs: number;
  csTotal: number;
  csPerMin: number | null;
  avgGameLength: number;
  avgGold: number;
  goldTotal: number;
  avgScore: number | null;
  avgScoreWins: number | null;
  avgScoreLosses: number | null;
  bestScore: number | null;
  worstScore: number | null;
  // 0–1 shares averaged per game; null when no game has the team data
  killParticipation: number | null;
  damageShare: number | null;
  longestGameSeconds: number | null;
  // Deaths per game over the last period and the one before it
  deathsTrend: { current: number | null; previous: number | null };
  teamAvgScore: number | null;
  mvps: number;
  aces: number;
  // Tracked accounts these totals pool together, under the current filters
  accounts: number;
  // Newest first
  recentForm: {
    game_id: number;
    puuid: string;
    win: number;
    score: number | null;
    is_remake: number;
    champion_id: number;
    kills: number;
    deaths: number;
    assists: number;
    game_creation: number;
    game_duration: number;
    total_damage_dealt: number;
    queue_id: number;
  }[];
  topChampions: Pick<
    ChampionStats,
    "champion_id" | "games" | "wins" | "avg_kills" | "avg_deaths" | "avg_assists"
  >[];
  multikills: {
    doubles: number;
    triples: number;
    quadras: number;
    pentas: number;
    gamesWithDoubles: number;
    gamesWithTriples: number;
    gamesWithQuadras: number;
    gamesWithPentas: number;
    // Champions with the most of each multikill, best first
    topChampions: Record<
      "double" | "triple" | "quadra" | "penta",
      Array<{ champion_id: number; count: number }>
    >;
  };
}

export type HomeTimePeriod = "24h" | "7d" | "30d" | "full";

export interface PatchComparisonFilter {
  patches: [string, string];
  account: string;
  queue?: number;
  championId?: number;
}

export type BuildCore = [number, number];

export interface OwnedBuildComparisonFilter {
  championId: number;
  patch: string;
  queue: number;
  account: string;
  timePeriod?: HomeTimePeriod;
  role?: string;
  cores?: [BuildCore, BuildCore];
}

export interface OwnedBuildComparison {
  items: { id: number; name: string }[];
  eligibleGames: number;
  scopedGames: number;
  groups: {
    onlyA: { games: number; wins: number };
    onlyB: { games: number; wins: number };
    both: { games: number; wins: number };
  };
}

export interface ComparisonMetrics {
  games: number;
  wins: number;
  ratedGames: number;
  avgScore: number | null;
  firstPlayed: number | null;
  lastPlayed: number | null;
}

export interface PatchComparisonRow extends ComparisonMetrics {
  patch: string;
}

export interface AccountComparisonFilter {
  accounts: [string, string];
  queue?: number;
  championId?: number;
  range: TrendsRange;
  patch?: string;
}

export interface AccountComparisonResult {
  rows: [ComparisonMetrics, ComparisonMetrics];
  sharedGames: number;
}

export type HomeAccountFilter = string | "all" | undefined;

export type HomeSessionTotals = ReturnType<typeof summarizeSession>;
export type HomeSessionGame = DashboardData["recentForm"][number];

export interface HomeSession {
  games: HomeSessionGame[];
  totals: HomeSessionTotals;
  accounts: Array<{ puuid: string; name: string; totals: HomeSessionTotals }>;
  endMs: number | null;
  truncated: boolean;
}

type HomeDashboardRecord = {
  value: number;
  championId: number;
  gameId: number;
  gameCreation: number;
  win: number;
  puuid?: string;
};

export interface HomeDashboardPayload {
  // Only requested in the all-time dashboard, regardless of the period on Home.
  lastSession?: HomeSession;
  summary: {
    totalGames: number;
    // Remade games, which no stat counts
    remakes: number;
    wins: number;
    losses: number;
    totalKills: number;
    totalDeaths: number;
    totalAssists: number;
    avgKills: number;
    avgDeaths: number;
    avgAssists: number;
    avgKda: number;
    totalDuration: number;
    totalTimeSeconds: number;
    recentStreak: number;
    statsEligibleDuration: number;
    statsEligibleGames: number;
    accounts: number;
    recentForm: DashboardData["recentForm"];
    avgDamageDealt: number;
    damageDealtTotal: number;
    avgDamageTaken: number;
    damageTakenTotal: number;
    avgDamageHealed: number;
    damageHealedTotal: number;
    avgCs: number;
    csTotal: number;
    csPerMin: number | null;
    avgGameLength: number;
    avgGold: number;
    goldTotal: number;
    avgScore: number | null;
    teamAvgScore: number | null;
    multikills: {
      doubles: number;
      triples: number;
      quadras: number;
      pentas: number;
      gamesWithDoubles: number;
      gamesWithTriples: number;
      gamesWithQuadras: number;
      gamesWithPentas: number;
    };
  };
  records: {
    mostKills: HomeDashboardRecord | null;
    mostDeaths: HomeDashboardRecord | null;
    mostAssists: HomeDashboardRecord | null;
    mostDamage: HomeDashboardRecord | null;
    biggestCrit: HomeDashboardRecord | null;
    mostCs: HomeDashboardRecord | null;
    mostGold: HomeDashboardRecord | null;
    wardsPlaced: HomeDashboardRecord | null;
    damageTaken: HomeDashboardRecord | null;
    longestGame: HomeDashboardRecord | null;
    visionScore: HomeDashboardRecord | null;
    turretDamage: HomeDashboardRecord | null;
  };
  topChampions: Array<{
    championId: number;
    games: number;
    wins: number;
    winRate: number;
  }>;
}

export interface HomeMatchListPayload {
  matches: MatchListItem[];
  total: number;
}

export interface ChampionData {
  [id: number]: {
    name: string;
    key: string;
    class?: string;
  };
}

export interface AugmentData {
  [id: number]: {
    name: string;
    desc: string;
    iconPath: string;
    rarity: string;
    // CommunityDragon branch this entry came from. iconPath is only valid
    // against that branch, since paths move between patches.
    branch: string;
  };
}

export interface ItemData {
  [id: number]: {
    name: string;
    // Riot tooltip markup (<mainText>, <passive>, <magicDamage>…), already
    // resolved — render it with RiotText, never as HTML.
    description: string;
    iconPath: string;
    branch: string;
    price?: number;
    from?: number[];
    categories?: string[];
  };
}

export interface SummonerSpellData {
  [id: number]: {
    name: string;
    iconPath: string;
  };
}

// Only these players (puuids or lowercase Riot IDs), and at most so many of them
export interface TeammatePick {
  players?: string[];
  limit?: number;
}

export interface TeammateStats {
  // Stable id for routing — the teammate's puuid, or their name when unknown
  key: string;
  name: string;
  puuid: string | null;
  profileIcon: number | null;
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  champions: { champion_id: number; games: number }[];
  lastPlayed: number;
  lastGameId: number;
  totalGames: number;
}

export interface TeammateChampionStats {
  champion_id: number;
  games: number;
  wins: number;
  kda: number;
  totalGames: number;
}

// A shared game, seen from both sides: our stats on the row itself, theirs
// under `friend`.
// Build and farm: the row holds one side's, `friend` the other's (ours among enemies)
type TeammateBuild = Partial<
  Pick<
    MatchListItem,
    | "cs"
    | "vision_score"
    | "double_kills"
    | "triple_kills"
    | "quadra_kills"
    | "penta_kills"
    | "item0"
    | "item1"
    | "item2"
    | "item3"
    | "item4"
    | "item5"
    | "item6"
  >
>;

export interface TeammateMatch extends MatchListItem {
  friend: TeammateBuild & {
    champion_id: number;
    win: number;
    kills: number;
    deaths: number;
    assists: number;
    total_damage_dealt: number;
    total_damage_taken: number;
    total_heal: number;
    score: number | null;
    score_badge: "MVP" | "ACE" | null;
  };
}

export interface TeammateChampionStats {
  champion_id: number;
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
}

// The list view only needs a teammate's most-played champions; their profile
// breaks every champion down.
export interface TeammateProfile extends Omit<TeammateStats, "champions"> {
  champions: TeammateChampionStats[];
}

export interface TeammateDetail {
  player: TeammateProfile;
  matches: TeammateMatch[];
}

// One row per calendar day with at least one game, local time. The Trends page
// re-buckets these into weeks/months itself, so this is the only time series
// the main process has to produce.
// Multiple kills of the owner over a stretch of games
export type TrendsMultikills = {
  games: number;
  doubles: number;
  triples: number;
  quadras: number;
  pentas: number;
  pentaGames: number; // games with at least one pentakill
  longestSpree: number;
};

// One saved game as Season Recap needs it
export interface RecapGame {
  game_id: number;
  puuid: string;
  game_creation: number;
  game_duration: number;
  champion_id: number;
  win: number;
  kills: number;
  deaths: number;
  assists: number;
  damage: number;
  taken: number;
  heal: number;
  gold: number;
  score: number | null;
  penta_kills: number;
}

// The Augments tab of Trends; the earlier period is empty for "all" (previousGames and since are null)
export type TrendsAugments = {
  games: number;
  previousGames: number | null;
  recentGames: number; // games of the last 30 days of the range
  since: number | null; // ms, start of the selected range
  rows: {
    augmentId: number;
    picks: number;
    previousPicks: number;
    recentPicks: number; // picks of the last 30 days of the range
    firstPlayed: number; // ms, first pick in the whole scope
  }[];
  daily: { day: string; augmentId: number; picks: number }[];
  // Pairs of augments taken together in one game of the range, at least 2 games
  combos: { augmentA: number; augmentB: number; games: number }[];
};

export type TrendsRange = "7d" | "14d" | "30d" | "90d" | "180d" | "1y" | "all";

export interface TrendsDay {
  day: string; // YYYY-MM-DD
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  duration_sum: number;
  damage_per_game: number | null;
  // Summed over games that have a score; scored_games is that count, so the
  // average stays honest when only some games are scored
  score_sum: number | null;
  scored_games: number;
}

export interface TrendsSession {
  date: number;
  // Seconds from the first game's start to the last game's end
  duration: number;
  // Oldest first
  results: {
    championId: number;
    win: boolean;
    kills: number;
    deaths: number;
    assists: number;
    score: number | null;
    queueName: string;
  }[];
  queueName: string;
  games: number;
  wins: number;
  avgKda: number;
}

export interface TrendsData {
  daily: TrendsDay[];
  summaryStats: {
    longestActiveStreak: number;
    lastPlayed: number;
  };
  combatEconomy?: {
    dpm: number;
    gpm: number;
    cspm: number;
    vision: number;
    killParticipation: number;
    damageTaken: number;
    ccTime: number;
  };
  // Chronological by first game played on the patch
  patches: {
    patch: string;
    games: number;
    wins: number;
    avg_score: number | null;
    first_played: number;
  }[];
  hours: { hour: number; games: number; wins: number }[];
  // 0 = Sunday, matching strftime('%w')
  weekdays: { weekday: number; games: number; wins: number }[];
  roleBreakdown: { role: string; games: number; wins: number }[];
  // Champions either team banned, in games that have bans
  bans: { games: number; top: { championId: number; games: number }[] };
  queueBreakdown: {
    queueId: number;
    games: number;
    wins: number;
    kills: number;
    deaths: number;
    assists: number;
    avgDuration: number;
    goldPerMin: number;
  }[];
  championTop: {
    championId: number;
    games: number;
    wins: number;
    kills: number;
    deaths: number;
    assists: number;
  }[];
  dayHourMatrix: { weekday: number; hour: number; games: number; wins: number }[];
  championMost: TrendsData["championTop"];
  // Every game of the period, oldest first
  timeline: { owner: string; time: number; duration: number; win: number }[];
  // Totals of the period of the same length before this one; null for "all time"
  previous: {
    games: number;
    wins: number;
    kills: number;
    deaths: number;
    assists: number;
    score: number | null;
  } | null;
  streaks: {
    maxWinStreak: number;
    maxLossStreak: number;
    // Oldest first
    recentGames: {
      gameId: number;
      win: boolean;
      championId: number;
      kills: number;
      deaths: number;
      assists: number;
      playedAt: number;
      score: number | null;
    }[];
    recentAvgKda: number;
    currentStreak: { type: "W" | "L" | null; count: number };
  };
  winningConditions: {
    firstBloodWr: number | null;
    kda3Wr: number | null;
    score7Wr: number | null;
  };
  // Newest first
  recentSessions: TrendsSession[];
  // The ten sessions of the range with the best win rate, most games and longest time played
  sessionRanks: {
    best: TrendsSession[];
    mostGames: TrendsSession[];
    longest: TrendsSession[];
  };
  damageSplit: {
    physical: number;
    magic: number;
    true: number;
  };
  objectiveControl: {
    dragons: { win: number; loss: number };
    barons: { win: number; loss: number };
    towers: { win: number; loss: number };
    inhibitors: { win: number; loss: number };
    // Share of games (percent) in which the team drew first blood
    firstBlood: { win: number; loss: number };
  };
  // The earlier period of the same length, null for "all"
  multikills: TrendsMultikills & { previous: TrendsMultikills | null };
  // The owner's results by team: 100 is shown as Team 1, 200 as Team 2
  sides: { team1: { games: number; wins: number }; team2: { games: number; wins: number } };
  // Summoner spell pairs (lower id first) in the range; previousGames is the period before, 0 for "all"
  summonerSpells: {
    spellA: number;
    spellB: number;
    games: number;
    wins: number;
    previousGames: number;
  }[];
  damageByResult: {
    dealt: { win: number; loss: number };
    taken: { win: number; loss: number };
  };
  // The date range cut into six equal parts, oldest first; parts without games are left out
  combatSeries: {
    from: number; // ms
    to: number; // ms
    dpm: number;
    gpm: number;
    cspm: number;
    vision: number | null;
    killParticipation: number;
    damageTaken: number;
    ccTime: number;
  }[];
  topDuos: {
    puuid: string;
    gameName: string;
    tagLine: string;
    profileIcon: number | null;
    games: number;
    wins: number;
    winRate: number;
  }[];
}

export interface ActivityHeatmapDay {
  day: string;
  games: number;
}

// Just enough of a game to draw a record's context line and open its match.
export interface RecordMatchRef {
  game_id: number;
  puuid?: string;
  game_creation: number;
  game_duration: number;
  queue_id: number;
  champion_id: number;
  win: number;
  kills: number;
  deaths: number;
  assists: number;
}

// A single-game best: the mark itself plus the game it was set in.
export interface StatRecord {
  value: number;
  match: RecordMatchRef;
  perfect?: boolean;
}

export interface StreakRecord {
  length: number;
  start: number;
  end: number;
  // The streak's final game
  match: RecordMatchRef;
}

export interface RecordsData {
  totalGames: number;
  bests: {
    kills: StatRecord | null;
    deaths: StatRecord | null;
    assists: StatRecord | null;
    kda: StatRecord | null;
    score: StatRecord | null;
    killingSpree: StatRecord | null;
    damage: StatRecord | null;
    damageTaken: StatRecord | null;
    totalDamage: StatRecord | null;
    trueDamage: StatRecord | null;
    cs: StatRecord | null;
    csPerMinute: StatRecord | null;
    healing: StatRecord | null;
    gold: StatRecord | null;
    fastestWin: StatRecord | null;
    fastestLoss: StatRecord | null;
    longestGame: StatRecord | null;
    criticalStrike: StatRecord | null;
  };
  multikillTotals?: {
    doubles: number;
    triples: number;
    quadras: number;
    pentakills: number;
  };
  recentlyBroken?: Array<{
    key: string;
    label: string;
    value: number;
    gameCreation: number;
    gameId?: string;
  }>;
  winStreak: StreakRecord | null;
  lossStreak: StreakRecord | null;
  visionScore?: StatRecord;
  goldPerMinute?: StatRecord;
  damagePerGold?: StatRecord;
  turretKills?: StatRecord;
  ccTime?: StatRecord;
  wardsPlaced?: StatRecord;
  turretDamage?: StatRecord;
  objectiveDamage?: StatRecord;
  fastestPentakill?: StatRecord;
  flawlessAce?: StatRecord;
  // Further single-game bests, keyed by record name
  extras?: Record<string, StatRecord>;
  // Highest value of each champion stat reached in a game, keyed like the live tab's peak stats
  rawStats?: Record<string, StatRecord>;
  bestByQueue?: Array<{
    queueLabel: string;
    mostKills: StatRecord;
    highestKda: StatRecord;
    mostDamage: StatRecord;
    bestWinStreak: { count: number; start: number; end: number };
  }>;
  milestones?: Array<{
    key: "firstWin" | "firstPentakill" | "kill1000" | "longestWinStreak" | "win1000" | "game2000";
    label: string;
    championId?: number;
    gameCreation: number;
    gameId?: string;
    value?: number;
  }>;
}

export interface ChampionRecord {
  key: string;
  label: string;
  value: number;
  gameId: number | null;
  gameDuration?: number;
  secondValue: number | null;
  secondGameId: number | null;
}

export interface ChampionRecordsResult {
  records: ChampionRecord[];
}

// One champion across every stored game, counting all ten players per game.
export interface GlobalChampionDetail {
  games: number;
  wins: number;
  items: ItemStats[];
}

export interface ParsedParticipant extends ParticipantDetailStats {
  participantId: number;
  championId: number;
  teamId: number;
  playerSubteamId: number | null;
  playerSubteamPlacement: number | null;
  puuid: string | null;
  gameName: string | null;
  tagLine: string | null;
  summonerName: string;
  kills: number;
  deaths: number;
  assists: number;
  doubleKills: number;
  tripleKills: number;
  quadraKills: number;
  pentaKills: number;
  totalDamageDealtToChampions: number;
  totalDamageTaken: number;
  goldEarned: number;
  totalHeal: number;
  largestKillingSpree: number;
  spell1Id: number | null;
  spell2Id: number | null;
  items: number[];
  augments: number[];
  cs: number;
  runeIds: number[];
  primaryStyle: number | null;
  secondaryStyle: number | null;
  statShardIds: number[];
  enemyMissingPings?: number | null;
  dangerPings?: number | null;
  onMyWayPings?: number | null;
  assistMePings?: number | null;
  getBackPings?: number | null;
  visionClearedPings?: number | null;
  needVisionPings?: number | null;
  pushPings?: number | null;
  allInPings?: number | null;
  basicPings?: number | null;
  commandPings?: number | null;
  spell1Casts?: number | null;
  spell2Casts?: number | null;
  spell3Casts?: number | null;
  spell4Casts?: number | null;
  summoner1Casts?: number | null;
  summoner2Casts?: number | null;
  totalHealOnTeammates?: number | null;
  totalDamageShieldedOnTeammates?: number | null;
  teamPosition?: string | null;
  visionScore?: number | null;
  timeCcOthers?: number | null;
  damageToObjectives?: number | null;
  firstBloodKill?: boolean;
  objectivesStolen?: number | null;
  challenges?: Record<string, number>;
  win: boolean;
  isSelf: boolean;
  score?: number | null;
  score_badge?: "MVP" | "ACE" | null;
  score_breakdown_json?: string | null;
}

export type LcuStatus = "disconnected" | "connecting" | "connected" | "ingame";

// Client data captured around the end of a game, keyed by kind (see main/post-game.ts)
export interface PostGameRecord {
  gameId: number;
  recordedAt: number;
  data: Record<string, unknown>;
}

// The best value of one stat across the recorded games (see live_stat_peaks)
export interface LiveStatRecord {
  stat: string;
  peak: number;
  gameId: number;
  championId: number | null;
  championName: string;
  recordedAt: number;
}

// Who is signed in to the League client and what the client knows about them, independent of any game
export interface ClientProfile {
  gameName: string;
  tagLine: string;
  level: number;
  // 0-100 progress to the next summoner level
  xpPercent: number;
  profileIconId: number;
  region: string;
  // "16.23" taken from the client's game version
  patch: string;
  honorLevel: number | null;
  // Chat presence: "chat" (online), "away", "dnd" (in a game or queue), "mobile", "offline"
  presence: string;
  statusMessage: string;
  blueEssence: number | null;
  rp: number | null;
  challengePoints: number | null;
  challengeLevel: string | null;
  // Only queues the account has a rank in
  ranked: Array<{
    queue: string;
    tier: string;
    division: string;
    lp: number;
    wins: number;
    losses: number;
  }>;
}

export interface LiveSessionData {
  phase: string;
  queueId: number | null;
  queueLabel: string | null;
  lobbySize: number | null;
  lobbyMaxSize: number | null;
  gameMode: string | null;
  mapId: number | null;
  isCustom: boolean;
  // Lobby members; empty outside a lobby
  members: Array<{
    name: string;
    puuid: string;
    isLeader: boolean;
    ready: boolean;
    isMe: boolean;
  }>;
  // Whether the local player can press the start / find match button
  canStart: boolean | null;
  search: {
    state: string;
    estimatedSec: number | null;
    elapsedSec: number | null;
    penaltySec: number | null;
    dodgeWarning: string | null;
  } | null;
  readyCheck: { response: string; timerSec: number | null; state: string } | null;
  champSelect: {
    myChampionId: number | null;
    myTeam: Array<{ summonerName: string; championId: number; isMe: boolean }>;
    bench: Array<{ championId: number }>;
    // Mayhem: the champions the client offers to pick from, in its order; absent when it says nothing
    offered?: number[];
    isMyTurn: boolean;
    timeLeftMs: number | null;
    timerPhase: string | null;
    bans: { mine: number[]; theirs: number[] };
    rerollsRemaining: number | null;
  } | null;
  profile: ClientProfile | null;
}

// ---- Full live game snapshot (Live Client Data API + gameflow session) ----

export type LiveAbilityKey = "Passive" | "Q" | "W" | "E" | "R";

export interface LiveAbility {
  key: LiveAbilityKey;
  name: string;
  // Rank the player has put into it; 0 for the passive, which has no ranks
  level: number;
  rankKnown?: boolean;
}

export interface LiveRuneRef {
  id: number;
  name: string;
}

export interface LiveItem {
  missing?: string[];
  id: number;
  name: string;
  count: number;
  // Shop price of one copy; gold value of an inventory is the sum of price x count
  price: number;
  slot: number;
  consumable: boolean;
  canUse: boolean;
}

export interface LiveSpell {
  name: string;
  // Resolved from the gameflow session when the client is connected
  id: number | null;
  // The game's raw description key; Mayhem augments that replace a spell are only told apart by it
  key?: string;
}

export interface LivePlayer {
  // Absent on older captures. Explicitly missing fields must not be read as zero.
  missing?: string[];
  riotId: string;
  gameName: string;
  tagLine: string;
  summonerName: string;
  championName: string;
  // Resolved from the gameflow session or by name; null when neither knows it
  championId: number | null;
  team: string;
  // "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY", or "" in modes without lanes
  position: string;
  level: number;
  isBot: boolean;
  isDead: boolean;
  respawnTimer: number;
  skinId: number;
  skinName: string;
  kills: number;
  deaths: number;
  assists: number;
  creepScore: number;
  wardScore: number;
  items: LiveItem[];
  itemValue: number;
  spellOne: LiveSpell;
  spellTwo: LiveSpell;
  keystone: LiveRuneRef | null;
  primaryTree: LiveRuneRef | null;
  secondaryTree: LiveRuneRef | null;
  isMe: boolean;
  puuid: string | null;
}

export interface LiveEvent {
  id: number;
  name: string;
  time: number;
  killer: string | null;
  victim: string | null;
  assisters: string[];
  dragonType: string | null;
  stolen: boolean;
  turret: string | null;
  inhib: string | null;
  acer: string | null;
  acingTeam: string | null;
  killStreak: number | null;
  recipient: string | null;
  // Every field the API sent that has no named slot above, so nothing is dropped
  extra: Record<string, unknown>;
}

export interface LiveActivePlayer {
  missing?: string[];
  riotId: string;
  summonerName: string;
  level: number;
  currentGold: number;
  // championStats exactly as sent: numbers, plus resourceType as a string
  stats: Record<string, number | string>;
  abilities: LiveAbility[];
  keystone: LiveRuneRef | null;
  primaryTree: LiveRuneRef | null;
  secondaryTree: LiveRuneRef | null;
  generalRunes: LiveRuneRef[];
  statRunes: LiveRuneRef[];
  teamRelativeColors: boolean | null;
}

export interface LiveGameInfo {
  mode: string;
  mapName: string;
  mapNumber: number;
  mapTerrain: string;
  timeSec: number;
  queueId: number | null;
  gameId: number | null;
}

// One point of the game-flow series kept for a finished game (team totals every few game seconds)
export interface LiveSeriesPoint {
  t: number;
  ORDER: { kills: number; cs: number; itemValue: number };
  CHAOS: { kills: number; cs: number; itemValue: number };
  gold: number;
  // Per player, in the order of `playerIds`: [kills, deaths, assists, cs, itemValue, level,
  // wardScore, isDead (0/1), respawnTimer]; the last three are missing in older rows
  players?: number[][];
}

// What was extracted from a game while it ran. Everything past `snapshot` and `series` is optional
// because older rows were written before it was collected.
export interface StoredLiveBody {
  snapshot: LiveFull;
  series: LiveSeriesPoint[];
  // Game second of the first sample; the logs below are incomplete before it when the app joined late
  firstSampleSec?: number;
  playerIds?: string[];
  // Inventory changes of every player: d > 0 item gained, d < 0 item lost or sold
  itemLog?: Array<{ t: number; p: string; id: number; d: number }>;
  // Your ability ranks as they were put in, in order
  skillLog?: Array<{ t: number; key: string; level: number }>;
  // Your champion stats every ~5 game seconds
  statSeries?: Array<{ t: number; stats: Record<string, number> }>;
  // Summoner spells of every player: the first ones seen, then every change
  spellLog?: Array<{ t: number; p: string; slot: 1 | 2; name: string; key: string }>;
  // Draft info captured in champion select, when the app was watching it
  champSelect?: NonNullable<LiveSessionData["champSelect"]> | null;
}

// Your own skill and item log of the running game
export interface LiveLog {
  skills: NonNullable<StoredLiveBody["skillLog"]>;
  items: Array<{ t: number; id: number; d: number }>;
  // Game second of the first sample: whatever you took before it is logged at that time
  from?: number;
}

// What the live tab showed for a game, as stored with the match

export interface StoredLiveGame extends StoredLiveBody {
  gameId: number;
  durationSec: number;
  recordedAt: number;
}

export interface LiveFull {
  fetchedAt: number;
  // "no-game" means the Live Client port is closed or answered nothing usable
  state: "in-game" | "no-game";
  readFailed?: boolean;
  gameflowPhase: string | null;
  // LCU identity can remain available while the local game endpoint is unreachable.
  gameflowGameId?: number | null;
  game: LiveGameInfo | null;
  me: LiveActivePlayer | null;
  players: LivePlayer[];
  events: LiveEvent[];
  eventsAvailable?: boolean;
  // The untouched allgamedata payload, for the raw viewer
  raw: unknown;
  // The client's gameflow gameData (without the lobby password); absent without a connected client
  session?: unknown;
}
export interface BackfillProgress {
  current: number;
  total: number;
  added: number;
}

export interface BackfillResult {
  added: number;
  scanned: number;
  checked: number;
  failed: number;
  truncated: boolean;
  cancelled: boolean;
}

export interface ProfileRankedEntry {
  tier: string;
  rank: string;
  leaguePoints: number;
  wins: number;
  losses: number;
}

export interface ProfileMasteryChampion {
  championId: number;
  championPoints: number;
  championLevel: number;
}

export interface RankEntry {
  tier: string;
  division: string;
  leaguePoints: number;
  wins: number;
  losses: number;
}

export interface MasteryChampion {
  championId: number;
  level: number;
  points: number;
}

export interface AccountListItem {
  puuid: string;
  gameName: string | null;
  tagLine: string | null;
  profileIconId: number | null;
  platform: string | null;
  summonerLevel: number | null;
  lastSeen: number | null;
  gameCount: number;
  uniqueGameCount?: number;
  wins: number;
  decidedGames: number;
}

export interface AccountSnapshot {
  puuid: string;
  gameName: string | null;
  tagLine: string | null;
  profileIconId: number | null;
  platform: string | null;
  summonerLevel: number | null;
  rankedSolo: RankEntry | null;
  rankedFlex: RankEntry | null;
  topMasteryChampions: MasteryChampion[];
  lastSeen: number | null;
}

export interface ProfileExtras {
  rankedSolo: RankEntry | null;
  rankedFlex: RankEntry | null;
  topMasteryChampions: MasteryChampion[];
  totalMasteryPoints: number;
  totalMasteryScore: number;
}

export interface ProfileData {
  puuid: string;
  gameName: string;
  tagLine: string;
  platform: string;
  profileIconId: number;
  summonerLevel: number;
  dataDragonVersion: string;
  masteryPoints: number;
  masteryScore: number;
  totalMasteryPoints: number;
  totalMasteryScore: number;
  topMasteryChampions: ProfileMasteryChampion[] | null;
  // Every champion the Riot API has mastery for; null when it did not say
  allMasteryChampions?: ProfileMasteryChampion[] | null;
  // false when the league list could not be read, so no rank above means unknown, not unranked
  leagueRead?: boolean;
  rankedSolo: ProfileRankedEntry | null;
  rankedFlex: ProfileRankedEntry | null;
}

export interface ReleaseNote {
  version: string;
  publishedAt: string;
  body: string;
  url: string;
}

export interface UpdateInfo {
  hasUpdate: boolean;
  latest?: string;
  current?: string;
  url?: string;
  assetUrl?: string;
  assetSize?: number;
  // The notes of every release since the installed one, newest first
  releases?: ReleaseNote[];
  error?: string;
  // False outside the portable exe, where there is no file to swap
  canInstall?: boolean;
}

export interface UpdateProgress {
  phase: "downloading" | "verifying" | "installing";
  percent: number;
  received: number;
  total: number;
  bytesPerSecond: number;
}

export type ServiceName = "client" | "history" | "riot" | "github";

// A failure stays until the same service answers again
export interface ServiceFailure {
  at: number;
  reason: string;
}

export interface Diagnostics {
  appVersion: string;
  installed: boolean;
  system: string;
  runtime: string;
  clientStatus: LcuStatus;
  clientVersion: string | null;
  lastSuccess: Partial<Record<ServiceName, number>>;
  lastFailure: Partial<Record<ServiceName, ServiceFailure>>;
  // What GitHub offered at the last update check; null until one has worked
  release: { latest: string; hasUpdate: boolean } | null;
  // The schema this program expects
  latestSchemaVersion: number;
  appDir: string;
  dbDir: string;
  backupDir: string;
  logsDir: string;
  schemaVersion: number;
  games: number;
  newestGame: number | null;
  unresolvedRiotGames: number;
  // When a match last arrived in the history
  lastGameAdded: number | null;
  dbBytes: number;
  freeBytes: number;
}

// The database's own facts, read without asking anything over the network
export type DatabaseFacts = Pick<
  Diagnostics,
  | "schemaVersion"
  | "games"
  | "newestGame"
  | "unresolvedRiotGames"
  | "lastGameAdded"
  | "dbBytes"
  | "freeBytes"
>;

// One scanner check: how many games should have the data and which of them lack it
export type ScanGroup = "completeness" | "consistency" | "views" | "accounts" | "file";
export type ScanSeverity = "high" | "medium" | "low";

export interface MissingDataCheck {
  id: string;
  label: string;
  group: ScanGroup;
  severity: ScanSeverity;
  text: string;
  // What can bring it back, or null when nothing can
  fix: string | null;
  // What `expected` and `missing` count; the database file check counts problems in one file
  unit: "games" | "accounts" | "problems";
  expected: number;
  missing: number;
  // The newest of them, up to 100
  games: Array<{
    gameId: number;
    queueId: number;
    createdAt: number;
    championId: number | null;
    account: string | null;
    // What the deep scan found wrong in this game
    detail?: string;
  }>;
}

// Quick counts gaps with queries; deep also reads every stored game and checks the database file;
// integrity runs SQLite's full integrity check alone
export type ScanMode = "quick" | "deep" | "integrity";

export interface MissingDataScan {
  games: number;
  checks: MissingDataCheck[];
  tookMs: number;
  at: number;
  // Gaps per check in the last full scan of the same scope, from the saved report
  previous?: { at: number; missing: Record<string, number> };
}

// The Maintenance panel's last measure (bytes null when dbstat could not be read) and the
// compacting the next start does
export type MaintenanceSize = {
  at: number;
  fileBytes: number;
  walBytes: number;
  freeBytes: number;
  rawBytes: number;
  objects: Array<{ name: string; table: string; rows: number | null; bytes: number | null }>;
};

export type CompactState = {
  pending: boolean;
  reclaimBytes: number;
  needBytes: number;
  diskFreeBytes: number;
};

// The Scanner's "By queue" count over every stored game (rows as coverageRows takes them)
export type QueueCoverage = {
  at: number;
  queues: QueueCounts[];
};

export type CoverageResult =
  | { ok: true; coverage: QueueCoverage & { tookMs: number } }
  | { ok: false; reason: "stopped" | "busy" | "failed"; message: string };

export type ScanResult =
  | { ok: true; scan: MissingDataScan }
  | { ok: false; reason: "stopped" | "busy" | "failed"; message: string };

// A repair job's end: what it did and, for a repair plan, the gaps of its games before → after
export type BackupCheckResult<T> =
  | { ok: true; result: T }
  | { ok: false; reason: "busy" | "stopped" | "failed"; message: string };

export type BackupVerify = {
  file: string;
  at: number;
  schema: number;
  games: number;
  // null when the backup has no accounts table
  accounts: number | null;
  // quick_check and foreign key problems; empty when the file is sound
  problems: string[];
};

export type BackupCompare = {
  file: string;
  rows: CountRow[];
  onlyBackup: number[];
  onlyCurrent: number[];
};

export type GameDeleteResult =
  | { ok: true; tables: Record<string, number> }
  | { ok: false; reason: "cancelled" | "busy" | "failed"; message: string };

export type StaticDataState = {
  championVersion: string;
  sets: Array<{
    id: StaticSet;
    // savedAt 0: a refresh failed and the old copy is used; null: never downloaded
    savedAt: number | null;
    entries: number | null;
    unknown: Array<{ id: number; games: number }>;
  }>;
};

export type AccountRefreshResult =
  | { ok: true; refreshed: number; total: number }
  | { ok: false; reason: "busy" | "stopped" | "failed" | "cancelled"; message: string };

export type RepairRunResult =
  | {
      ok: true;
      summary: string;
      verify: DownloadVerify | null;
      // Games a rebuild left as they were, with the reason
      skipped: Array<{ gameId: number; reason: string }>;
    }
  | { ok: false; reason: "cancelled" | "busy" | "stopped" | "failed"; message: string };

export interface GameInspection {
  gameId: number;
  queueId: number;
  createdAt: number;
  durationSec: number;
  version: string | null;
  source: string;
  remake: boolean;
  rawBytes: number | null;
  account: string | null;
  // Rows held for this game in every table keyed by game
  tables: Array<{ name: string; rows: number }>;
  checks: Array<{
    id: string;
    label: string;
    severity: ScanSeverity;
    text: string;
    fix: string | null;
    state: "ok" | "missing" | "n/a";
  }>;
}

export interface DbStats {
  games: number;
  sizeBytes: number;
  freeBytes: number;
  backupBytes: number;
  imageBytes: number;
  oldestGame: number | null;
  newestGame: number | null;
  tables: { name: string; rows: number }[];
}

export type AchievementTotals = Record<
  | "takedowns"
  | "losses"
  | "totalDamage"
  | "objectiveDamage"
  | "physicalTaken"
  | "magicTaken"
  | "trueTaken"
  | "allyHealing"
  | "allyShielding"
  | "ccDealt"
  | "summonerCasts"
  | "ultCasts"
  | "firstBloodAssists"
  | "onMyWayPings"
  | "legendaryGames"
  | "heavyDamageGames"
  | "tankGames"
  | "deathlessGames"
  | "feedingGames"
  | "carryGames"
  | "bloodyGames"
  | "nightGames"
  | "weekendGames"
  | "bestTakedowns"
  | "bestMitigated"
  | "bestTurretDamage"
  | "bestSpellCasts"
  | "bestDpm"
  | "quadraChampions"
  | "mvpChampions"
  | "daysPlayed"
  | "bestDay"
  | "longWins"
  | "killingSprees"
  | "spellCasts"
  | "ccTime"
  | "physicalDamage"
  | "magicDamage"
  | "mitigated"
  | "goldSpent"
  | "turretKills"
  | "turretDamage"
  | "inhibitorKills"
  | "firstTowers"
  | "firstBloods"
  | "skillshotsHit"
  | "skillshotsDodged"
  | "snowballsHit"
  | "soloKills"
  | "enemyChampionImmobilizations"
  | "saveAllyFromDeath"
  | "bestHealing"
  | "bestDamageTaken"
  | "bestGold"
  | "longestAlive"
  | "longestGame"
  | "assistGames"
  | "kdaGames"
  | "pings"
  | "bestCcTime"
  | "games"
  | "wins"
  | "kills"
  | "assists"
  | "deaths"
  | "damage"
  | "damageTaken"
  | "healing"
  | "gold"
  | "cs"
  | "hours"
  | "doubles"
  | "triples"
  | "quadras"
  | "pentas"
  | "champions"
  | "championsWon"
  | "bestKills"
  | "bestAssists"
  | "bestDamage"
  | "bestSpree"
  | "bestCrit"
  | "deathlessWins"
  | "greatScores"
  | "mvps"
  | "favorites"
  | "bestStreak"
  | "mainGames"
  | "masteredChampions"
  | "trueDamage"
  | "pentaChampions"
  | "augmentsPicked"
  | "rampageGames"
  | "quickWins",
  number
>;

export interface ClientChallenge {
  id: number;
  name: string;
  description: string;
  category: string;
  // League tier name in capitals, or "NONE"
  level: string;
  value: number;
  // Only the tiers this challenge has, lowest first: many have a single one
  tiers: { level: string; value: number }[];
  // Lower is better (a leaderboard-style division number)
  reverse: boolean;
  nextThreshold: number | null;
  // Percent of players at or above you, 0..100; null while unranked
  percentile: number | null;
}

export interface ChallengesData {
  challenges: ClientChallenge[];
  totalPoints: number;
  totalLevel: string;
  fetchedAt: number | null;
  // false when this is the saved copy from an earlier session
  live: boolean;
  error?: string;
}

export interface BackupInfo {
  file: string;
  created: number;
  size: number;
  // null when the snapshot exists but couldn't be read
  games: number | null;
  reason: string;
}

export interface RecoveryReport {
  problem: "missing" | "corrupt";
  restoredFrom: string | null;
  quarantined: string | null;
  detail?: string;
}

export interface StorageInfo {
  dbDir: string;
  dbIsDefault: boolean;
  backupDir: string;
  backupIsDefault: boolean;
}

export interface StorageResult {
  status: "ok" | "cancelled" | "error";
  message?: string;
}

export interface ElectronAPI {
  getPresenceSharing: () => Promise<boolean | "pending" | null>;
  setPresenceSharing: (enabled: boolean) => Promise<boolean>;
  onPresenceSharingChanged: (callback: (enabled: boolean) => void) => () => void;
  getStorageInfo: () => Promise<StorageInfo>;
  changeDbFolder: (reset: boolean) => Promise<StorageResult>;
  changeBackupFolder: (reset: boolean) => Promise<StorageResult>;
  openDbFolder: () => Promise<void>;
  getMatchHistory: (
    limit: number,
    offset: number,
    filters?: MatchFilters,
    refresh?: MatchHistoryRefresh,
  ) => Promise<{ matches: MatchListItem[]; total: number; order?: number[] }>;
  getMatchSummary: (filters?: MatchFilters) => Promise<MatchSummary>;
  getMatchFilterOptions: (
    filters?: Pick<MatchFilters, "championId" | "patch" | "queue" | "account">,
  ) => Promise<MatchFilterOptions>;
  getStoredQueues: () => Promise<number[]>;
  getMatchDetail: (gameId: number, account?: string) => Promise<MatchDetail | null>;
  // Empty when the clip opened, otherwise why it did not
  openClip: (gameId: number, name: string) => Promise<string>;
  getTimeline: (gameId: number) => Promise<TimelineData | null>;
  toggleFavorite: (gameId: number) => Promise<boolean>;
  getMatchAnnotations: (gameId: number) => Promise<MatchAnnotations>;
  saveMatchAnnotations: (
    gameId: number,
    annotations: MatchAnnotations,
  ) => Promise<MatchAnnotations>;
  getMatchTags: () => Promise<{ key: string; name: string }[]>;
  getChampionStats: (
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) => Promise<ChampionStats[]>;
  getActivityHeatmap: (
    account?: string,
    timePeriod?: HomeTimePeriod,
    queue?: number,
  ) => Promise<ActivityHeatmapDay[]>;
  getChampionDetailStats: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) => Promise<ChampionDetailStats>;
  getChampionQueueStats: (
    championId: number | null,
    account?: string,
    queue?: number,
    patch?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) => Promise<ChampionQueueStat[]>;
  getChampionRoleStats: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) => Promise<ChampionRoleStat[]>;
  getChampionKeystones: (
    championId: number | null,
    account?: string,
    timePeriod?: HomeTimePeriod,
    queue?: number,
    patch?: string,
    position?: string,
  ) => Promise<ChampionKeystoneStat[]>;
  getChampionWeeklyWinRate: (
    championId: number | null,
    account?: string,
    queue?: number,
    patch?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) => Promise<ChampionWeeklyWinRate[]>;
  getOtherPlayersStats: (queue?: number) => Promise<OtherPlayersStats>;
  getChampionMatchupList: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    // Only games from this many days back; replaces the period
    days?: number,
    position?: string,
  ) => Promise<ChampionMatchupRow[]>;
  getChampionAllyStats: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) => Promise<ChampionAllyRow[]>;
  getAugmentStats: (
    championId?: number,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) => Promise<AugmentStats[]>;
  getAugmentDetail: (
    augmentId: number,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) => Promise<AugmentDetail>;
  getAugmentStatsDetailed: (
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) => Promise<AugmentStatsDetailedResult>;
  getDashboard: (
    filters?: Pick<MatchFilters, "championId" | "patch" | "queue" | "account" | "timePeriod">,
  ) => Promise<DashboardData>;
  getHomeDashboard: (
    account: HomeAccountFilter,
    timePeriod: HomeTimePeriod,
    queue: number | number[] | undefined,
  ) => Promise<HomeDashboardPayload>;
  getHomeMatchList: (
    account: HomeAccountFilter,
    queue: number | number[] | undefined,
    limit: number,
  ) => Promise<HomeMatchListPayload>;
  getLastGame: (
    account: string,
    queue: number | undefined,
    versus?: "everyone" | "mine",
  ) => Promise<LastGame | null>;
  getChampionMatchHistory: (
    championId: number | null,
    limit: number,
    offset: number,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) => Promise<{ matches: MatchListItem[]; total: number }>;
  getChampionRecords: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) => Promise<ChampionRecordsResult>;
  getChampionItemStats: (
    championId: number,
    patch?: string,
    queue?: number,
    account?: string,
  ) => Promise<ItemStats[]>;
  getTierList: (queue: number, patch?: string) => Promise<ChampionMetaRow[]>;
  getAugmentTierList: (queue: number, patch?: string) => Promise<ChampionMetaRow[]>;
  getItemTierList: (queue: number, patch?: string) => Promise<ChampionMetaRow[]>;
  getRuneTierList: (queue: number, patch?: string) => Promise<ChampionMetaRow[]>;
  getChampionMeta: (championId: number, queue: number, patch?: string) => Promise<ChampionMeta>;
  getChampionBuilds: (championId: number, queue: number, patch?: string) => Promise<ChampionBuilds>;
  getOwnedBuildComparison: (filters: OwnedBuildComparisonFilter) => Promise<OwnedBuildComparison>;
  getChampionSkillOrders: (
    championId: number,
    patch?: string,
    queue?: number,
    account?: string,
  ) => Promise<ChampionSkillOrdersResult>;
  getTeammateStats: (
    queue?: number,
    relation?: "friends" | "enemies",
    timePeriod?: HomeTimePeriod,
    account?: string,
    pick?: TeammatePick,
  ) => Promise<TeammateStats[]>;
  getTeammateGroups: (
    queue?: number,
    timePeriod?: HomeTimePeriod,
    account?: string,
  ) => Promise<import("./groups").TeammateGroup[]>;
  getTeammateGroup: (
    id: string,
    queue?: number,
    timePeriod?: HomeTimePeriod,
    account?: string,
  ) => Promise<GroupDetail | null>;
  getFriendImpact: (
    key: string,
    queue?: number,
    timePeriod?: HomeTimePeriod,
    account?: string,
  ) => Promise<FriendImpact>;
  getScoreSpread: (
    queue: number,
    champion: number,
    puuid?: string,
  ) => Promise<{ queue: number; rows: { score: number; n: number }[] }>;
  getScoreParts: (
    gameId: number,
    participantId?: number,
    account?: string,
  ) => Promise<ScoreParts | null>;
  getMatchInsights: (queue?: number, account?: string, days?: number) => Promise<MatchInsights>;
  getTeammateChampions: (
    queue?: number,
    relation?: "friends" | "enemies",
    timePeriod?: HomeTimePeriod,
    account?: string,
  ) => Promise<TeammateChampionStats[]>;
  getTeammateDetail: (
    key: string,
    queue?: number,
    relation?: "friends" | "enemies",
    timePeriod?: HomeTimePeriod,
    account?: string,
  ) => Promise<TeammateDetail | null>;
  getOwnedItemStats: (
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) => Promise<OwnedItemStatsResult & OwnedItemStats[]>;
  getOwnedRunePages: (queue?: number, patch?: string, account?: string) => Promise<OwnedRunePage[]>;
  getRuneHistory: (queue?: number, patch?: string, account?: string) => Promise<RuneHistoryGame[]>;
  getRuneData: () => Promise<RuneData>;
  getRuneTrees: () => Promise<RuneTreeLayout>;
  getOwnedItemDetail: (
    itemIds: number[],
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
  ) => Promise<ItemDetail>;
  getTrends: (
    queue?: number,
    account?: string,
    timePeriod?: TrendsRange,
    patch?: string,
  ) => Promise<TrendsData>;
  getPatchComparison: (
    filters: PatchComparisonFilter,
  ) => Promise<[PatchComparisonRow, PatchComparisonRow]>;
  getPatchComparisonPatches: (account: string, queue?: number) => Promise<string[]>;
  getAccountComparison: (filters: AccountComparisonFilter) => Promise<AccountComparisonResult>;
  getTrendsAugments: (
    queue?: number,
    account?: string,
    timePeriod?: TrendsRange,
  ) => Promise<TrendsAugments>;
  getRecapGames: (queue?: number, account?: string) => Promise<RecapGame[]>;
  getRecords: (queue?: number, account?: string) => Promise<RecordsData>;
  getGlobalChampionDetail: (
    championId: number | null,
    patch?: string,
    queue?: number,
    account?: string,
    timePeriod?: HomeTimePeriod,
    position?: string,
  ) => Promise<GlobalChampionDetail>;
  getAllSummonerPuuids: () => Promise<string[]>;
  listAccountsWithData: (scope?: {
    queue?: number | number[];
    timePeriod?: HomeTimePeriod;
  }) => Promise<AccountListItem[]>;

  getAccountSnapshot: (puuid: string) => Promise<AccountSnapshot | null>;
  getCurrentPuuid: () => Promise<string | null>;
  getSavedSummoners: () => Promise<
    Array<{
      puuid: string;
      game_name: string | null;
      tag_line: string | null;
      profile_icon: number | null;
      updated_at: number;
      games: number;
    }>
  >;
  deleteSummoner: (
    puuid: string,
  ) => Promise<
    { deletedGames: number; deletedTrackedRows: number } | { cancelled: true; error?: string }
  >;
  getProfile: () => Promise<LocalProfile>;
  getCurrentSummonerProfileIcon: () => Promise<number | null>;
  getCurrentSummoner: () => Promise<CurrentSummoner>;
  getProfileExtras: () => Promise<ProfileExtras>;
  getChampionMastery: (championId: number) => Promise<MasteryChampion | null>;
  getDebugEnabled: () => Promise<boolean>;
  refreshGames: () => Promise<{ newGames: number; totalGames: number } | { error: string }>;
  startDataDownload: (options: DataDownloadOptions) => Promise<
    | { started: true }
    | {
        started: false;
        reason: "already-running" | "unsupported" | "unsupported-filter" | "cancelled";
        by?: string;
      }
  >;
  // Starts the rest of the last stopped run, after the checks and the backup question
  continueDataDownload: () => Promise<
    | { started: true }
    | {
        started: false;
        reason: "already-running" | "cannot-continue" | "blocked" | "cancelled";
        by?: string;
        checks?: PreflightCheck[];
      }
  >;
  getDataDownloadState: () => Promise<DataDownloadState>;
  // Read only: the checks before a start, and what a run would work through
  preflightDataDownload: (options: DataDownloadOptions) => Promise<PreflightCheck[]>;
  planDataDownload: (options: DataDownloadOptions) => Promise<StepPlan[] | { error: string }>;
  // Read only, but lists each account's games on the history service (needs the client)
  planSmartFill: (options: DataDownloadOptions) => Promise<SmartFillPlan | { error: string }>;
  onSmartPlanProgress: (callback: (text: string) => void) => () => void;
  onDataDownloadUpdate: (callback: (update: DataDownloadState) => void) => () => void;
  getJobsState: () => Promise<JobsState>;
  stopJob: (id: string) => Promise<void>;
  pauseJob: (id: string) => Promise<void>;
  resumeJob: (id: string) => Promise<void>;
  onJobsUpdate: (callback: (update: JobsUpdate) => void) => () => void;
  cancelBackfill: () => Promise<void>;
  isBackfillRunning: () => Promise<boolean>;
  // Backups, export, import or restore going on in the main process
  isAppBusy: () => Promise<boolean>;
  onAppBusy: (callback: (busy: boolean) => void) => () => void;
  onBackfillProgress: (callback: (progress: BackfillProgress) => void) => () => void;
  onBackfillDone: (result: (result: BackfillResult | { error: string }) => void) => () => void;
  getLcuStatus: () => Promise<LcuStatus>;
  getLiveSession: () => Promise<LiveSessionData | null>;
  getStatRecords: (filters?: {
    championId?: number;
    stat?: string;
    queueId?: number;
    excludeGameId?: number;
  }) => Promise<LiveStatRecord[]>;
  getGameStatPeaks: (
    gameId: number,
  ) => Promise<Array<{ stat: string; peak: number; final: number }>>;
  getGameLiveData: (gameId: number) => Promise<StoredLiveGame | null>;
  getPostGameData: () => Promise<PostGameRecord[]>;
  getLiveFull: () => Promise<LiveFull>;
  getLiveHistory: (hydratedGameId?: number) => Promise<{
    gameId: number;
    series: Pick<LiveSeriesPoint, "t" | "ORDER" | "CHAOS">[];
    peaks: Record<string, number>;
    log: LiveLog;
  } | null>;
  getChampionDataVersion: () => Promise<string>;
  getChampionData: () => Promise<ChampionData>;
  getQueueNames: () => Promise<Record<number, string>>;
  getAugmentData: (patch?: string) => Promise<AugmentData>;
  resolveAugmentIcon: (id: number, patch?: string) => Promise<string | null>;
  cacheDragonAsset: (remoteUrl: string) => Promise<string | null>;
  getItemData: (patch?: string) => Promise<ItemData>;
  getSummonerSpellData: () => Promise<SummonerSpellData>;
  getChampionAbilities: (championIds: number[]) => Promise<Record<number, ChampionAbilities>>;
  getChampionSkins: (championId: number) => Promise<ChampionSkin[]>;
  getKillMap: (filter: DeathSummaryFilter) => Promise<KillMapMode[]>;
  getDeathSummary: (filter: DeathSummaryFilter) => Promise<DeathSummary>;
  onDeathProgress: (callback: (progress: { done: number; total: number }) => void) => () => void;
  onStatusChanged: (callback: (status: LcuStatus) => void) => () => void;
  onGamesUpdated: (callback: (update: GamesUpdate) => void) => () => void;
  // Questions the main process asks in the window (backup, storage); the answer is a button index
  // Right-click in a text field or on selected text
  onEditMenu: (callback: (request: EditMenuRequest) => void) => () => void;
  runEdit: (command: EditCommand) => Promise<void>;
  onConfirmAsk: (callback: (request: ConfirmRequest) => void) => () => void;
  answerConfirm: (id: number, response: number) => Promise<void>;
  confirmReady: () => void;
  setZoom: (factor: number) => void;
  getSetting: (key: string) => Promise<string | null>;
  getStartupSettings: (keys: string[]) => Promise<(string | null)[]>;
  getPersonalGoals: () => Promise<PersonalGoalsState>;
  updatePersonalGoal: (id: string | undefined, input: PersonalGoalInput | null) => Promise<void>;
  isAutoStartSupported: () => Promise<boolean>;
  isLadderAvailable: () => Promise<boolean>;
  getLeaderboard: (period: LadderPeriod, mode: LadderMode) => Promise<Leaderboard | null>;
  getLadderRecords: (period: LadderPeriod, mode: LadderMode) => Promise<LadderRecords | null>;
  setSetting: (key: string, value: string) => Promise<void>;
  exportData: () => Promise<{
    success: boolean;
    path?: string;
    games?: number;
    skipped?: number;
    error?: string;
  }>;
  onExportProgress: (callback: (progress: ExportProgress) => void) => () => void;
  getDbStats: () => Promise<DbStats>;
  // null scans every saved account; `puuids` these accounts instead; `everything` every stored
  // game, hidden queues and accounts included
  // Runs as a Database Manager job; `queue` as the views take it, `only` one check
  scanMissingData: (options: {
    puuid: string | null;
    puuids?: string[];
    everything?: boolean;
    mode?: ScanMode;
    queue?: number;
    only?: string;
  }) => Promise<ScanResult>;
  // The Scanner's "By queue" view: count again as a scan job, or the last saved count
  countCoverage: () => Promise<CoverageResult>;
  // Maintenance: measure as a job (no writes), the last measure, and compacting at the next start
  measureDatabase: () => Promise<{ ok: true } | { ok: false; message: string }>;
  getLastMeasure: () => Promise<MaintenanceSize | null>;
  // Table browser, read-only: the tables (rows from the last measure, null when not measured),
  // one table's rows counted, and one page with player ids masked unless showIds
  getTableSchema: () => Promise<{ schema: TableSchema; rows: Record<string, number | null> }>;
  countTableRows: (table: string) => Promise<number>;
  browseTable: (
    query: BrowseQuery,
    showIds: boolean,
  ) => Promise<{ ok: true; columns: string[]; rows: string[][] } | { ok: false; message: string }>;
  getCompactState: () => Promise<CompactState>;
  setCompactPending: (
    on: boolean,
  ) => Promise<{ ok: true; state: CompactState } | { ok: false; message: string }>;
  getLastCoverage: () => Promise<QueueCoverage | null>;
  // The repair plan for checks of the last scan, worked out in the main process
  repairPlan: (
    checks: string[],
  ) => Promise<{ ok: true; plan: RepairAction[] } | { ok: false; message: string }>;
  // Asks about a backup, then runs the plan as a job
  // With a game id: the inspector's Rebuild of that game from its stored data
  runRepair: (checks: string[], gameId?: number) => Promise<RepairRunResult>;
  // The stored game's JSON with player ids as "Player N"; null when only rows are stored
  inspectorRaw: (gameId: number) => Promise<{ json: string; bytes: number } | null>;
  // Asks first (rows to remove, then a backup), then deletes one game
  deleteGame: (gameId: number) => Promise<GameDeleteResult>;
  // One of the existing repairs as a job, with the backup question when it writes much
  runRepairTool: (id: RepairToolId) => Promise<RepairRunResult>;
  inspectGame: (gameId: number) => Promise<GameInspection | null>;
  // `without`: leave this game out
  getAchievementTotals: (
    queue?: number,
    account?: string,
    without?: number,
  ) => Promise<AchievementTotals>;
  getChallenges: () => Promise<ChallengesData>;
  importData: () => Promise<{
    success: boolean;
    imported?: number;
    total?: number;
    skipped?: number;
    skippedTimelines?: number;
    error?: string;
  }>;
  onImportProgress: (callback: (progress: ImportProgress) => void) => () => void;
  listBackups: () => Promise<BackupInfo[]>;
  // Read-only jobs: a packed backup is unpacked into the temp folder and removed after
  // Every saved account with its stored account data
  getAccountData: () => Promise<SavedAccountData[]>;
  getStaticDataState: () => Promise<StaticDataState>;
  // Downloads every static data set again as a job; nothing goes into the database
  refreshStaticData: () => Promise<{ ok: true } | { ok: false; message: string }>;
  // Asks about a backup, then refreshes the accounts (null: all) as a job
  refreshAccountData: (puuids: string[] | null) => Promise<AccountRefreshResult>;
  verifyBackup: (file: string) => Promise<BackupCheckResult<BackupVerify>>;
  compareBackup: (file: string) => Promise<BackupCheckResult<BackupCompare>>;
  createBackup: () => Promise<{ success: boolean; backup?: BackupInfo; error?: string }>;
  restoreBackup: (
    file: string,
  ) => Promise<{ success: boolean; games?: number; cancelled?: boolean; error?: string }>;
  getRecoveryReport: () => Promise<RecoveryReport | null>;
  openBackupFolder: () => Promise<void>;
  getVersion: () => Promise<string>;
  getDiagnostics: (probe: boolean) => Promise<Diagnostics>;
  sendReport: () => Promise<boolean>;
  getDatabaseFacts: () => Promise<DatabaseFacts>;
  openProgramFolder: () => Promise<void>;
  openLogsFolder: () => Promise<void>;
  // Asks where to save; false when the dialog was cancelled
  saveReport: (text: string, data: unknown) => Promise<boolean>;
  copyText: (text: string) => Promise<void>;
  // Copies that part of the window as an image; false when nothing could be captured
  copyImage: (area: { x: number; y: number; width: number; height: number }) => Promise<boolean>;
  saveMatchPng: (area: MatchPngCapture) => Promise<"saved" | "canceled" | "failed">;
  checkForUpdate: () => Promise<UpdateInfo>;
  cancelDownload: () => Promise<boolean>;
  downloadUpdate: (assetUrl: string) => Promise<{ success: boolean; error?: string }>;
  onUpdateProgress: (callback: (progress: UpdateProgress) => void) => () => void;
  openUrl: (url: string) => Promise<void>;
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<void>;
  closeWindow: () => Promise<void>;
  isWindowMaximized: () => Promise<boolean>;
  onMaximizedChanged: (callback: (maximized: boolean) => void) => () => void;
}

export interface ExportProgress {
  phase:
    | "games"
    | "challenges"
    | "telemetry"
    | "timeline-status"
    | "timeline-frames"
    | "timeline-events"
    | "done";
  current: number;
  total: number;
  label: string;
  /** Whole export, 0-100 */
  percent: number;
}

export interface ImportProgress {
  phase:
    | "reading"
    | "games"
    | "timeline-status"
    | "timeline-frames"
    | "timeline-events"
    | "finishing"
    | "done";
  current: number;
  total: number;
  label: string;
  /** 0-100, by records done (by bytes read for files without totals); null when unknown */
  percent: number | null;
}

export interface TimelineStatus {
  game_id: number;
  fetched_at: number;
  frame_count: number;
  event_count: number;
  fetch_error: string | null;
}

export interface DamageSplit {
  physical: number;
  magic: number;
  true: number;
}

// One line of a death's damage report, as the League client records it
export interface DeathHit extends DamageSplit {
  // 0 for turrets, minions and monsters
  participantId: number;
  type: string;
  spellName: string;
  spellSlot: number;
  basic: boolean;
}

export type ChampionAbilityKey = "Passive" | "Q" | "W" | "E" | "R";
export type ChampionAbilities = Partial<
  Record<ChampionAbilityKey, { name: string; iconUrl: string }>
>;

export type ChampionSkin = {
  // Skin number within the champion; 0 is the default look
  num: number;
  name: string;
  splash: string;
  centered: string;
};

export interface TimelineFrame {
  frame_index: number;
  timestamp_ms: number;
  participant_id: number;
  puuid: string | null;
  level: number | null;
  xp: number | null;
  gold: number | null;
  cs: number | null;
  position_x: number | null;
  position_y: number | null;
  attack_damage: number | null;
  ability_power: number | null;
  armor: number | null;
  magic_resist: number | null;
  attack_speed: number | null;
  ability_haste: number | null;
  move_speed: number | null;
  max_health: number | null;
  current_health: number | null;
  // Damage to champions so far; only timelines from the match history service carry it
  damage?: number | null;
  // Damage received so far, by type
  taken?: DamageSplit | null;
  // Unspent gold at this moment
  pocket_gold?: number | null;
}

export interface TimelineEvent {
  event_index: number;
  timestamp_ms: number;
  event_type: string;
  participant_id: number | null;
  killer_id: number | null;
  victim_id: number | null;
  team_id: number | null;
  item_id: number | null;
  skill_slot: number | null;
  level_up_type: string | null;
  ward_type: string | null;
  building_type: string | null;
  monster_type: string | null;
  monster_subtype: string | null;
  position_x: number | null;
  position_y: number | null;
  assisting_participant_ids: string | null;
  shutdown_bounty?: number | null;
  // Champion kills only: what hit the victim before dying
  damage_received?: DeathHit[];
  // Champion kills only: damage the victim dealt just before dying
  damage_dealt?: number;
  // Level ups only
  level?: number;
  // Champion transforms only, such as Kayn's form
  transform_type?: string;
}

export interface DeathSummaryFilter {
  queue?: number;
  account?: string;
  // How many days back; null is everything
  days: number | null;
  patch?: string;
  // Your champion; null is every champion
  championId: number | null;
}

// One mode's kills and deaths on its map, counted per cell; each side of the map on its own
export interface KillMapMode {
  label: string;
  gameMode: string;
  // Game units along one side of a cell
  cellSize: number;
  // Games with a timeline, by team id
  games: Record<number, number>;
  cells: { team: number; x: number; y: number; deaths: number; kills: number }[];
}

export interface ImpactSide {
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
}

// Your own games with and without one friend, and whose kills each of you assisted
export interface FriendImpact {
  together: ImpactSide;
  apart: ImpactSide;
  // Games together that have a timeline
  kills: { games: number; yours: number; theyHelped: number; theirs: number; youHelped: number };
}

export interface GroupDetail {
  // You first, with a null key
  members: {
    key: string | null;
    name: string;
    kills: number;
    deaths: number;
    assists: number;
    champions: { championId: number; games: number; wins: number }[];
  }[];
  // Newest first; the champions follow the order of the members
  games: {
    game_id: number;
    account?: string;
    game_creation: number;
    win: number;
    champions: number[];
  }[];
}

// Your deaths over many games
export interface DeathSummary {
  // Games with a timeline, and matching games that have none
  games: number;
  withoutTimeline: number;
  deaths: number;
  split: DamageSplit;
  turretDamage: number;
  minionDamage: number;
  // Deaths per minute of game time
  byMinute: number[];
  // Enemy champions by damage done to you before your deaths; games is how often you faced them
  threats: Array<{ championId: number; damage: number; games: number; kills: number }>;
  // Every champion of yours in the range, whatever champion is picked
  yourChampions: Array<{ championId: number; games: number; deaths: number; split: DamageSplit }>;
}

export interface ScoreParts {
  champion: number;
  queue: number;
  // Other games of that champion the parts were weighed against
  games: number;
  // Heaviest part first; totals are per minute. `below` is the share of those games it beat.
  parts: { key: string; value: number; below: number }[];
}

export interface MatchInsights {
  leads: Array<{
    minute: number;
    games: number;
    avgCs: number | null;
    buckets: Array<{ label: string; games: number; wins: number }>;
  }>;
  queues: Array<{
    queueId: number;
    games: number;
    wins: number;
    goldPerMin: number | null;
    csPerMin: number | null;
    objectiveDamage: number | null;
    turretDamage: number | null;
  }>;
  // The same queues over the period just before; null when the range reaches back to the first game
  previousQueues: MatchInsights["queues"] | null;
}

export interface TimelineData {
  status: TimelineStatus | null;
  frames: TimelineFrame[];
  events: TimelineEvent[];
}

// One entry over every participant of the saved games
export interface ChampionMetaRow {
  // Champion, item, augment or rune id
  id: number;
  games: number;
  wins: number;
}

export type EnemyTeamType = "tanky" | "magic" | "physical" | "healing" | "crowdControl";

// How every player of a champion builds it, from the timelines and final items of saved games
export interface ChampionBuilds {
  order: {
    // First, second and third finished item; the times are averages
    slots: { games: number; avgMs: number; items: (ChampionMetaRow & { avgMs: number })[] }[];
    // Games where the skill order was settled, and the most common orders ("QEW")
    skillGames: number;
    skills: { order: string; games: number; wins: number }[];
  };
  // Items bought more often against a kind of enemy team; shares in percent of games
  enemyTypes: {
    type: EnemyTeamType;
    games: number;
    items: { id: number; games: number; share: number; usual: number }[];
  }[];
}

export interface ChampionMeta {
  games: number;
  wins: number;
  // The most frequent trio of finished items
  build: { items: number[]; games: number; wins: number } | null;
  items: ChampionMetaRow[];
  augments: ChampionMetaRow[];
  // id is the enemy champion; wins are this champion's
  strongAgainst: ChampionMetaRow[];
  weakAgainst: ChampionMetaRow[];
  // id is the ally champion
  strongWith: ChampionMetaRow[];
  // Per minute, in percent above or below the average participant of the same games
  profile: { key: "damage" | "taken" | "healing" | "crowdControl" | "deaths"; percent: number }[];
}
