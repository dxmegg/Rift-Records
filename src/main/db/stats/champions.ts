import { db } from "../../db";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
import zlib from "zlib";
import { NO_STATS_QUEUE_IDS } from "../../../shared/queues";
import type {
  ChampionAllyRow,
  ChampionSkillOrder,
  ChampionSkillOrdersResult,
  ChampionQueueStat,
  GlobalChampionDetail,
} from "../../../shared/api";
import {
  applyQueueFilter,
  applyTimeFilter,
  participantFilter,
  pushPositionFilter,
  pushTimeFilter,
  statsSource,
  EXCLUDED_ITEM_IDS,
  EXCLUDED_STATS_SQL,
  ownerFilter,
  oneParticipantPerGame,
} from "../filters";
import { participantRowsFromRaw } from "../payloads";
import { TRINKET_ITEM_IDS } from "./items";

export interface ChampionRoleStat {
  role: string;
  games: number;
  wins: number;
}

export interface ChampionRecord {
  key: string;
  label: string;
  value: number;
  gameId: number | null;
  gameDuration?: number;
}

export interface ChampionRecordsResult {
  records: ChampionRecord[];
}

export function getChampionStatsAll(
  patch?: string,
  queue?: number | number[],
  account?: string,
  timePeriod?: "24h" | "7d" | "30d" | "full",
  position?: string,
): any[] {
  return cachedQuery(
    "getChampionStatsAll",
    [patch, Array.isArray(queue) ? queue.join(",") : queue, account, timePeriod, position],
    DEFAULT_TTL_MS,
    () => {
      const source = statsSource(account, "champion");
      const where = ["g.is_remake = 0"];
      where.push(source.accountFilter);
      pushPositionFilter(where, position, "g", account ? "ps.puuid" : "g.puuid");
      const params: any[] = account && account !== "all" ? [account] : [];
      if (patch) {
        where.push("g.game_version = ?");
        params.push(patch);
      }
      applyQueueFilter(where, params, queue);
      const timeFilter = applyTimeFilter(timePeriod);
      const statsPlaceholders = NO_STATS_QUEUE_IDS.map(() => "?").join(",");
      return db
        .prepare(`
    SELECT
      ps.champion_id,
      COUNT(*) as games,
      SUM(ps.win) as wins,
      SUM(ps.kills) as kills,
      SUM(ps.deaths) as deaths,
      SUM(ps.assists) as assists,
      ROUND(AVG(ps.kills), 1) as avg_kills,
      ROUND(AVG(ps.deaths), 1) as avg_deaths,
      ROUND(AVG(ps.assists), 1) as avg_assists,
      ROUND(AVG(ps.total_damage_dealt)) as avg_damage,
      ROUND(AVG(ps.gold_earned)) as avg_gold,
      ROUND(AVG(CASE WHEN g.game_duration >= 60 THEN ps.cs * 60.0 / g.game_duration END), 1) as avg_cs_per_min,
      ROUND(AVG(ps.score), 1) as avg_score,
      SUM(CASE WHEN ps.score_badge = 'MVP' THEN 1 ELSE 0 END) as mvps,
      SUM(CASE WHEN ps.score_badge = 'ACE' THEN 1 ELSE 0 END) as aces,
      SUM(ps.double_kills) as double_kills,
      SUM(ps.triple_kills) as triple_kills,
      SUM(ps.quadra_kills) as quadra_kills,
      SUM(ps.penta_kills) as penta_kills
    FROM ${source.table} ${source.alias}
    JOIN games g ON ${source.alias}.game_id = g.game_id
    WHERE ${where.join(" AND ")} ${timeFilter.sql}
      AND g.queue_id NOT IN (${statsPlaceholders})
    GROUP BY ps.champion_id
    ORDER BY games DESC
  `)
        .all(...params, ...timeFilter.params, ...NO_STATS_QUEUE_IDS);
    },
  );
}

