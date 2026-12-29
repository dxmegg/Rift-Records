import { db } from "../../db";
import zlib from "zlib";
import { damageToAll } from "../../../shared/match-extras";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
import { allGoldSwings } from "../gold-swings";
import { NO_STATS_QUEUE_IDS } from "../../../shared/queues";
import type {
  DashboardData,
  OtherPlayersStats,
  RecordsData,
  StatRecord,
} from "../../../shared/api";
import { ARENA_QUEUE_IDS, QUEUE_LABELS } from "../../../shared/queues";
import {
  applyQueueFilter,
  applyTimeFilter,
  participantFilter,
  statsSource,
  EXCLUDED_ITEM_IDS,
  EXCLUDED_STATS_SQL,
  EXCLUDED_CS_SQL,
  ownerFilter,
  firstAugmentSlot,
} from "../filters";
import { TRINKET_ITEM_IDS } from "./items";
import { pentakillMs } from "../../../shared/match-insights";

export interface ActivityHeatmapDay {
  day: string;
  games: number;
}

// The period picks how coarse a heatmap tile is, so it also picks how far back the
// rows must reach: 26 weeks of days or weeks, or 24 months of tiles. 24h shows 24
// hourly tiles, so it gets two days to cover a partly elapsed first hour.
const HEATMAP_WINDOW_DAYS = { "24h": 2, "7d": 182, "30d": 760, full: 182 } as const;

export function getActivityHeatmap(
  account?: string,
  timePeriod?: "24h" | "7d" | "30d" | "full",
  queue?: number,
): ActivityHeatmapDay[] {
  const statsPlaceholders = NO_STATS_QUEUE_IDS.map(() => "?").join(",");
  const where = [
    "g.is_remake = 0",
    "g.source != 'search-import'",
    `g.queue_id NOT IN (${statsPlaceholders})`,
    "g.game_creation >= ?",
  ];
  const windowDays = HEATMAP_WINDOW_DAYS[timePeriod ?? "7d"];
  const params: any[] = [...NO_STATS_QUEUE_IDS, Date.now() - windowDays * 24 * 60 * 60 * 1000];

  where.push(ownerFilter("mp", account));
  if (account && account !== "all") params.push(account);
  // With no queue chosen this leaves out the hidden ones, like every other view
  applyQueueFilter(where, params, queue);

  // Hourly tiles are bucketed in the renderer's local time, so 24h returns one
  // ISO timestamp per game instead of UTC-day counts.
  const hourly = timePeriod === "24h";
  return db
    .prepare(`
      SELECT ${
        hourly
          ? "strftime('%Y-%m-%dT%H:%M:%SZ', g.game_creation / 1000, 'unixepoch') AS day, 1 AS games"
          : "strftime('%Y-%m-%d', g.game_creation / 1000, 'unixepoch', 'localtime') AS day, COUNT(*) AS games"
      }
      FROM match_participants mp
      JOIN games g ON g.game_id = mp.game_id
      WHERE ${where.join(" AND ")}
      ${hourly ? "ORDER BY g.game_creation ASC" : "GROUP BY day ORDER BY day ASC"}
    `)
    .all(...params) as ActivityHeatmapDay[];
}

// What everyone else in the user's games picked and built. Every saved account counts as "the user",
// matched by Riot ID too because the client and the Riot API can give one account different ids.
export function getOtherPlayersStats(queue?: number): OtherPlayersStats {
  return cachedQuery("getOtherPlayersStats", [queue], DEFAULT_TTL_MS, () => {
    const filter = participantFilter(undefined, queue, "mp");
    const others = `
      WITH others AS MATERIALIZED (
        -- Only what is read below: copying every column made the page twice as slow
        SELECT mp.game_id, mp.participant_id, mp.champion_id, mp.win,
          ${[0, 1, 2, 3, 4, 5, 6].map((i) => `mp.item${i}`).join(", ")}
        FROM match_participants mp
        WHERE ${filter.sql}
          -- Two list lookups: one correlated subquery with an OR ran twice as long
          AND (mp.puuid IS NULL OR mp.puuid NOT IN (SELECT puuid FROM summoner))
          AND (mp.game_name IS NULL OR mp.tag_line IS NULL
            OR (LOWER(mp.game_name), LOWER(mp.tag_line)) NOT IN (
              SELECT LOWER(game_name), LOWER(tag_line) FROM summoner
              WHERE game_name IS NOT NULL AND tag_line IS NOT NULL))
      )`;
    const rows = (select: string) =>
      db.prepare(`${others} ${select}`).all(...filter.params) as OtherPlayersStats["champions"];
    const skippedItems = [...EXCLUDED_ITEM_IDS, ...TRINKET_ITEM_IDS].join(", ");
    return {
      champions: rows(`
        SELECT champion_id AS id, COUNT(*) AS count, SUM(win) AS wins
        FROM others WHERE champion_id > 0 GROUP BY champion_id`),
      augments: rows(`
        SELECT a.augment_id AS id, COUNT(*) AS count, SUM(a.win) AS wins
        FROM others o
        JOIN match_participant_augments a
          ON a.game_id = o.game_id AND a.participant_id = o.participant_id
        WHERE a.augment_id > 0
          AND ${firstAugmentSlot("match_participant_augments", "a", ["game_id", "participant_id"])}
        GROUP BY a.augment_id`),
      items: rows(`
        SELECT id, COUNT(*) AS count, SUM(win) AS wins FROM (
          ${[0, 1, 2, 3, 4, 5, 6].map((i) => `SELECT game_id, participant_id, item${i} AS id, win FROM others`).join(" UNION ")}
        )
        WHERE id > 0 AND id NOT IN (${skippedItems})
        GROUP BY id`),
    };
  });
}

