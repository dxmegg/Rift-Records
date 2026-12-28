import type {
  DashboardData,
  HomeAccountFilter,
  HomeDashboardPayload,
  HomeTimePeriod,
  RecordsData,
} from "../../shared/api";
import { getCachedDashboard, setCachedDashboard } from "./dashboard-cache";
import { getLastHomeSession } from "./home-session";
import { getChampionStatsAll, getDashboardData, getRecords } from "./stats";

export function getHomeDashboard(
  account: HomeAccountFilter,
  timePeriod: HomeTimePeriod,
  queue: number | number[] | undefined,
): HomeDashboardPayload {
  // No account and "all" read different tables, so they need different keys
  const cacheKey = `${account ?? ""}|${timePeriod}|${queue ?? "all"}`;
  const cached = getCachedDashboard(cacheKey);
  if (cached) return cached;
  const startedAt = Date.now();
  // Home omits team shares, which aggregate the entire participant table.
  const dashboard = getDashboardData({ account, queue }, timePeriod, false) as DashboardData & {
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
    avgScore: number | null;
    teamAvgScore: number;
  };
  const records = getRecords(queue, account, timePeriod, false) as RecordsData;
  const championStats = getChampionStatsAll(undefined, queue, account, timePeriod) as Array<{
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
          puuid: record.match.puuid,
          gameCreation: record.match.game_creation,
          win: record.match.win,
        }
      : null;
  const result: HomeDashboardPayload = {
    ...(timePeriod === "full" ? { lastSession: getLastHomeSession(account, queue) } : {}),
    summary: {
      totalGames: dashboard.totalGames,
      remakes: (dashboard as { remakes?: number }).remakes ?? 0,
      wins: dashboard.wins,
      losses: dashboard.totalGames - dashboard.wins,
      totalKills: dashboard.totalKills,
      totalDeaths: dashboard.totalDeaths,
      totalAssists: dashboard.totalAssists,
      avgKills:
        dashboard.statsEligibleGames > 0 ? dashboard.totalKills / dashboard.statsEligibleGames : 0,
      avgDeaths:
        dashboard.statsEligibleGames > 0 ? dashboard.totalDeaths / dashboard.statsEligibleGames : 0,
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
      csPerMin: dashboard.csPerMin ?? null,
      avgGameLength:
        dashboard.statsEligibleGames > 0
          ? dashboard.statsEligibleDuration / dashboard.statsEligibleGames
          : 0,
      avgGold: dashboard.avgGold,
      goldTotal: dashboard.goldTotal,
      avgScore: dashboard.avgScore,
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
}