export function getChampionQueueStats(
  championId: number | null,
  account?: string,
  queue?: number,
  patch?: string,
  timePeriod?: "24h" | "7d" | "30d" | "full",
  position?: string,
): ChampionQueueStat[] {
  const source = statsSource(account, championId !== null ? "champion" : "game");
  const where = ["g.is_remake = 0"];
  where.push(source.accountFilter);
  pushPositionFilter(where, position, "g", account ? "ps.puuid" : "g.puuid");
  if (championId !== null) where.push(`${source.alias}.champion_id = ?`);
  where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);
  const params: any[] = account && account !== "all" ? [account] : [];
  if (championId !== null) params.push(championId);
  if (patch) {
    where.push("g.game_version = ?");
    params.push(patch);
  }
  pushTimeFilter(where, params, timePeriod);
  applyQueueFilter(where, params, queue);
  return db
    .prepare(`
        SELECT g.queue_id as queueId,
               COUNT(*) as games,
               SUM(${source.alias}.win) as wins,
               AVG(${source.alias}.kills) as kills,
               AVG(${source.alias}.deaths) as deaths,
               AVG(${source.alias}.assists) as assists,
               AVG(${source.alias}.gold_earned) as avgGold,
               AVG(CASE WHEN g.game_duration >= 60
                        THEN ${source.alias}.gold_earned * 60.0 / g.game_duration END) as goldPerMin,
               AVG(${source.alias}.cs) as avgCs,
               SUM(${source.alias}.cs) / NULLIF(SUM(g.game_duration / 60.0), 0) as csPerMin,
               AVG(${source.alias}.score) as avgScore,
               AVG(g.game_duration) as avgGameLength
        FROM ${source.table} ${source.alias}
        JOIN games g ON ${source.alias}.game_id = g.game_id
        WHERE ${where.join(" AND ")}
        GROUP BY g.queue_id
        ORDER BY games DESC
      `)
    .all(...params) as Array<{
    queueId: number;
    games: number;
    wins: number;
    kills: number;
    deaths: number;
    assists: number;
    avgGold: number | null;
    goldPerMin: number | null;
    avgCs: number | null;
    csPerMin: number | null;
    avgScore: number | null;
    avgGameLength: number | null;
  }>;
}

export function getChampionRoleStats(
  championId: number | null,
  patch?: string,
  queue?: number,
  account?: string,
  timePeriod?: "24h" | "7d" | "30d" | "full",
): ChampionRoleStat[] {
  const filter = participantFilter(patch, queue, "mp", timePeriod, undefined, account);
  const roleOwner =
    account && account !== "all"
      ? "mp.puuid = ?"
      : oneParticipantPerGame("mp", championId !== null);
  const ownerParams: string[] = account && account !== "all" ? [account] : [];
  return db
    .prepare(`
      SELECT
        COALESCE(NULLIF(mp.team_position, ''), 'UNKNOWN') as role,
        COUNT(*) as games,
        SUM(mp.win) as wins,
        AVG(mp.kills) as kills,
        AVG(mp.deaths) as deaths,
        AVG(mp.assists) as assists,
        AVG(mp.score) as avgScore,
        AVG(CASE WHEN g.game_duration >= 60 THEN mp.cs * 60.0 / g.game_duration END) as avgCsPerMin
      FROM match_participants mp
      JOIN games g ON g.game_id = mp.game_id
      WHERE ${filter.sql}${championId !== null ? " AND mp.champion_id = ?" : ""}
        AND ${roleOwner}
      GROUP BY COALESCE(NULLIF(mp.team_position, ''), 'UNKNOWN')
      ORDER BY games DESC
    `)
    .all(
      ...filter.params,
      ...(championId !== null ? [championId] : []),
      ...ownerParams,
    ) as ChampionRoleStat[];
}