export function getDashboardData(
  filters?: {
    championId?: number;
    patch?: string;
    queue?: number | number[];
    account?: string;
  },
  timePeriod?: "24h" | "7d" | "30d" | "full",
  includeTeamShares = true,
): DashboardData {
  const source = statsSource(filters?.account, filters?.championId != null ? "champion" : "game");
  const where: string[] = ["g.is_remake = 0", source.accountFilter];
  const params: any[] = filters?.account && filters.account !== "all" ? [filters.account] : [];
  if (filters?.championId != null) {
    where.push("ps.champion_id = ?");
    params.push(filters.championId);
  }

  if (filters?.patch) {
    where.push("g.game_version = ?");
    params.push(filters.patch);
  }
  applyQueueFilter(where, params, filters?.queue);
  where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);
  const timeFilter = applyTimeFilter(timePeriod);
  const whereSql = `WHERE ${where.join(" AND ")} ${timeFilter.sql}`;
  const queryParams = [...params, ...timeFilter.params];

  const totals = db
    .prepare(`
    SELECT COUNT(*) as totalGames,
           SUM(g.game_duration) as totalDuration,
           SUM(g.game_duration) as totalTimeSeconds,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN g.game_duration ELSE 0 END) as statsEligibleDuration,
           SUM(ps.win) as wins,
           COUNT(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN 1 END) as statsEligibleGames,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.kills ELSE 0 END) as totalKills,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.deaths ELSE 0 END) as totalDeaths,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.assists ELSE 0 END) as totalAssists,
           AVG(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.total_damage_dealt END) as avgDamageDealt,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.total_damage_dealt ELSE 0 END) as damageDealtTotal,
           AVG(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.total_damage_taken END) as avgDamageTaken,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.total_damage_taken ELSE 0 END) as damageTakenTotal,
           AVG(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.total_heal END) as avgDamageHealed,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.total_heal ELSE 0 END) as damageHealedTotal,
           AVG(CASE WHEN g.queue_id NOT IN (${EXCLUDED_CS_SQL}) THEN ps.cs END) as avgCs,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_CS_SQL}) THEN ps.cs END) as csTotal,
           AVG(CASE WHEN g.queue_id NOT IN (${EXCLUDED_CS_SQL}) AND g.game_duration >= 60 THEN ps.cs * 60.0 / g.game_duration END) as csPerMinAvg,
           AVG(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.gold_earned END) as avgGold,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.gold_earned END) as goldTotal,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.double_kills ELSE 0 END) as doubles,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.triple_kills ELSE 0 END) as triples,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.quadra_kills ELSE 0 END) as quadras,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.penta_kills ELSE 0 END) as pentas,
           COUNT(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) AND ps.double_kills > 0 THEN 1 END) as gamesWithDoubles,
           COUNT(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) AND ps.triple_kills > 0 THEN 1 END) as gamesWithTriples,
           COUNT(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) AND ps.quadra_kills > 0 THEN 1 END) as gamesWithQuadras,
           COUNT(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) AND ps.penta_kills > 0 THEN 1 END) as gamesWithPentas,
           AVG(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.score END) as avgScore,
           AVG(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) AND ps.win = 1 THEN ps.score END) as avgScoreWins,
           AVG(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) AND ps.win = 0 THEN ps.score END) as avgScoreLosses,
           -- ps.score, not score_raw: the raw value goes past the 0..100 scale the app shows
           MAX(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.score END) as bestScore,
           MIN(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) THEN ps.score END) as worstScore,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) AND ps.score_badge = 'MVP' THEN 1 ELSE 0 END) as mvps,
           SUM(CASE WHEN g.queue_id NOT IN (${EXCLUDED_STATS_SQL}) AND ps.score_badge = 'ACE' THEN 1 ELSE 0 END) as aces,
           -- Every total here pools all tracked accounts; games whose owner was
           -- never resolved carry an empty puuid and aren't an account
           COUNT(DISTINCT NULLIF(${filters?.account ? "ps.puuid" : "g.puuid"}, '')) as accounts
    FROM ${source.table} ${source.alias}
    JOIN games g ON ${source.alias}.game_id = g.game_id
    ${whereSql}
  `)
    .get(...queryParams) as any;

  // Remakes stay out of every stat; they are only counted so the page can say how many there were
  const remakes = (
    db
      .prepare(`
    SELECT COUNT(*) as n
    FROM ${source.table} ${source.alias}
    JOIN games g ON ${source.alias}.game_id = g.game_id
    ${whereSql.replace("g.is_remake = 0", "g.is_remake = 1")}
  `)
      .get(...queryParams) as { n: number }
  ).n;

  const recentForm = db
    .prepare(`
    SELECT ps.win, ps.score, g.game_id, g.is_remake, ps.champion_id, ps.kills, ps.deaths, ps.assists,
           ${filters?.account ? "ps.puuid" : "g.puuid"} AS puuid,
           g.game_creation, g.game_duration, ps.total_damage_dealt, g.queue_id
    FROM games g
    JOIN ${source.table} ${source.alias} ON g.game_id = ${source.alias}.game_id
    ${whereSql}
    ORDER BY g.game_creation DESC
    LIMIT 250
  `)
    .all(...queryParams) as DashboardData["recentForm"];

  const recentStreakRows = db
    .prepare(`
    SELECT ps.win
    FROM games g
    JOIN ${source.table} ${source.alias} ON g.game_id = ${source.alias}.game_id
    ${whereSql}
    ORDER BY g.game_creation DESC
    LIMIT 10
  `)
    .all(...queryParams) as Array<{ win: number }>;
  let recentStreak = 0;
  if (recentStreakRows.length > 0) {
    const direction = recentStreakRows[0].win === 1 ? 1 : -1;
    let count = 0;
    for (const row of recentStreakRows) {
      if ((row.win === 1 ? 1 : -1) !== direction) break;
      count++;
    }
    recentStreak = direction * count;
  }

  const topChampions = db
    .prepare(`
    SELECT
      ps.champion_id,
      COUNT(*) as games,
      SUM(ps.win) as wins,
      ROUND(AVG(ps.kills), 1) as avg_kills,
      ROUND(AVG(ps.deaths), 1) as avg_deaths,
      ROUND(AVG(ps.assists), 1) as avg_assists
    FROM ${source.table} ${source.alias}
    JOIN games g ON ${source.alias}.game_id = g.game_id
    ${whereSql} AND g.queue_id NOT IN (${EXCLUDED_STATS_SQL})
    GROUP BY ps.champion_id
    ORDER BY games DESC
    LIMIT 20
  `)
    .all(...queryParams) as DashboardData["topChampions"];

  // Five champions with the most of each multikill
  const mkRows = db
    .prepare(`
    SELECT ps.champion_id,
           SUM(ps.double_kills) as d, SUM(ps.triple_kills) as t,
           SUM(ps.quadra_kills) as q, SUM(ps.penta_kills) as p
    FROM ${source.table} ${source.alias}
    JOIN games g ON ${source.alias}.game_id = g.game_id
    ${whereSql} AND g.queue_id NOT IN (${EXCLUDED_STATS_SQL})
    GROUP BY ps.champion_id
  `)
    .all(...queryParams) as Array<{
    champion_id: number;
    d: number;
    t: number;
    q: number;
    p: number;
  }>;
  const topFor = (col: "d" | "t" | "q" | "p") =>
    mkRows
      .filter((r) => r[col] > 0)
      .sort((a, b) => b[col] - a[col])
      .slice(0, 8)
      .map((r) => ({ champion_id: r.champion_id, count: r[col] }));

  const teamAvgScoreRow = db
    .prepare(`
  SELECT AVG(mp.score) as teamAvgScore
  FROM games g
  JOIN ${source.table} ${source.alias} ON g.game_id = ${source.alias}.game_id
  JOIN match_participants owner
    ON owner.game_id = g.game_id
    AND owner.puuid = ${filters?.account ? "ps.puuid" : "g.puuid"}
  JOIN match_participants mp
    ON mp.game_id = g.game_id
    AND mp.team_id = owner.team_id
    AND mp.participant_id != owner.participant_id
    AND mp.score IS NOT NULL
  ${whereSql} AND g.queue_id NOT IN (${EXCLUDED_STATS_SQL})
  `)
    .get(...queryParams) as { teamAvgScore: number | null } | undefined;

  // Share of the team's kills and champion damage, averaged per game. The owner row is found by puuid,
  // and a game with no team kills or damage is skipped rather than counted as 0%.
  const share = includeTeamShares
    ? (db
        .prepare(`
  SELECT
    AVG((owner.kills + owner.assists) * 1.0 / NULLIF(t.kills, 0)) AS kp,
    AVG(owner.total_damage_dealt * 1.0 / NULLIF(t.dmg, 0)) AS dmgShare
  FROM games g
  JOIN ${source.table} ${source.alias} ON g.game_id = ${source.alias}.game_id
  JOIN match_participants owner
    ON owner.game_id = g.game_id AND owner.puuid = ${filters?.account ? "ps.puuid" : "g.puuid"}
  JOIN (
    SELECT game_id, team_id, SUM(kills) AS kills, SUM(total_damage_dealt) AS dmg
    FROM match_participants
    GROUP BY game_id, team_id
  ) t ON t.game_id = owner.game_id AND t.team_id = owner.team_id
  ${whereSql} AND g.queue_id NOT IN (${EXCLUDED_STATS_SQL})
  `)
        .get(...queryParams) as { kp: number | null; dmgShare: number | null } | undefined)
    : undefined;

  const longestGame = db
    .prepare(`
  SELECT MAX(g.game_duration) AS longest
  FROM ${source.table} ${source.alias}
  JOIN games g ON ${source.alias}.game_id = g.game_id
  ${whereSql} AND g.queue_id NOT IN (${EXCLUDED_STATS_SQL})
  `)
    .get(...queryParams) as { longest: number | null } | undefined;

  // Deaths per game over the period against the period before it ("full" compares the last 30 days)
  const spanDays = timePeriod === "24h" ? 1 : timePeriod === "7d" ? 7 : 30;
  const spanMs = spanDays * 24 * 60 * 60 * 1000;
  const nowMs = Date.now();
  const deathsIn = (from: number, to: number): number | null =>
    (
      db
        .prepare(`
    SELECT AVG(ps.deaths) AS d
    FROM ${source.table} ${source.alias}
    JOIN games g ON ${source.alias}.game_id = g.game_id
    WHERE ${where.join(" AND ")} AND g.queue_id NOT IN (${EXCLUDED_STATS_SQL})
      AND g.game_creation >= ? AND g.game_creation < ?
  `)
        .get(...params, from, to) as { d: number | null }
    ).d;
  const deathsTrend = {
    current: deathsIn(nowMs - spanMs, nowMs + 1),
    previous: deathsIn(nowMs - 2 * spanMs, nowMs - spanMs),
  };
  return {
    totalGames: totals.totalGames ?? 0,
    remakes,
    totalDuration: totals.totalDuration ?? 0,
    totalTimeSeconds: totals.totalTimeSeconds ?? 0,
    recentStreak,
    statsEligibleDuration: totals.statsEligibleDuration ?? 0,
    statsEligibleGames: totals.statsEligibleGames ?? 0,
    wins: totals.wins ?? 0,
    totalKills: totals.totalKills ?? 0,
    totalDeaths: totals.totalDeaths ?? 0,
    totalAssists: totals.totalAssists ?? 0,
    avgKills:
      totals.statsEligibleGames > 0 ? (totals.totalKills ?? 0) / totals.statsEligibleGames : 0,
    avgDeaths:
      totals.statsEligibleGames > 0 ? (totals.totalDeaths ?? 0) / totals.statsEligibleGames : 0,
    avgAssists:
      totals.statsEligibleGames > 0 ? (totals.totalAssists ?? 0) / totals.statsEligibleGames : 0,
    avgDamageDealt: totals.avgDamageDealt ?? 0,
    damageDealtTotal: totals.damageDealtTotal ?? 0,
    avgDamageTaken: totals.avgDamageTaken ?? 0,
    damageTakenTotal: totals.damageTakenTotal ?? 0,
    avgDamageHealed: totals.avgDamageHealed ?? 0,
    damageHealedTotal: totals.damageHealedTotal ?? 0,
    avgCs: totals.avgCs ?? 0,
    csTotal: totals.csTotal ?? 0,
    csPerMin: totals.csPerMinAvg ?? null,
    avgGameLength:
      totals.statsEligibleGames > 0
        ? (totals.statsEligibleDuration ?? 0) / totals.statsEligibleGames
        : 0,
    avgGold: totals.avgGold ?? 0,
    goldTotal: totals.goldTotal ?? 0,
    avgScore: totals.avgScore ?? null,
    avgScoreWins: totals.avgScoreWins ?? null,
    avgScoreLosses: totals.avgScoreLosses ?? null,
    bestScore: totals.bestScore ?? null,
    worstScore: totals.worstScore ?? null,
    killParticipation: share?.kp ?? null,
    damageShare: share?.dmgShare ?? null,
    longestGameSeconds: longestGame?.longest ?? null,
    deathsTrend,
    teamAvgScore: teamAvgScoreRow?.teamAvgScore ?? null,
    mvps: totals.mvps ?? 0,
    aces: totals.aces ?? 0,
    accounts: totals.accounts ?? 0,
    recentForm,
    topChampions,
    multikills: {
      doubles: totals.doubles ?? 0,
      triples: totals.triples ?? 0,
      quadras: totals.quadras ?? 0,
      pentas: totals.pentas ?? 0,
      gamesWithDoubles: totals.gamesWithDoubles ?? 0,
      gamesWithTriples: totals.gamesWithTriples ?? 0,
      gamesWithQuadras: totals.gamesWithQuadras ?? 0,
      gamesWithPentas: totals.gamesWithPentas ?? 0,
      topChampions: {
        double: topFor("d"),
        triple: topFor("t"),
        quadra: topFor("q"),
        penta: topFor("p"),
      },
    },
  };
}

