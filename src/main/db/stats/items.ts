import { db } from "../../db";
import {
  cachedQuery,
  getCachedOwnedItemStats,
  setCachedOwnedItemStats,
  DEFAULT_TTL_MS,
} from "../cache";
import type {
  HomeTimePeriod,
  ItemDetail,
  OwnedItemStats,
  OwnedItemStatsResult,
  OwnedRunePage,
} from "../../../shared/api";
import {
  applyQueueFilter,
  ownerFilter,
  participantFilter,
  pushTimeFilter,
  statsSource,
  EXCLUDED_ITEM_IDS,
  EXCLUDED_STATS_SQL,
} from "../filters";

export const TRINKET_ITEM_IDS = [3340, 3363, 3364, 3348] as const;

export function getOwnedItemStats(
  patch?: string,
  queue?: number,
  account?: string,
  timePeriod?: HomeTimePeriod,
  itemGroups: Record<number, number> = {},
): OwnedItemStatsResult & OwnedItemStats[] {
  const groups = JSON.stringify(itemGroups);
  const cacheKey = `owned-item-stats:${patch ?? "all"}:${queue ?? "all"}:${account ?? "own"}:${timePeriod ?? "full"}:${groups}`;
  const cached = getCachedOwnedItemStats(cacheKey);
  if (cached) return cached as OwnedItemStatsResult & OwnedItemStats[];

  const source = statsSource(account);
  const where = ["g.is_remake = 0"];
  where.push(source.accountFilter);
  const params: any[] = account && account !== "all" ? [account] : [];
  if (patch) {
    where.push("g.game_version = ?");
    params.push(patch);
  }

  applyQueueFilter(where, params, queue);
  pushTimeFilter(where, params, timePeriod);
  where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);
  const columns = [0, 1, 2, 3, 4, 5, 6];
  const excluded = EXCLUDED_ITEM_IDS.join(", ");
  // player_stats has no puuid of its own: there the row's player is the game's owner
  const player = source.table === "player_stats" ? "g.puuid" : "ps.puuid";
  const rows = db
    .prepare(`
      WITH item_groups AS MATERIALIZED (
        SELECT CAST(key AS INTEGER) AS item_id, value AS group_id FROM json_each(?)
      ),
      inventory AS (
        ${columns
          .map(
            (
              i,
            ) => `SELECT ps.game_id, ps.rowid AS row_id, ${player} AS puuid, ps.item${i} AS item_id, ps.win, ps.kills, ps.deaths, ps.assists
                    FROM ${source.table} ps JOIN games g ON g.game_id = ps.game_id
                    WHERE ${where.join(" AND ")}
                      AND ps.item${i} > 0 AND ps.item${i} NOT IN (${excluded})`,
          )
          .join(" UNION ALL ")}
      ),
      item_occurrences AS MATERIALIZED (
        SELECT DISTINCT i.row_id, i.game_id, i.puuid, i.item_id, i.win, i.kills, i.deaths, i.assists,
               COALESCE(ig.group_id, i.item_id) AS group_id
        FROM inventory i LEFT JOIN item_groups ig ON ig.item_id = i.item_id
      ),
      item_summary AS (
        -- Count the player once even if they finished with multiple variants.
        SELECT group_id, COUNT(*) AS picks, SUM(win) AS wins,
               SUM(kills) AS kills, SUM(deaths) AS deaths, SUM(assists) AS assists
        FROM (SELECT DISTINCT row_id, group_id, win, kills, deaths, assists FROM item_occurrences)
        GROUP BY group_id
      ),
      representatives AS (
        SELECT group_id, item_id,
               ROW_NUMBER() OVER (PARTITION BY group_id ORDER BY COUNT(*) DESC, item_id) AS rank
        FROM item_occurrences
        GROUP BY group_id, item_id
      ),
      item_games AS MATERIALIZED (
        SELECT DISTINCT row_id, group_id FROM item_occurrences
      ),
      owners AS MATERIALIZED (
        SELECT DISTINCT row_id, game_id, puuid FROM item_occurrences
      ),
      -- CROSS JOIN fixes the order: one pass over a game's timeline per player row. Starting from
      -- the items instead reads the same timeline once per item, four times slower.
      purchase_times AS (
        SELECT ig.group_id, MIN(e.timestamp_ms) AS first_purchase_ms
        FROM owners o
        CROSS JOIN match_participants mp ON mp.game_id = o.game_id AND mp.puuid = o.puuid
        CROSS JOIN match_timeline_events e
          ON e.game_id = o.game_id
         AND e.participant_id = mp.participant_id
         AND e.event_type = 'ITEM_PURCHASED'
        LEFT JOIN item_groups purchased ON purchased.item_id = e.item_id
        CROSS JOIN item_games ig
          ON ig.row_id = o.row_id AND ig.group_id = COALESCE(purchased.group_id, e.item_id)
        GROUP BY ig.row_id, ig.group_id
      ),
      purchase_averages AS (
        SELECT group_id, AVG(first_purchase_ms) AS avg_buy_time_ms,
               COUNT(first_purchase_ms) AS timed_picks
        FROM purchase_times
        GROUP BY group_id
      )
      SELECT r.item_id,
             summary.picks,
             summary.wins, summary.kills, summary.deaths, summary.assists,
             r.item_id IN (${TRINKET_ITEM_IDS.join(", ")}) AS isTrinket,
             averages.avg_buy_time_ms AS avgBuyTimeMs,
             COALESCE(averages.timed_picks, 0) AS timedPicks
      FROM item_summary summary
      JOIN representatives r ON r.group_id = summary.group_id AND r.rank = 1
      LEFT JOIN purchase_averages averages ON averages.group_id = summary.group_id
      ORDER BY picks DESC
    `)
    .all(groups, ...columns.flatMap(() => params)) as Array<
    Omit<OwnedItemStats, "isTrinket"> & { isTrinket: number }
  >;
  const normalizedRows: OwnedItemStats[] = rows.map((row) => ({
    ...row,
    isTrinket: Boolean(row.isTrinket),
  }));
  const scope = db
    .prepare(
      `SELECT COUNT(DISTINCT ps.game_id) AS totalGames
       FROM ${source.table} ps JOIN games g ON g.game_id = ps.game_id
       WHERE ${where.join(" AND ")}`,
    )
    .get(...params) as { totalGames: number };
  const result = normalizedRows as OwnedItemStatsResult & OwnedItemStats[];
  for (const row of normalizedRows) {
    row.scopeTotalGames = scope.totalGames;
  }
  Object.defineProperties(result, {
    rows: { value: rows, enumerable: true },
    totalGames: { value: scope.totalGames, enumerable: true },
  });
  setCachedOwnedItemStats(cacheKey, result);
  return result;
}