export function getChampionKeystones(
  championId: number | null,
  account?: string,
  timePeriod?: "24h" | "7d" | "30d" | "full",
  queue?: number,
  patch?: string,
  position?: string,
): Array<{
  runeId: number;
  picks: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  avgScore: number | null;
}> {
  return cachedQuery(
    "getChampionKeystones",
    [championId, account, timePeriod, queue, patch, position],
    DEFAULT_TTL_MS,
    () => {
      const source = statsSource(account, championId !== null ? "champion" : "game");
      const ownerPuuidSql = account ? "ps.puuid" : "g.puuid";
      const where = ["g.is_remake = 0", "g.raw_gz IS NOT NULL"];
      where.push(source.accountFilter);
      pushPositionFilter(where, position, "g", account ? "ps.puuid" : "g.puuid");
      if (championId !== null) where.push(`${source.alias}.champion_id = ?`);
      where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);
      const params: any[] = account && account !== "all" ? [account] : [];
      if (championId !== null) params.push(championId);
      if (patch) {
        where.push("g.game_version = ?");
        params.push(patch);
      }
      pushTimeFilter(where, params, timePeriod);
      applyQueueFilter(where, params, queue);

      const rows = db
        .prepare(`
          SELECT g.raw_gz,
                 ${ownerPuuidSql} as puuid,
                 ${source.alias}.win as win,
                 ${source.alias}.champion_id as champion_id,
                 ${source.alias}.kills as kills,
                 ${source.alias}.deaths as deaths,
                 ${source.alias}.assists as assists,
                 ${source.alias}.score as score
          FROM games g
          JOIN ${source.table} ${source.alias} ON ${source.alias}.game_id = g.game_id
          WHERE ${where.join(" AND ")}
        `)
        .iterate(...params) as IterableIterator<{
        raw_gz: Buffer;
        puuid: string;
        win: number;
        champion_id: number;
        kills: number;
        deaths: number;
        assists: number;
        score: number | null;
      }>;

      const totals = new Map<
        number,
        {
          picks: number;
          wins: number;
          kills: number;
          deaths: number;
          assists: number;
          scoreTotal: number;
          scoreCount: number;
        }
      >();

      for (const row of rows) {
        let raw: any;
        try {
          raw = JSON.parse(zlib.gunzipSync(row.raw_gz).toString("utf8"));
        } catch {
          continue;
        }

        // participantRowsFromRaw handles every rune layout we have ever seen
        // (perks.styles[0].selections[0].perk, participant.perk0, and the
        // participant.stats.perk0 fallback). The keystone lands in `rune0`.
        let participantRows: any[];
        try {
          participantRows = participantRowsFromRaw(raw);
        } catch {
          continue;
        }

        // Match the owner the same way the write path does: exact PUUID first,
        // then champion + KDA fallback for payloads that lack a matching UUID.
        const owner =
          participantRows.find((p) => p.puuid === row.puuid) ??
          participantRows.find(
            (p) =>
              p.champion_id === row.champion_id &&
              p.kills === row.kills &&
              p.deaths === row.deaths &&
              p.assists === row.assists,
          );

        if (!owner || !owner.rune0) continue;

        const current = totals.get(owner.rune0) ?? {
          picks: 0,
          wins: 0,
          kills: 0,
          deaths: 0,
          assists: 0,
          scoreTotal: 0,
          scoreCount: 0,
        };
        current.picks++;
        current.wins += row.win;
        current.kills += row.kills;
        current.deaths += row.deaths;
        current.assists += row.assists;
        if (row.score != null) {
          current.scoreTotal += row.score;
          current.scoreCount++;
        }
        totals.set(owner.rune0, current);
      }

      return [...totals.entries()]
        .map(([runeId, v]) => ({
          runeId,
          picks: v.picks,
          wins: v.wins,
          kills: v.kills / v.picks,
          deaths: v.deaths / v.picks,
          assists: v.assists / v.picks,
          avgScore: v.scoreCount > 0 ? v.scoreTotal / v.scoreCount : null,
        }))
        .sort((a, b) => b.picks - a.picks)
        .slice(0, 15);
    },
  );
}

