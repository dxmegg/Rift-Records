import { db } from "../db";
import type { HomeAccountFilter, HomeSession, HomeSessionGame } from "../../shared/api";
import { gameEndedAt, inSameSession, SESSION_GAP_MS, summarizeSession } from "../../shared/session";
import { applyQueueFilter, EXCLUDED_STATS_SQL, hideRemakes, statsSource } from "./filters";

const SESSION_PAGE_SIZE = 100;
const MAX_SESSION_GAMES = 1000;

export function getLastHomeSession(
  account: HomeAccountFilter,
  queue: number | number[] | undefined,
): HomeSession {
  return db.transaction(() => {
    const source = statsSource(account);
    const specificAccount = account && account !== "all" ? account : undefined;
    const params: (number | string)[] = specificAccount ? [specificAccount] : [];
    const where = [
      source.accountFilter,
      "g.source != 'search-import'",
      `g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`,
    ];
    if (specificAccount) where.push("ps.puuid IN (SELECT puuid FROM visible_summoner)");
    if (hideRemakes()) where.push("g.is_remake = 0");
    applyQueueFilter(where, params, queue);
    const gameFilter = where.join(" AND ");

    const selectPage = (after: boolean) =>
      db.prepare(`
      SELECT g.game_id, g.queue_id, g.game_creation, g.game_duration, g.is_remake,
             ${account ? "ps.puuid" : "g.puuid"} AS puuid,
             ps.champion_id, ps.win, ps.score, ps.kills, ps.deaths, ps.assists, ps.total_damage_dealt
      FROM games g
      JOIN ${source.table} ps ON ps.game_id = g.game_id
      WHERE ${gameFilter}
      ${after ? "AND (g.game_creation, g.game_id) < (?, ?)" : ""}
      ORDER BY g.game_creation DESC, g.game_id DESC
      LIMIT ?
    `);
    const first = selectPage(false);
    const next = selectPage(true);
    // An earlier game on another account can outlast the immediately preceding game.
    const multipleAccounts =
      account === "all" && db.prepare("SELECT 1 FROM visible_summoner LIMIT 1 OFFSET 1").get();
    const findBridge = multipleAccounts
      ? db.prepare(`
      SELECT g.game_id
      FROM games g
      CROSS JOIN ${source.table} ps ON ps.game_id = g.game_id
      WHERE (g.game_creation, g.game_id) < (?, ?)
        AND g.game_creation + g.game_duration * 1000 >= ?
        AND ${gameFilter}
      ORDER BY g.game_creation DESC, g.game_id DESC
      LIMIT 1
    `)
      : undefined;
    const games: HomeSessionGame[] = [];
    let cursor: HomeSessionGame | undefined;
    let bridgeId: number | undefined;
    let endMs: number | null = null;
    let truncated = false;
    session: while (true) {
      const page = (
        cursor
          ? next.all(...params, cursor.game_creation, cursor.game_id, SESSION_PAGE_SIZE)
          : first.all(...params, SESSION_PAGE_SIZE)
      ) as HomeSessionGame[];
      for (const game of page) {
        if (cursor && bridgeId === undefined && !inSameSession(game, cursor)) {
          const bridge = findBridge?.get(
            game.game_creation,
            game.game_id,
            cursor.game_creation - SESSION_GAP_MS,
            ...params,
          ) as { game_id: number } | undefined;
          if (!bridge) break session;
          bridgeId = bridge.game_id;
        }
        if (games.length === MAX_SESSION_GAMES) {
          truncated = true;
          break session;
        }
        games.push(game);
        cursor = game;
        if (bridgeId === game.game_id) bridgeId = undefined;
        const endedAt = gameEndedAt(game);
        endMs = endMs === null ? endedAt : Math.max(endMs, endedAt);
      }
      if (page.length < SESSION_PAGE_SIZE) break;
    }

    const accounts: HomeSession["accounts"] = [];
    if (games.length && account === "all") {
      type Appearance = Pick<
        HomeSessionGame,
        "puuid" | "win" | "score" | "is_remake" | "game_duration"
      > & {
        name: string;
      };
      const appearances = db
        .prepare(`
        SELECT t.puuid, t.win, t.score, g.game_duration, g.is_remake,
               COALESCE(NULLIF(s.game_name, ''), 'Unknown account') ||
                 CASE WHEN s.tag_line <> '' THEN '#' || s.tag_line ELSE '' END AS name
        FROM json_each(?) ids
        JOIN tracked_game_stats t ON t.game_id = ids.value
        JOIN games g ON g.game_id = t.game_id
        JOIN visible_summoner s ON s.puuid = t.puuid
        LIMIT (SELECT COUNT(*) FROM visible_summoner) * ?
      `)
        .all(JSON.stringify(games.map((game) => game.game_id)), games.length) as Appearance[];
      const byAccount = new Map<string, Appearance[]>();
      for (const appearance of appearances) {
        const rows = byAccount.get(appearance.puuid);
        if (rows) rows.push(appearance);
        else byAccount.set(appearance.puuid, [appearance]);
      }
      for (const [puuid, rows] of byAccount) {
        accounts.push({ puuid, name: rows[0].name, totals: summarizeSession(rows) });
      }
      accounts.sort(
        (a, b) =>
          b.totals.games - a.totals.games ||
          a.name.localeCompare(b.name) ||
          a.puuid.localeCompare(b.puuid),
      );
    }
    return { games, totals: summarizeSession(games), accounts, endMs, truncated };
  })();
}