// `itemIds` are one item's ids across game modes; the first one names the result
export function getOwnedItemDetail(
  itemIds: number[],
  patch?: string,
  queue?: number,
  account?: string,
  timePeriod?: HomeTimePeriod,
) {
  const key = [itemIds.join(), patch, queue, account, timePeriod];
  return cachedQuery("getOwnedItemDetail", key, DEFAULT_TTL_MS, () => {
    const itemId = Number(itemIds[0]) || 0;
    // Integers only, so the list is safe to put into the SQL
    const ids = [itemId, ...itemIds.map(Number).filter(Number.isInteger)].join(", ");
    const inventoryIds = [itemId, ...itemIds.map(Number)]
      .filter((id) => Number.isInteger(id) && id > 0 && !EXCLUDED_ITEM_IDS.includes(id))
      .join(", ");
    const holds = (alias: string) =>
      `(${[0, 1, 2, 3, 4, 5, 6].map((i) => `IFNULL(${alias}.item${i}, 0) IN (${inventoryIds})`).join(" OR ")})`;
    // The same scope as the Items list (getOwnedItemStats), so the two agree
    const source = statsSource(account);
    const from = `${source.table} ps JOIN games g ON g.game_id = ps.game_id`;
    const totalWhere = ["g.is_remake = 0", source.accountFilter];
    const totalParams: any[] = account && account !== "all" ? [account] : [];
    if (patch) {
      totalWhere.push("g.game_version = ?");
      totalParams.push(patch);
    }
    applyQueueFilter(totalWhere, totalParams, queue);
    pushTimeFilter(totalWhere, totalParams, timePeriod);
    totalWhere.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);
    const where = [...totalWhere, holds("ps")];
    const rows = db
      .prepare(
        `SELECT ps.game_id, ps.champion_id, g.game_creation, g.game_duration, g.queue_id, ps.win, ps.kills, ps.deaths, ps.assists,
                ps.total_damage_dealt AS damage, ps.total_damage_taken AS taken, ps.gold_earned AS gold, ps.total_heal AS heal, ps.score
         FROM ${from}
         WHERE ${where.join(" AND ")} ORDER BY g.game_creation DESC`,
      )
      .all(...totalParams) as {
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
    // Rows, not distinct games: picks counts one row per tracked player, so this must too
    const totalGames = (
      db
        .prepare(`SELECT COUNT(*) count FROM ${from} WHERE ${totalWhere.join(" AND ")}`)
        .get(...totalParams) as {
        count: number;
      }
    ).count;
    const champions = new Map<number, { games: number; wins: number; matches: typeof rows }>();
    for (const row of rows) {
      const current = champions.get(row.champion_id) ?? { games: 0, wins: 0, matches: [] };
      current.games++;
      current.wins += row.win;
      current.matches.push(row);
      champions.set(row.champion_id, current);
    }
    const championTotals = db
      .prepare(
        `SELECT ps.champion_id, COUNT(*) games, SUM(ps.win) wins
       FROM ${from}
       WHERE ${totalWhere.join(" AND ")}
       GROUP BY ps.champion_id`,
      )
      .all(...totalParams) as { champion_id: number; games: number; wins: number }[];
    const totalByChampion = new Map(championTotals.map((row) => [row.champion_id, row]));
    // Same scope, games without this item: what the item is compared against
    const baseline = db
      .prepare(
        `SELECT COUNT(*) AS games, TOTAL(ps.win) AS wins, TOTAL(ps.kills) AS kills,
                TOTAL(ps.deaths) AS deaths, TOTAL(ps.assists) AS assists,
                AVG(ps.total_damage_dealt) AS damage, AVG(ps.total_damage_taken) AS taken,
                AVG(ps.gold_earned) AS gold, AVG(ps.total_heal) AS heal, AVG(ps.score) AS score,
                AVG(g.game_duration) AS duration
         FROM ${from}
         WHERE ${totalWhere.join(" AND ")}
           AND NOT ${holds("ps")}`,
      )
      .get(...totalParams) as ItemDetail["baseline"];
    // player_stats has no puuid of its own: there the row's player is the game's owner
    const player = source.table === "player_stats" ? "g.puuid" : "ps.puuid";
    let purchaseTiming = { avgBuyTimeMs: null as number | null, timedPicks: 0 };
    let patchBreakdown: { patch: string; games: number; wins: number }[] = [];
    let topPairings: { item_id: number; games: number; wins: number }[] = [];

    if (rows.length > 0) {
      // When this player first bought it, averaged over their games
      purchaseTiming = db
        .prepare(
          `SELECT AVG(first_ms) AS avgBuyTimeMs, COUNT(first_ms) AS timedPicks FROM (
               SELECT MIN(e.timestamp_ms) AS first_ms
               FROM ${from}
               JOIN match_participants mp ON mp.game_id = ps.game_id AND mp.puuid = ${player}
               JOIN match_timeline_events e
                 ON e.game_id = ps.game_id
                AND e.participant_id = mp.participant_id
                AND e.event_type = 'ITEM_PURCHASED'
                AND e.item_id IN (${ids})
               WHERE ${where.join(" AND ")}
               GROUP BY ps.rowid
             )`,
        )
        .get(...totalParams) as typeof purchaseTiming;

      patchBreakdown = db
        .prepare(
          `SELECT g.game_version AS patch, COUNT(*) AS games, SUM(ps.win) AS wins
           FROM ${from}
           WHERE ${where.join(" AND ")}
             AND g.game_version IS NOT NULL
             AND g.game_version != ''
           GROUP BY g.game_version
           ORDER BY
             CAST(SUBSTR(g.game_version, 1, INSTR(g.game_version || '.', '.') - 1) AS INTEGER) DESC,
             CAST(SUBSTR(SUBSTR(g.game_version, INSTR(g.game_version, '.') + 1), 1, INSTR(SUBSTR(g.game_version, INSTR(g.game_version, '.') + 1) || '.', '.') - 1) AS INTEGER) DESC
           LIMIT 8`,
        )
        .all(...totalParams) as { patch: string; games: number; wins: number }[];

      topPairings = db
        .prepare(
          // The items are read here: joining back to match_participants per slot was 20x slower
          `WITH target_participants AS MATERIALIZED (
             SELECT mp.game_id, mp.participant_id, ps.win,
                    mp.item0, mp.item1, mp.item2, mp.item3, mp.item4, mp.item5, mp.item6
             FROM ${from}
             JOIN match_participants mp ON mp.game_id = ps.game_id AND mp.puuid = ${player}
             WHERE ${where.join(" AND ")}
           ),
           paired_items AS (
             ${[0, 1, 2, 3, 4, 5, 6]
               .map(
                 (i) =>
                   `SELECT game_id, participant_id, win, item${i} AS item_id FROM target_participants`,
               )
               .join(" UNION ")}
           )
           SELECT item_id, COUNT(*) AS games, SUM(win) AS wins
           FROM paired_items
           WHERE item_id > 0
             AND item_id NOT IN (${ids})
             AND item_id NOT IN (${[...TRINKET_ITEM_IDS, ...EXCLUDED_ITEM_IDS].join(", ")})
           GROUP BY item_id
           ORDER BY games DESC, item_id ASC
           LIMIT 8`,
        )
        .all(...totalParams) as { item_id: number; games: number; wins: number }[];
    }

    return {
      item_id: itemId,
      picks: rows.length,
      wins: rows.reduce((sum, row) => sum + row.win, 0),
      totalGames,
      ...purchaseTiming,
      patchBreakdown,
      topPairings,
      baseline,
      champions: [...champions.entries()]
        .map(([champion_id, value]) => ({
          champion_id,
          ...value,
          championGames: totalByChampion.get(champion_id)?.games ?? value.games,
          championWins: totalByChampion.get(champion_id)?.wins ?? value.wins,
        }))
        .sort((a, b) => b.games - a.games),
    };
  });
}