export function getChampionWeeklyWinRate(
  championId: number | null,
  account?: string,
  queue?: number,
  patch?: string,
  timePeriod?: "24h" | "7d" | "30d" | "full",
  position?: string,
): Array<{ weekStart: number; games: number; wins: number }> {
  // Groups by Monday 00:00 of each ISO week. Timestamps are epoch ms.
  const source = statsSource(account, championId !== null ? "champion" : "game");
  const where = ["g.is_remake = 0"];
  where.push(source.accountFilter);
  pushPositionFilter(where, position, "g", account ? "ps.puuid" : "g.puuid");
  if (championId !== null) where.push(`${source.alias}.champion_id = ?`);
  where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);
  const params: any[] = account && account !== "all" ? [account] : [];
  if (championId !== null) params.push(championId);
  if (patch) {
    where.push("g.game_version = ?");
    params.push(patch);
  }
  pushTimeFilter(where, params, timePeriod);
  applyQueueFilter(where, params, queue);
  return db
    .prepare(`
        SELECT
          CAST(strftime('%s', date(g.game_creation / 1000, 'unixepoch', 'localtime', 'weekday 0', '-6 days')) AS INTEGER) * 1000 as weekStart,
          COUNT(*) as games,
          SUM(${source.alias}.win) as wins
        FROM ${source.table} ${source.alias}
        JOIN games g ON ${source.alias}.game_id = g.game_id
        WHERE ${where.join(" AND ")}
        GROUP BY weekStart
        ORDER BY weekStart DESC
        LIMIT 24
      `)
    .all(...params) as Array<{ weekStart: number; games: number; wins: number }>;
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

export function getChampionMatchupList(
  championId: number | null,
  patch?: string,
  queue?: number,
  account?: string,
  timePeriod?: "24h" | "7d" | "30d" | "full",
  // Only games from this many days back; replaces the period
  days?: number,
  position?: string,
): ChampionMatchupRow[] {
  return cachedQuery(
    "getChampionMatchupList",
    [championId, patch, queue, account, timePeriod, days, position],
    DEFAULT_TTL_MS,
    () => {
      const since = days ? Date.now() - days * 86400000 : undefined;
      const participant = participantFilter(patch, queue, "owner", timePeriod, since, account);
      const owner = ownerFilter("owner", account, championId !== null);
      const where = [owner, participant.sql];
      if (championId !== null) where.push("owner.champion_id = ?");
      pushPositionFilter(where, position, "owner");
      const params: any[] = [];
      if (account && account !== "all") params.push(account);
      params.push(...participant.params);
      if (championId !== null) params.push(championId);

      return db
        .prepare(`
      WITH owner_rows AS (
        SELECT owner.game_id,
               owner.team_id AS ownerTeamId,
               owner.win,
               owner.kills,
               owner.deaths,
               owner.assists,
               owner.cs,
               owner.gold_earned
        FROM match_participants owner
        JOIN games g ON g.game_id = owner.game_id
        WHERE ${where.join(" AND ")}
      ),
      matchup_rows AS (
        SELECT owner.game_id,
               enemy.champion_id AS championId,
               MAX(owner.win) AS wins,
               MAX(owner.kills) AS kills,
               MAX(owner.deaths) AS deaths,
               MAX(owner.assists) AS assists,
               MAX(owner.cs) AS cs,
               MAX(owner.gold_earned) AS goldEarned
        FROM owner_rows owner
        JOIN match_participants enemy
          ON enemy.game_id = owner.game_id
         AND enemy.team_id != owner.ownerTeamId
        WHERE enemy.champion_id > 0
        GROUP BY owner.game_id, enemy.champion_id
      )
      SELECT championId,
             COUNT(*) AS games,
             COALESCE(SUM(wins), 0) AS wins,
             COALESCE(SUM(kills), 0) AS kills,
             COALESCE(SUM(deaths), 0) AS deaths,
             COALESCE(SUM(assists), 0) AS assists,
             COALESCE(SUM(cs), 0) AS cs,
             COALESCE(SUM(goldEarned), 0) AS goldEarned
      FROM matchup_rows
      GROUP BY championId
      HAVING games >= 1
      ORDER BY games DESC, championId ASC
    `)
        .all(...params) as ChampionMatchupRow[];
    },
  );
}

