import { db } from "../../db";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
import type { TrendsAugments, TrendsRange } from "../../../shared/api";
import { TRENDS_RANGE_DAYS as RANGE_DAYS } from "../../../shared/trendsRange";
import { ARENA_QUEUE_IDS, MAYHEM_QUEUE_IDS } from "../../../shared/queues";
import { applyQueueFilter, statsSource, EXCLUDED_STATS_SQL } from "../filters";

const DAY = 86400000;
const AUGMENT_QUEUES = [...MAYHEM_QUEUE_IDS, ...ARENA_QUEUE_IDS].join(", ");

// Augments taken in the selected range and in the same length of time before it,
// for the Trends "Augments" tab. Only augment queues count, so a game without
// augments never lowers a pick rate. The picks come from the same source as
// stats/augments.ts: the owner's own augments for an account, all players' otherwise.
export function getTrendsAugments(
  queue?: number,
  account?: string,
  timePeriod: TrendsRange = "all",
): TrendsAugments {
  return cachedQuery("getTrendsAugments", [queue, account, timePeriod], DEFAULT_TTL_MS, () => {
    const source = statsSource(account);
    const where = ["g.is_remake = 0", source.accountFilter];
    const params: Array<string | number> = account && account !== "all" ? [account] : [];
    applyQueueFilter(where, params, queue);
    where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`, `g.queue_id IN (${AUGMENT_QUEUES})`);
    const whereSql = where.join(" AND ");

    // "all" has no earlier period: its previous window is empty
    const days = RANGE_DAYS[timePeriod];
    const now = Date.now();
    const from = days === null ? 0 : now - days * DAY;
    const previousFrom = days === null ? 0 : now - 2 * days * DAY;
    const previousTo = days === null ? 0 : from;
    // The last 30 days of the range, compared against the rest when there is no period before
    const recentFrom = Math.max(from, now - 30 * DAY);

    const gamesRow = db
      .prepare(`
      SELECT SUM(g.game_creation >= ?) AS games,
             SUM(g.game_creation >= ? AND g.game_creation < ?) AS previousGames,
             SUM(g.game_creation >= ?) AS recentGames
      FROM games g JOIN ${source.table} ps ON g.game_id = ps.game_id
      WHERE ${whereSql}
    `)
      .get(from, previousFrom, previousTo, recentFrom, ...params) as {
      games: number | null;
      previousGames: number | null;
      recentGames: number | null;
    };

    const augmentId = account ? "mpa.augment_id" : "ga.augment_id";
    // An augment can sit in two slots (event choices): a pick counts once per player and game
    const rowKey = account ? "mpa.game_id * 100 + mpa.participant_id" : "ga.game_id";
    const picksIn = (cond: string) => `COUNT(DISTINCT CASE WHEN ${cond} THEN ${rowKey} END)`;
    const winsIn = (cond: string) =>
      `COUNT(DISTINCT CASE WHEN ${cond} AND ps.win = 1 THEN ${rowKey} END)`;
    const augmentSource = account
      ? `FROM match_participant_augments mpa
         JOIN match_participants mp
           ON mp.game_id = mpa.game_id
          AND mp.participant_id = mpa.participant_id
          AND mp.puuid = ps.puuid
         JOIN ${source.table} ps ON mpa.game_id = ps.game_id
         JOIN games g ON mpa.game_id = g.game_id`
      : `FROM game_augments ga
         JOIN ${source.table} ps ON ga.game_id = ps.game_id
         JOIN games g ON ga.game_id = g.game_id`;

    // firstPlayed looks at the whole history of the scope, to tell a new augment from a returning one
    const rows = db
      .prepare(`
      SELECT ${augmentId} AS augmentId,
             ${picksIn("g.game_creation >= ?")} AS picks,
             ${winsIn("g.game_creation >= ?")} AS wins,
             ${picksIn("g.game_creation >= ? AND g.game_creation < ?")} AS previousPicks,
             ${winsIn("g.game_creation >= ? AND g.game_creation < ?")} AS previousWins,
             ${picksIn("g.game_creation >= ?")} AS recentPicks,
             ${winsIn("g.game_creation >= ?")} AS recentWins,
             MIN(g.game_creation) AS firstPlayed
      ${augmentSource}
      WHERE ${whereSql}
      GROUP BY ${augmentId}
      HAVING picks > 0 OR previousPicks > 0
    `)
      .all(
        from,
        from,
        previousFrom,
        previousTo,
        previousFrom,
        previousTo,
        recentFrom,
        recentFrom,
        ...params,
      ) as TrendsAugments["rows"];

    const daily = db
      .prepare(`
      SELECT date(g.game_creation / 1000, 'unixepoch', 'localtime') AS day,
             ${augmentId} AS augmentId,
             COUNT(DISTINCT ${rowKey}) AS picks
      ${augmentSource}
      WHERE ${whereSql} AND g.game_creation >= ?
      GROUP BY day, ${augmentId}
    `)
      .all(...params, from) as TrendsAugments["daily"];

    // Two different augments one player took in the same game; the renderer applies the minimum of games.
    const pickKey = account ? "a.game_id * 100 + a.participant_id" : "a.game_id";
    const pairSource = account
      ? `FROM match_participant_augments a
         JOIN match_participant_augments b
           ON b.game_id = a.game_id
          AND b.participant_id = a.participant_id
          AND b.augment_id > a.augment_id
         JOIN match_participants mp
           ON mp.game_id = a.game_id
          AND mp.participant_id = a.participant_id
          AND mp.puuid = ps.puuid
         JOIN ${source.table} ps ON a.game_id = ps.game_id
         JOIN games g ON a.game_id = g.game_id`
      : `FROM game_augments a
         JOIN game_augments b ON b.game_id = a.game_id AND b.augment_id > a.augment_id
         JOIN ${source.table} ps ON a.game_id = ps.game_id
         JOIN games g ON a.game_id = g.game_id`;
    const combos = db
      .prepare(`
      SELECT a.augment_id AS augmentA, b.augment_id AS augmentB,
             COUNT(DISTINCT ${pickKey}) AS games,
             COUNT(DISTINCT CASE WHEN ps.win = 1 THEN ${pickKey} END) AS wins
      ${pairSource}
      WHERE ${whereSql} AND g.game_creation >= ?
      GROUP BY a.augment_id, b.augment_id
      HAVING games >= 2
    `)
      .all(...params, from) as TrendsAugments["combos"];

    return {
      games: gamesRow.games ?? 0,
      recentGames: gamesRow.recentGames ?? 0,
      previousGames: days === null ? null : (gamesRow.previousGames ?? 0),
      since: days === null ? null : from,
      rows,
      daily,
      combos,
    };
  });
}