// The user's own full rune pages, one row per champion and page; games without runes are left out
export function getOwnedRunePages(
  queue?: number,
  patch?: string,
  account?: string,
): OwnedRunePage[] {
  return cachedQuery("getOwnedRunePages", [queue, patch, account], DEFAULT_TTL_MS, () => {
    const participant = participantFilter(patch, queue, "mp", undefined, undefined, account);
    const params = account && account !== "all" ? [account] : [];
    const rows = db
      .prepare(
        `SELECT mp.champion_id, mp.primary_style, mp.secondary_style,
                mp.rune0, mp.rune1, mp.rune2, mp.rune3, mp.rune4, mp.rune5,
                COUNT(*), SUM(mp.win)
         FROM match_participants mp
         JOIN games g ON g.game_id = mp.game_id
         WHERE ${ownerFilter("mp", account)} AND ${participant.sql} AND mp.rune0 > 0
         GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9
         LIMIT 100000`,
      )
      .raw()
      .all(...params, ...participant.params) as (number | null)[][];
    return rows.map(([championId, primaryStyle, secondaryStyle, ...rest]) => ({
      championId: championId ?? 0,
      primaryStyle,
      secondaryStyle,
      runes: rest.slice(0, 6).map((id) => id ?? 0),
      games: rest[6] ?? 0,
      wins: rest[7] ?? 0,
    }));
  });
}