export function getChampionAllyStats(
  championId: number | null,
  patch?: string,
  queue?: number,
  account?: string,
  timePeriod?: "24h" | "7d" | "30d" | "full",
  position?: string,
): ChampionAllyRow[] {
  const participant = participantFilter(patch, queue, "me", timePeriod, undefined, account);
  const owner = ownerFilter("me", account, championId !== null);
  const where = [owner, participant.sql];
  if (championId !== null) where.push("me.champion_id = ?");
  pushPositionFilter(where, position, "me");
  const params: any[] = [];
  if (account && account !== "all") params.push(account);
  params.push(...participant.params);
  if (championId !== null) params.push(championId);

  return db
    .prepare(`
      WITH ally_rows AS (
        SELECT me.game_id,
               ally.champion_id AS championId,
               MAX(me.win) AS wins,
               MAX(ally.kills) AS kills,
               MAX(ally.deaths) AS deaths,
               MAX(ally.assists) AS assists
        FROM match_participants me
        JOIN games g ON g.game_id = me.game_id
        JOIN match_participants ally
          ON ally.game_id = me.game_id
         AND ally.team_id = me.team_id
         AND ally.participant_id != me.participant_id
        WHERE ${where.join(" AND ")}
          AND ally.champion_id > 0
        GROUP BY me.game_id, ally.champion_id
      )
      SELECT championId,
             COUNT(*) AS games,
             COALESCE(SUM(wins), 0) AS wins,
             COALESCE(SUM(kills), 0) AS kills,
             COALESCE(SUM(deaths), 0) AS deaths,
             COALESCE(SUM(assists), 0) AS assists
      FROM ally_rows
      GROUP BY championId
      HAVING games >= 1
      ORDER BY games DESC, championId ASC
    `)
    .all(...params) as ChampionAllyRow[];
}

export function getChampionItemStats(
  championId: number,
  patch?: string,
  queue?: number,
  account?: string,
): Array<{
  item_id: number;
  picks: number;
  wins: number;
  isTrinket: boolean;
}> {
  const source = statsSource(account, "champion");
  const extraWhere: string[] = [];
  extraWhere.push("g.is_remake = 0");
  extraWhere.push(source.accountFilter);
  extraWhere.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);
  const extraParams: any[] = account && account !== "all" ? [account] : [];
  if (patch) {
    extraWhere.push("g.game_version = ?");
    extraParams.push(patch);
  }
  applyQueueFilter(extraWhere, extraParams, queue);
  const extraSql = extraWhere.join(" AND ");
  const itemCols = ["item0", "item1", "item2", "item3", "item4", "item5", "item6"];
  const excludedList = EXCLUDED_ITEM_IDS.join(", ");
  const ownerPuuid = account ? "ps.puuid" : "g.puuid";
  const subquery = (col: string) =>
    `SELECT ${source.alias}.${col} as item_id, ${source.alias}.win, ${source.alias}.game_id, mp.puuid
     FROM ${source.table} ${source.alias}
     JOIN games g ON ${source.alias}.game_id = g.game_id
     JOIN match_participants mp ON mp.game_id = g.game_id AND mp.puuid = ${ownerPuuid}
     WHERE ${source.alias}.champion_id = ? AND ${source.alias}.${col} IS NOT NULL AND ${source.alias}.${col} > 0 AND ${source.alias}.${col} NOT IN (${excludedList}) AND ${extraSql}`;
  const params = itemCols.flatMap(() => [championId, ...extraParams]);
  return (
    db
      .prepare(`
    WITH item_occurrences AS (
      ${itemCols.map(subquery).join("\n      UNION\n      ")}
    )
    SELECT io.item_id,
           COUNT(*) as picks,
           SUM(io.win) as wins
    FROM item_occurrences io
    GROUP BY io.item_id
    ORDER BY picks DESC
  `)
      .all(...params) as Array<{
      item_id: number;
      picks: number;
      wins: number;
    }>
  ).map((row) => ({
    ...row,
    isTrinket: TRINKET_ITEM_IDS.includes(row.item_id as (typeof TRINKET_ITEM_IDS)[number]),
  }));
}