// A stored payload never changes, so each one is unpacked once while the program runs
const damageToAllByPlayer = new Map<string, number[]>();

function storedDamageToAll(gameId: number, participantId: number): number[] | null {
  const key = `${gameId}:${participantId}`;
  let damage: number[] | null = damageToAllByPlayer.get(key) ?? null;
  if (damage) return damage;
  const row = db.prepare("SELECT raw_gz FROM games WHERE game_id = ? LIMIT 1").get(gameId) as
    | { raw_gz: Buffer | null }
    | undefined;
  const raw = row?.raw_gz;
  try {
    damage = raw
      ? damageToAll(JSON.parse(zlib.gunzipSync(raw).toString("utf8")), participantId)
      : null;
  } catch {
    // An unreadable payload only means this game sets no record here
    damage = null;
  }
  // A miss is asked again: a payload can arrive later
  if (damage) damageToAllByPlayer.set(key, damage);
  return damage;
}

// The trophy case: best single-game marks and longest streaks, from one
// chronological pass over our own rows — streaks need the ordering anyway, and
// the maxima fall out of the same loop. On ties the earliest game keeps the
// record, so a mark has to be strictly beaten to change hands.
export function getRecords(
  queue?: number | number[],
  account?: string,
  timePeriod?: "24h" | "7d" | "30d" | "full",
  // Home shows none of them, and they cost unpacking every stored match
  withDamageToAll = true,
): RecordsData {
  return cachedQuery(
    "getRecords",
    [Array.isArray(queue) ? queue.join(",") : queue, account, timePeriod, Number(withDamageToAll)],
    DEFAULT_TTL_MS,
    () => {
      if (account === undefined) account = "all";
      const source = statsSource(account, "account");
      const where = [
        "g.is_remake = 0",
        source.accountFilter,
        `g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`,
      ];
      const params: any[] = account && account !== "all" ? [account] : [];
      applyQueueFilter(where, params, queue);
      const timeFilter = applyTimeFilter(timePeriod);
      // NULL only when every column is NULL, so a game without the data sets no record
      const sumColumns = (columns: string[]) =>
        `CASE WHEN COALESCE(${columns.join(", ")}) IS NULL THEN NULL
         ELSE ${columns.map((c) => `IFNULL(${c}, 0)`).join(" + ")} END`;
      const pingColumns = [
        "enemy_missing",
        "danger",
        "on_my_way",
        "assist_me",
        "get_back",
        "vision_cleared",
        "need_vision",
        "push",
        "all_in",
        "basic",
        "command",
      ].map((ping) => `mp.${ping}_pings`);
      const challenge = (key: string) =>
        `(SELECT c.value FROM match_participant_challenges c WHERE c.game_id = mp.game_id
          AND c.participant_id = mp.participant_id AND c.challenge_key = '${key}') AS ${key}`;
      const teamTotal = (column: string) =>
        // A lone row, or an Arena game saved without subteams, is not a team
        `(SELECT CASE WHEN COUNT(*) BETWEEN 2 AND 5 THEN SUM(t.${column}) END FROM match_participants t WHERE t.game_id = mp.game_id
          AND t.team_id = mp.team_id AND t.player_subteam_id IS mp.player_subteam_id)`;

      const rows = db
        .prepare(`
      SELECT g.game_id, g.game_creation, g.game_duration, g.queue_id,
             ps.puuid,
             ps.champion_id, ps.win, ps.kills, ps.deaths, ps.assists,
             ps.total_damage_dealt, ps.total_damage_taken,
             ps.gold_earned, ps.total_heal, ps.largest_killing_spree, ps.score, ps.score_raw,
             ps.total_damage_dealt_all, ps.true_damage_dealt, ps.cs, ps.largest_critical_strike,
             ps.double_kills, ps.triple_kills, ps.quadra_kills, ps.penta_kills,
             mp.vision_score, mp.wards_placed, mp.damage_to_turrets, mp.damage_to_objectives,
             mp.participant_id, mp.pentakill_time, mp.turret_kills, mp.time_cc_others,
             mp.damage_self_mitigated, mp.longest_alive, mp.wards_killed,
             mp.physical_damage_dealt, mp.magic_damage_dealt, mp.physical_damage_taken,
             mp.magic_damage_taken, mp.true_damage_taken, mp.total_heal_on_teammates,
             mp.total_damage_shielded_on_teammates, mp.total_cc_dealt, mp.gold_spent,
             ${sumColumns([1, 2, 3, 4].map((n) => `mp.spell${n}_casts`))} AS spell_casts,
             ${sumColumns(["mp.summoner1_casts", "mp.summoner2_casts"])} AS summoner_casts,
             ${sumColumns(pingColumns)} AS pings,
             ${challenge("saveAllyFromDeath")},
             ${challenge("skillshotsHit")},
             ${challenge("skillshotsDodged")},
             ${challenge("snowballsHit")},
             ${challenge("soloKills")},
             (SELECT MAX(e.shutdown_bounty) FROM match_timeline_events e
               WHERE e.game_id = mp.game_id AND e.event_type = 'CHAMPION_KILL'
                 AND e.killer_id = mp.participant_id) AS shutdown,
             ps.total_damage_dealt * 100.0 / NULLIF(${teamTotal("total_damage_dealt")}, 0)
               AS damage_share,
             (ps.kills + ps.assists) * 100.0 / NULLIF(${teamTotal("kills")}, 0)
               AS kill_participation
      FROM games g
      JOIN ${source.table} ps ON g.game_id = ps.game_id
      LEFT JOIN match_participants mp ON mp.game_id = ps.game_id AND mp.puuid = ps.puuid
      WHERE ${where.join(" AND ")} ${timeFilter.sql}
      ORDER BY ps.puuid ASC, g.game_creation ASC, g.game_id ASC
    `)
        .all(...params, ...timeFilter.params) as any[];

      const killTimes = db.prepare(
        `SELECT timestamp_ms, victim_id FROM match_timeline_events
         WHERE game_id = ? AND event_type = 'CHAMPION_KILL' AND killer_id = ?
         ORDER BY timestamp_ms LIMIT 200`,
      );
      // Nothing fills pentakill_time, so it is read from the timeline; null without one
      const pentakillSeconds = (r: {
        game_id: number;
        participant_id: number | null;
        pentakill_time: number | null;
      }): number | null => {
        if (r.pentakill_time != null) return r.pentakill_time;
        const kills = killTimes.all(r.game_id, r.participant_id) as Parameters<
          typeof pentakillMs
        >[0];
        const ms = pentakillMs(kills);
        return ms == null ? null : Math.round(ms / 1000);
      };

      // Just enough of the game to render a record's context and open its match
      const matchOf = (r: any) => ({
        game_id: r.game_id,
        puuid: r.puuid,
        game_creation: r.game_creation,
        game_duration: r.game_duration,
        queue_id: r.queue_id,
        champion_id: r.champion_id,
        win: r.win,
        kills: r.kills,
        deaths: r.deaths,
        assists: r.assists,
      });

      const bests: RecordsData["bests"] = {
        kills: null,
        deaths: null,
        assists: null,
        kda: null,
        score: null,
        killingSpree: null,
        damage: null,
        damageTaken: null,
        totalDamage: null,
        trueDamage: null,
        cs: null,
        csPerMinute: null,
        healing: null,
        gold: null,
        fastestWin: null,
        fastestLoss: null,
        longestGame: null,
        criticalStrike: null,
      };
      const higher = (a: number, b: number) => a > b;
      const lower = (a: number, b: number) => a < b;
      const track = (
        key: keyof RecordsData["bests"],
        value: number | null,
        row: any,
        better = higher,
        perfect = false,
      ) => {
        if (value == null) return;
        const current = bests[key];
        if (!current || better(value, current.value)) {
          bests[key] = { value, match: matchOf(row), ...(perfect ? { perfect: true } : {}) };
        }
      };

      interface Streak {
        length: number;
        start: number;
        end: number;
        match: any;
      }
      let winStreak: Streak | null = null;
      let lossStreak: Streak | null = null;
      let run: { win: number; length: number; start: number } | null = null;
      let lastPuuid: string | null = null;
      let visionScore: StatRecord | undefined;
      let wardsPlaced: StatRecord | undefined;
      let turretDamage: StatRecord | undefined;
      let objectiveDamage: StatRecord | undefined;
      let fastestPentakill: StatRecord | undefined;
      let goldPerMinute: StatRecord | undefined;
      let damagePerGold: StatRecord | undefined;
      let turretKills: StatRecord | undefined;
      let ccTime: StatRecord | undefined;
      let flawlessAce: StatRecord | undefined;
      const extras: Record<string, StatRecord> = {};
      const trackNamed = (
        into: Record<string, StatRecord>,
        key: string,
        value: number | null,
        row: any,
      ) => {
        const next = trackExtra(into[key], value, row);
        if (next) into[key] = next;
      };
      // Peaks recorded by the live tab, matched to the filtered rows below so the account, queue and
      // remake filters apply to them too
      const peaksByRow = new Map<string, Array<{ stat: string; peak: number }>>();
      for (const p of db
        .prepare("SELECT game_id, puuid, stat, peak FROM live_stat_peaks")
        .all() as Array<{ game_id: number; puuid: string; stat: string; peak: number }>) {
        const key = `${p.game_id}:${p.puuid}`;
        const list = peaksByRow.get(key);
        if (list) list.push(p);
        else peaksByRow.set(key, [p]);
      }
      const rawStats: Record<string, StatRecord> = {};
      const swings = withDamageToAll ? allGoldSwings() : null;
      let bestScoreRaw = -Infinity;
      let bestDeathlessRaw = -Infinity;
      const multikillTotals = {
        doubles: 0,
        triples: 0,
        quadras: 0,
        pentakills: 0,
      };
      type QueueRecord = NonNullable<RecordsData["bestByQueue"]>[number];
      interface QueueState {
        queueLabel: string;
        mostKills: StatRecord | null;
        highestKda: StatRecord | null;
        mostDamage: StatRecord | null;
        currentWinStreak: { count: number; start: number; end: number; puuid: string } | null;
        bestWinStreak: { count: number; start: number; end: number };
      }
      const queueStates = new Map<string, QueueState>();
      const milestones: NonNullable<RecordsData["milestones"]> = [];
      let cumulativeKills = 0;
      let cumulativeWins = 0;
      let trackedGames = 0;
      const queueKey = (queueId: number) =>
        ARENA_QUEUE_IDS.includes(queueId) ? "arena" : String(queueId);
      const queueStateFor = (row: any): QueueState => {
        const key = queueKey(row.queue_id);
        const current = queueStates.get(key);
        if (current) return current;
        const state: QueueState = {
          queueLabel:
            key === "arena" ? "Arena" : (QUEUE_LABELS[row.queue_id] ?? `Queue ${row.queue_id}`),
          mostKills: null,
          highestKda: null,
          mostDamage: null,
          currentWinStreak: null,
          bestWinStreak: { count: 0, start: 0, end: 0 },
        };
        queueStates.set(key, state);
        return state;
      };
      const trackExtra = (
        current: StatRecord | undefined,
        value: number | null,
        row: any,
        better = higher,
      ): StatRecord | undefined => {
        if (value == null || (current && !better(value, current.value))) return current;
        return { value, match: matchOf(row) };
      };

      for (const r of rows) {
        track("kills", r.kills, r);
        track("deaths", r.deaths, r);
        track("assists", r.assists, r);
        // Deathless games rank by kills+assists rather than dividing by zero; the
        // renderer still labels them "Perfect"
        track("kda", (r.kills + r.assists) / Math.max(r.deaths, 1), r, higher, r.deaths === 0);
        if (r.score_raw != null && r.score_raw > bestScoreRaw) {
          bestScoreRaw = r.score_raw;
          bests.score = { value: r.score, match: matchOf(r) };
        }
        track("killingSpree", r.largest_killing_spree, r);
        track("damage", r.total_damage_dealt, r);
        track("damageTaken", r.total_damage_taken, r);
        track("totalDamage", r.total_damage_dealt_all, r);
        track("trueDamage", r.true_damage_dealt, r);
        track("cs", r.cs, r);
        // CS/min needs at least a minute of game to mean anything; a 0-second
        // remake would otherwise divide by ~0 and post an absurd rate.
        if (r.game_duration >= 60) track("csPerMinute", r.cs / (r.game_duration / 60), r);
        track("criticalStrike", r.largest_critical_strike, r);
        track("healing", r.total_heal, r);
        track("gold", r.gold_earned, r);
        if (r.win) track("fastestWin", r.game_duration, r, lower);
        else track("fastestLoss", r.game_duration, r, lower);
        track("longestGame", r.game_duration, r);
        multikillTotals.doubles += r.double_kills ?? 0;
        multikillTotals.triples += r.triple_kills ?? 0;
        multikillTotals.quadras += r.quadra_kills ?? 0;
        multikillTotals.pentakills += r.penta_kills ?? 0;
        visionScore = trackExtra(visionScore, r.vision_score, r);
        const all =
          withDamageToAll && r.participant_id != null
            ? storedDamageToAll(r.game_id, r.participant_id)
            : null;
        if (swings && r.win) trackNamed(extras, "comeback", swings.get(r.game_id) ?? null, r);
        trackNamed(extras, "takedowns", r.kills + r.assists, r);
        trackNamed(extras, "doubleKills", r.double_kills, r);
        trackNamed(extras, "tripleKills", r.triple_kills, r);
        trackNamed(extras, "quadraKills", r.quadra_kills, r);
        trackNamed(extras, "pentaKills", r.penta_kills, r);
        trackNamed(extras, "selfMitigated", r.damage_self_mitigated, r);
        trackNamed(extras, "longestAlive", r.longest_alive, r);
        trackNamed(extras, "wardsKilled", r.wards_killed, r);
        // 0 is also the column default for games saved without the field, so it sets no record
        for (const [key, value] of [
          ["physicalDamage", r.physical_damage_dealt],
          ["magicDamage", r.magic_damage_dealt],
          ["physicalTaken", r.physical_damage_taken],
          ["magicTaken", r.magic_damage_taken],
          ["trueTaken", r.true_damage_taken],
          ["allyHealing", r.total_heal_on_teammates],
          ["allyShielding", r.total_damage_shielded_on_teammates],
          ["saves", r.saveAllyFromDeath],
          ["ccDealt", r.total_cc_dealt],
          ["skillshotsHit", r.skillshotsHit],
          ["skillshotsDodged", r.skillshotsDodged],
          ["snowballsHit", r.snowballsHit],
          ["soloKills", r.soloKills],
          ["spellCasts", r.spell_casts],
          ["summonerCasts", r.summoner_casts],
          ["damageShare", r.damage_share],
          // Arena counts more takedowns than team kills in some games; over 100% says nothing
          ["killParticipation", r.kill_participation > 100 ? null : r.kill_participation],
          [
            "takedownsPerMinute",
            r.game_duration >= 300 ? (r.kills + r.assists) / (r.game_duration / 60) : null,
          ],
          ["goldSpent", r.gold_spent],
          ["pings", r.pings],
          ["shutdown", r.shutdown],
          ["physicalDamageAll", all?.[0]],
          ["magicDamageAll", all?.[1]],
          ["trueDamageAll", all?.[2]],
        ] as const) {
          if (value) trackNamed(extras, key, value, r);
        }
        if (r.game_duration >= 300) {
          const minutes = r.game_duration / 60;
          trackNamed(extras, "damagePerMinute", r.total_damage_dealt / minutes, r);
          trackNamed(extras, "takenPerMinute", r.total_damage_taken / minutes, r);
        }
        for (const p of peaksByRow.get(`${r.game_id}:${r.puuid}`) ?? []) {
          trackNamed(rawStats, p.stat, p.peak, r);
        }
        // Rates need a real game: a few seconds would post absurd numbers
        if (r.game_duration >= 300) {
          goldPerMinute = trackExtra(goldPerMinute, r.gold_earned / (r.game_duration / 60), r);
          if (r.gold_earned > 0) {
            damagePerGold = trackExtra(damagePerGold, r.total_damage_dealt / r.gold_earned, r);
          }
        }
        turretKills = trackExtra(turretKills, r.turret_kills, r);
        ccTime = trackExtra(ccTime, r.time_cc_others, r);
        wardsPlaced = trackExtra(wardsPlaced, r.wards_placed, r);
        turretDamage = trackExtra(turretDamage, r.damage_to_turrets, r);
        objectiveDamage = trackExtra(objectiveDamage, r.damage_to_objectives, r);
        if (r.penta_kills >= 1) {
          const seconds = pentakillSeconds(r);
          if (seconds != null) {
            fastestPentakill = trackExtra(fastestPentakill, seconds, r, lower);
          }
        }
        if (!r.win && r.deaths === 0 && r.score_raw != null && r.score_raw > bestDeathlessRaw) {
          bestDeathlessRaw = r.score_raw;
          flawlessAce = { value: r.score, match: matchOf(r) };
        }
        const queueState = queueStateFor(r);
        queueState.mostKills = trackExtra(queueState.mostKills ?? undefined, r.kills, r) ?? null;
        queueState.highestKda =
          trackExtra(
            queueState.highestKda ?? undefined,
            (r.kills + r.assists) / Math.max(r.deaths, 1),
            r,
          ) ?? null;
        queueState.mostDamage =
          trackExtra(queueState.mostDamage ?? undefined, r.total_damage_dealt, r) ?? null;
        if (
          !queueState.currentWinStreak ||
          queueState.currentWinStreak.puuid !== r.puuid ||
          !r.win
        ) {
          queueState.currentWinStreak = r.win
            ? { count: 1, start: r.game_creation, end: r.game_creation, puuid: r.puuid }
            : null;
        } else {
          queueState.currentWinStreak.count++;
          queueState.currentWinStreak.end = r.game_creation;
        }
        if (
          queueState.currentWinStreak &&
          queueState.currentWinStreak.count > queueState.bestWinStreak.count
        ) {
          queueState.bestWinStreak = {
            count: queueState.currentWinStreak.count,
            start: queueState.currentWinStreak.start,
            end: queueState.currentWinStreak.end,
          };
        }

        // Remakes never make it into rows, so they can't break a streak
        if (!run || run.win !== r.win || lastPuuid !== r.puuid) {
          run = { win: r.win, length: 0, start: r.game_creation };
        }
        lastPuuid = r.puuid;
        run.length++;
        const record: Streak = {
          length: run.length,
          start: run.start,
          end: r.game_creation,
          match: matchOf(r),
        };
        if (r.win) {
          if (!winStreak || run.length > winStreak.length) winStreak = record;
        } else {
          if (!lossStreak || run.length > lossStreak.length) lossStreak = record;
        }
      }

      // The rows come account by account for the streaks; a milestone is the first game by date
      const byDate = [...rows].sort(
        (a, b) => a.game_creation - b.game_creation || a.game_id - b.game_id,
      );
      const counted = new Set<number>();
      for (const r of byDate) {
        const milestoneContext = {
          championId: r.champion_id,
          gameCreation: r.game_creation,
          gameId: String(r.game_id),
        };
        if (r.win && !milestones.some((milestone) => milestone.key === "firstWin")) {
          milestones.push({
            key: "firstWin",
            label: "Game #1 — first ever tracked win",
            ...milestoneContext,
          });
        }
        if (
          r.penta_kills >= 1 &&
          !milestones.some((milestone) => milestone.key === "firstPentakill")
        ) {
          milestones.push({
            key: "firstPentakill",
            label: "First pentakill",
            ...milestoneContext,
          });
        }
        // The two firsts above look at every account's row; the totals below count a game once
        if (counted.has(r.game_id)) continue;
        counted.add(r.game_id);
        trackedGames++;
        cumulativeKills += r.kills;
        cumulativeWins += Number(r.win);
        if (
          cumulativeKills >= 1000 &&
          !milestones.some((milestone) => milestone.key === "kill1000")
        ) {
          milestones.push({
            key: "kill1000",
            label: "1 000th career kill",
            value: cumulativeKills,
            ...milestoneContext,
          });
        }
        if (
          cumulativeWins >= 1000 &&
          !milestones.some((milestone) => milestone.key === "win1000")
        ) {
          milestones.push({
            key: "win1000",
            label: "Win #1 000",
            value: cumulativeWins,
            ...milestoneContext,
          });
        }
        if (trackedGames === 2000) {
          milestones.push({
            key: "game2000",
            label: "Game #2 000",
            ...milestoneContext,
          });
        }
      }

      if (winStreak) {
        milestones.push({
          key: "longestWinStreak",
          label: `Longest win streak — ${winStreak.length} games`,
          championId: winStreak.match.champion_id,
          gameCreation: winStreak.end,
          gameId: String(winStreak.match.game_id),
          value: winStreak.length,
        });
      }
      const bestByQueue: NonNullable<RecordsData["bestByQueue"]> = [...queueStates.values()]
        .filter(
          (
            state,
          ): state is QueueState & {
            mostKills: StatRecord;
            highestKda: StatRecord;
            mostDamage: StatRecord;
          } => state.mostKills !== null && state.highestKda !== null && state.mostDamage !== null,
        )
        .map(
          (state): QueueRecord => ({
            queueLabel: state.queueLabel,
            mostKills: state.mostKills,
            highestKda: state.highestKda,
            mostDamage: state.mostDamage,
            bestWinStreak: state.bestWinStreak,
          }),
        );
      const recentlyBrokenCandidates: NonNullable<RecordsData["recentlyBroken"]> = [];
      const addRecent = (key: string, label: string, record: StatRecord | null | undefined) => {
        if (record) {
          recentlyBrokenCandidates.push({
            key,
            label,
            value: record.value,
            gameCreation: record.match.game_creation,
            gameId: String(record.match.game_id),
          });
        }
      };
      addRecent("kills", "Most kills", bests.kills);
      addRecent("deaths", "Most deaths", bests.deaths);
      addRecent("assists", "Most assists", bests.assists);
      addRecent("kda", "Best KDA", bests.kda);
      addRecent("score", "Highest score", bests.score);
      addRecent("killingSpree", "Longest killing spree", bests.killingSpree);
      addRecent("damage", "Most damage dealt", bests.damage);
      addRecent("damageTaken", "Most damage taken", bests.damageTaken);
      addRecent("totalDamage", "Most total damage", bests.totalDamage);
      addRecent("trueDamage", "Most true damage", bests.trueDamage);
      addRecent("cs", "Most CS", bests.cs);
      addRecent("csPerMinute", "Best CS/min", bests.csPerMinute);
      addRecent("healing", "Most healing", bests.healing);
      addRecent("gold", "Most gold earned", bests.gold);
      addRecent("fastestWin", "Fastest win", bests.fastestWin);
      addRecent("fastestLoss", "Fastest loss", bests.fastestLoss);
      addRecent("longestGame", "Longest game", bests.longestGame);
      addRecent("criticalStrike", "Biggest crit", bests.criticalStrike);
      addRecent("visionScore", "Highest vision score", visionScore);
      addRecent("goldPerMinute", "Best gold/min", goldPerMinute);
      addRecent("damagePerGold", "Best damage per gold", damagePerGold);
      addRecent("turretKills", "Most turrets destroyed", turretKills);
      addRecent("ccTime", "Most crowd control", ccTime);
      addRecent("wardsPlaced", "Most wards placed", wardsPlaced);
      addRecent("turretDamage", "Most turret damage", turretDamage);
      addRecent("objectiveDamage", "Most objective damage", objectiveDamage);
      addRecent("fastestPentakill", "Fastest pentakill", fastestPentakill);
      addRecent("flawlessAce", "Flawless ace", flawlessAce);
      addRecent("takedowns", "Most takedowns", extras.takedowns);
      addRecent("damagePerMinute", "Best damage/min", extras.damagePerMinute);
      addRecent("selfMitigated", "Most damage mitigated", extras.selfMitigated);
      addRecent("physicalDamage", "Most physical damage", extras.physicalDamage);
      addRecent("magicDamage", "Most magic damage", extras.magicDamage);
      addRecent("physicalTaken", "Most physical damage taken", extras.physicalTaken);
      addRecent("magicTaken", "Most magic damage taken", extras.magicTaken);
      addRecent("trueTaken", "Most true damage taken", extras.trueTaken);
      addRecent("allyHealing", "Most ally healing", extras.allyHealing);
      addRecent("allyShielding", "Most ally shielding", extras.allyShielding);
      addRecent("saves", "Most allies saved", extras.saves);
      addRecent("ccDealt", "Most total crowd control", extras.ccDealt);
      addRecent("skillshotsHit", "Most skillshots hit", extras.skillshotsHit);
      addRecent("skillshotsDodged", "Most skillshots dodged", extras.skillshotsDodged);
      addRecent("snowballsHit", "Most snowballs hit", extras.snowballsHit);
      addRecent("soloKills", "Most solo kills", extras.soloKills);
      addRecent("spellCasts", "Most abilities cast", extras.spellCasts);
      addRecent("summonerCasts", "Most summoner spells cast", extras.summonerCasts);
      addRecent("damageShare", "Highest damage share", extras.damageShare);
      addRecent("killParticipation", "Best kill participation", extras.killParticipation);
      addRecent("takedownsPerMinute", "Best takedowns/min", extras.takedownsPerMinute);
      addRecent("goldSpent", "Most gold spent", extras.goldSpent);
      addRecent("pings", "Most pings", extras.pings);
      addRecent("shutdown", "Biggest shutdown", extras.shutdown);
      addRecent("physicalDamageAll", "Most total physical damage", extras.physicalDamageAll);
      addRecent("magicDamageAll", "Most total magic damage", extras.magicDamageAll);
      addRecent("trueDamageAll", "Most total true damage", extras.trueDamageAll);
      if (winStreak) {
        recentlyBrokenCandidates.push({
          key: "winStreak",
          label: "Longest win streak",
          value: winStreak.length,
          gameCreation: winStreak.end,
          gameId: String(winStreak.match.game_id),
        });
      }
      if (lossStreak && lossStreak.length > 1) {
        recentlyBrokenCandidates.push({
          key: "lossStreak",
          label: "Longest loss streak",
          value: lossStreak.length,
          gameCreation: lossStreak.end,
          gameId: String(lossStreak.match.game_id),
        });
      }
      recentlyBrokenCandidates.sort((a, b) => b.gameCreation - a.gameCreation);
      return {
        totalGames: rows.length,
        bests,
        multikillTotals,
        recentlyBroken: recentlyBrokenCandidates.slice(0, 5),
        winStreak,
        lossStreak,
        visionScore,
        goldPerMinute,
        damagePerGold,
        turretKills,
        ccTime,
        wardsPlaced,
        turretDamage,
        objectiveDamage,
        fastestPentakill,
        flawlessAce,
        extras,
        rawStats,
        bestByQueue,
        milestones,
      };
    },
  );
}