// Everything we know about one champion across the stored games owned by the
// tracked accounts. Each matching game still includes every participant.
export function getGlobalChampionDetail(
  championId: number | null,
  patch?: string,
  queue?: number,
  account?: string,
  timePeriod?: "24h" | "7d" | "30d" | "full",
  position?: string,
): GlobalChampionDetail {
  return cachedQuery(
    "getGlobalChampionDetail",
    [championId, patch, queue, account, timePeriod, position],
    DEFAULT_TTL_MS,
    () => {
      const mp = participantFilter(patch, queue, "mp", timePeriod, undefined, account);
      const accountSql =
        account && account !== "all"
          ? " AND mp.puuid = ?"
          : ` AND ${oneParticipantPerGame("mp", championId !== null)}`;
      pushPositionFilter(mp.where, position, "mp");
      const mpSql = `${mp.where.join(" AND ")}${accountSql}`;
      const mpParams = account && account !== "all" ? [...mp.params, account] : mp.params;
      const championFilter = championId !== null ? " AND mp.champion_id = ?" : "";
      const totals = db
        .prepare(`
      SELECT COUNT(*) as games,
             SUM(mp.win) as wins
      FROM match_participants mp
      WHERE ${mpSql}${championFilter}
    `)
        .get(...mpParams, ...(championId !== null ? [championId] : [])) as any;

      const itemCols = [0, 1, 2, 3, 4, 5, 6];
      const excludedList = EXCLUDED_ITEM_IDS.join(", ");
      // UNION, not UNION ALL: two copies of an item in one inventory are one game
      const items = (
        db
          .prepare(`
      SELECT item_id, COUNT(*) as picks, SUM(win) as wins
      FROM (
        ${itemCols
          .map(
            (i) => `SELECT mp.game_id, mp.participant_id, mp.item${i} as item_id, mp.win as win
                FROM match_participants mp
                WHERE ${mpSql}${championFilter}
                  AND mp.item${i} > 0 AND mp.item${i} NOT IN (${excludedList})`,
          )
          .join("\n        UNION\n        ")}
      )
      GROUP BY item_id
      ORDER BY picks DESC
    `)
          .all(
            ...itemCols.flatMap(() => [...mpParams, ...(championId !== null ? [championId] : [])]),
          ) as {
          item_id: number;
          picks: number;
          wins: number;
        }[]
      ).map((row) => ({
        ...row,
        isTrinket: TRINKET_ITEM_IDS.includes(row.item_id as (typeof TRINKET_ITEM_IDS)[number]),
      }));

      return { games: totals?.games ?? 0, wins: totals?.wins ?? 0, items };
    },
  );
}

export function getChampionSkillOrders(
  championId: number,
  patch?: string,
  queue?: number,
  account?: string,
): ChampionSkillOrdersResult {
  const source = statsSource(account, "champion");
  const playerPuuidSql = account ? "ps.puuid" : "g.puuid";
  const participant = participantFilter(patch, queue, "mp", undefined, undefined, account);
  const where = ["ps.champion_id = ?", source.accountFilter, participant.sql];
  const params: any[] = [championId];
  if (account && account !== "all") params.push(account);
  params.push(...participant.params);

  const championGamesCte = `
    champion_games AS (
      SELECT g.game_id, mp.participant_id, ps.spell1, ps.spell2, ps.win
      FROM games g
      JOIN ${source.table} ps ON g.game_id = ps.game_id
      JOIN match_participants mp
        ON mp.game_id = g.game_id AND mp.puuid = ${playerPuuidSql}
      WHERE ${where.join(" AND ")}
    )`;

  const skillEventsCte = `
    skill_events AS (
      SELECT cg.game_id, e.event_index, e.timestamp_ms, e.skill_slot
      FROM champion_games cg
      JOIN match_timeline_events e
        ON e.game_id = cg.game_id
       AND e.participant_id = cg.participant_id
       AND e.event_type = 'SKILL_LEVEL_UP'
       AND e.skill_slot IS NOT NULL
       -- Evolutions are not a skill point
       AND e.level_up_type IS NOT 'EVOLVE'
    )`;

  const topOrders = db
    .prepare(`
      WITH ${championGamesCte},
      ${skillEventsCte},
      game_orders AS (
        SELECT game_id, GROUP_CONCAT(skill_slot, ',') AS skill_order, COUNT(*) AS skill_count
        FROM (
          SELECT game_id, event_index, timestamp_ms, skill_slot
          FROM skill_events
          ORDER BY game_id, timestamp_ms, event_index
        )
        GROUP BY game_id
      )
      SELECT skill_order AS "order", COUNT(*) AS picks
      FROM game_orders
      WHERE skill_count >= 15
      GROUP BY skill_order
      ORDER BY picks DESC, "order" ASC
      LIMIT 500
    `)
    .all(...params) as ChampionSkillOrder[];

  return { topOrders };
}

export function getChampionRecords(
  championId: number | null,
  patch?: string,
  queue?: number,
  account?: string,
  timePeriod?: "24h" | "7d" | "30d" | "full",
  position?: string,
): ChampionRecordsResult {
  const source = statsSource(account, championId !== null ? "champion" : "game");
  const participant = participantFilter(patch, queue, "mp", timePeriod, undefined, account);
  const ownerPuuidSql = account ? "ps.puuid" : "g.puuid";
  const where = [
    source.accountFilter,
    participant.sql,
    `mp.puuid = ${ownerPuuidSql}`,
    "g.is_remake = 0",
  ];
  if (championId !== null) where.splice(2, 0, "mp.champion_id = ?");
  pushPositionFilter(where, position, "mp");
  const params: any[] = [];
  if (account && account !== "all") params.push(account);
  params.push(...participant.params);
  if (championId !== null) params.push(championId);
  const fromSql = `
    FROM match_participants mp
    JOIN games g ON g.game_id = mp.game_id
    JOIN ${source.table} ps ON ps.game_id = g.game_id
  `;
  const whereSql = `WHERE ${where.join(" AND ")}`;
  const query = (expression: string, order: "DESC" | "ASC" = "DESC", extra = "") =>
    db
      .prepare(`
        SELECT ${expression} AS value, g.game_id, g.game_duration
        ${fromSql}
        ${whereSql}${extra}
        ORDER BY ${expression} ${order}, g.game_id ASC
        LIMIT 2
      `)
      .all(...params) as { value: number; game_id: number; game_duration: number }[];

  const definitions: Array<{
    key: string;
    label: string;
    expression: string;
    order?: "DESC" | "ASC";
    extra?: string;
  }> = [
    { key: "kills", label: "Most kills", expression: "mp.kills" },
    { key: "deaths", label: "Most deaths", expression: "mp.deaths" },
    { key: "assists", label: "Most assists", expression: "mp.assists" },
    {
      key: "kda",
      label: "Best KDA",
      expression: "(mp.kills + mp.assists) * 1.0 / MAX(1, mp.deaths)",
    },
    { key: "cs", label: "Most CS", expression: "mp.cs" },
    { key: "damage", label: "Most damage", expression: "mp.total_damage_dealt" },
    {
      key: "damageTaken",
      label: "Most damage taken",
      expression: "mp.total_damage_taken",
    },
    { key: "healing", label: "Most healing", expression: "mp.total_heal" },
    { key: "gold", label: "Most gold", expression: "mp.gold_earned" },
    { key: "longestGame", label: "Longest game", expression: "g.game_duration" },
    {
      key: "shortestWin",
      label: "Shortest win",
      expression: "g.game_duration",
      order: "ASC",
      extra: " AND mp.win = 1",
    },
    { key: "turretKills", label: "Most turret kills", expression: "mp.turret_kills" },
    {
      key: "objectivesStolen",
      label: "Most objectives stolen",
      expression: "mp.objectives_stolen",
    },
    {
      key: "firstBloodKills",
      label: "Most first blood kills",
      expression: "mp.first_blood_kill",
    },
    { key: "doubleKills", label: "Most double kills", expression: "mp.double_kills" },
    { key: "tripleKills", label: "Most triple kills", expression: "mp.triple_kills" },
    { key: "quadraKills", label: "Most quadra kills", expression: "mp.quadra_kills" },
    { key: "pentaKills", label: "Most penta kills", expression: "mp.penta_kills" },
    { key: "longestAlive", label: "Longest alive", expression: "mp.longest_alive" },
  ];

  const records = db.transaction(() =>
    definitions.flatMap(({ key, label, expression, order, extra }) => {
      const rows = query(expression, order, extra);
      const row = rows[0];
      if (!row || row.value == null) return [];
      const second = rows[1];
      return [
        {
          key,
          label,
          value: row.value,
          gameId: row.game_id,
          gameDuration: row.game_duration,
          secondValue: second?.value ?? null,
          secondGameId: second?.game_id ?? null,
        },
      ];
    }),
  )();
  return { records };
}
