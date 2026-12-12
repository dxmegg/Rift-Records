import { db } from "../db";
import type { MatchInsights } from "../../shared/api";
import { MIN_CHAMPION_GAMES, type GameMetrics, type LastGame } from "../../shared/lastGame";
import { MAYHEM_QUEUE_IDS, QUEUE_SCOPE_MAYHEM } from "../../shared/queues";
import { cachedQuery } from "./cache";
import { applyQueueFilter, localGamesFilter, statsSource, EXCLUDED_STATS_SQL } from "./filters";

// How many scores of one champion in a queue, every player's in the visible accounts' own games,
// sit at each value
export function getScoreSpread(queue: number, champion: number): { score: number; n: number }[] {
  return cachedQuery("getScoreSpread", [queue, champion], 60_000, () => {
    const where = [
      "g.is_remake = 0",
      localGamesFilter("g"),
      "mp.score IS NOT NULL",
      "mp.champion_id = ?",
    ];
    const params: any[] = [champion];
    applyQueueFilter(where, params, queue);
    return db
      .prepare(
        `SELECT mp.score AS score, COUNT(*) AS n
         FROM games g JOIN match_participants mp ON mp.game_id = g.game_id
         WHERE ${where.join(" AND ")}
         GROUP BY mp.score`,
      )
      .all(...params) as { score: number; n: number }[];
  });
}

// The same expressions measure the one game and the average it is held against
function gameMetrics(where: string[], params: unknown[]): GameMetrics & { games: number } {
  return db
    .prepare(
      `SELECT COUNT(*) AS games,
              AVG(mp.score) AS score,
              AVG(mp.total_damage_dealt * 60.0 / g.game_duration) AS damagePerMin,
              AVG(mp.deaths * 60.0 / g.game_duration) AS deathsPerMin,
              AVG((mp.kills + mp.assists) * 1.0 / NULLIF((
                SELECT SUM(t.kills) FROM match_participants t
                WHERE t.game_id = mp.game_id AND t.team_id = mp.team_id
                  AND t.player_subteam_id IS mp.player_subteam_id), 0)) AS killShare,
              AVG(mp.total_heal * 60.0 / g.game_duration) AS healPerMin,
              AVG(mp.total_damage_taken * 60.0 / g.game_duration) AS takenPerMin,
              AVG(mp.total_damage_dealt) AS damage
       FROM games g JOIN match_participants mp ON mp.game_id = g.game_id
       WHERE ${where.join(" AND ")}`,
    )
    .get(...params) as GameMetrics & { games: number };
}

// The newest game in the mode and account picked, next to that player's earlier games: on the
// same champion, or in the whole mode while there are too few of those
export function getLastGame(account: string, queue?: number): LastGame | null {
  const source = statsSource(account);
  const where = ["g.is_remake = 0", source.accountFilter];
  const params: unknown[] = account === "all" ? [] : [account];
  applyQueueFilter(where, params, queue);
  const last = db
    .prepare(
      `SELECT g.game_id AS gameId, g.game_creation AS created, g.queue_id AS queueId,
              ps.puuid AS puuid, ps.champion_id AS championId
       FROM games g JOIN ${source.table} ps ON ps.game_id = g.game_id
       WHERE ${where.join(" AND ")}
       ORDER BY g.game_creation DESC LIMIT 1`,
    )
    .get(...params) as
    | { gameId: number; created: number; queueId: number; puuid: string; championId: number }
    | undefined;
  if (!last) return null;

  const current = gameMetrics(["mp.game_id = ?", "mp.puuid = ?"], [last.gameId, last.puuid]);

  const earlier = ["mp.puuid = ?", "g.is_remake = 0", "g.game_creation < ?", localGamesFilter("g")];
  const earlierParams: unknown[] = [last.puuid, last.created];
  applyQueueFilter(
    earlier,
    earlierParams,
    MAYHEM_QUEUE_IDS.includes(last.queueId) ? QUEUE_SCOPE_MAYHEM : last.queueId,
  );
  const champion = gameMetrics(
    [...earlier, "mp.champion_id = ?"],
    [...earlierParams, last.championId],
  );
  const onChampion = champion.games >= MIN_CHAMPION_GAMES;
  const average = onChampion ? champion : gameMetrics(earlier, earlierParams);

  return {
    gameId: last.gameId,
    puuid: last.puuid,
    championId: last.championId,
    current,
    baseline: average.games ? { ...average, scope: onChampion ? "champion" : "mode" } : null,
  };
}

// Timeline frames come one a minute, so the frame index is the minute
const MINUTES = [5, 10, 15];

// Win rate by gold lead and CS pace out of the timelines, and the economy of every queue
export function getMatchInsights(
  queue?: number,
  account?: string,
  // Only games from this many days back
  days?: number,
): MatchInsights {
  return cachedQuery("getMatchInsights", [queue, account, days], 60_000, () => {
    const source = statsSource(account);
    const owner = account ? `${source.alias}.puuid` : "g.puuid";
    const where = ["g.is_remake = 0", source.accountFilter];
    const params: any[] = account && account !== "all" ? [account] : [];
    applyQueueFilter(where, params, queue);
    where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);
    const now = Date.now();
    const since = days ? now - days * 86400000 : undefined;
    const from = `FROM games g JOIN ${source.table} ${source.alias} ON ${source.alias}.game_id = g.game_id`;

    // One row per game and minute: your team's gold minus the other team's, and your CS
    const frames = db
      .prepare(`
        SELECT me.win AS win, f.frame_index AS minute,
               SUM(CASE WHEN mp.team_id = me.team_id THEN f.gold ELSE -f.gold END) AS lead,
               SUM(CASE WHEN mp.participant_id = me.participant_id THEN f.cs END) AS cs
        ${from}
        JOIN match_participants me ON me.game_id = g.game_id AND me.puuid = ${owner}
        JOIN match_participants mp ON mp.game_id = g.game_id
        JOIN match_timeline_frames f
          ON f.game_id = g.game_id AND f.participant_id = mp.participant_id
        WHERE ${where.join(" AND ")} ${since != null ? "AND g.game_creation >= ?" : ""}
          AND f.frame_index IN (${MINUTES.join(", ")})
          -- The last frame of a game that ended earlier carries the next minute's index
          AND f.timestamp_ms >= f.frame_index * 60000
        GROUP BY g.game_id, me.participant_id, f.frame_index
      `)
      .all(...params, ...(since != null ? [since] : [])) as Array<{
      win: number;
      minute: number;
      lead: number;
      cs: number | null;
    }>;

    const leads = MINUTES.map((minute) => {
      const at = frames.filter((f) => f.minute === minute);
      const bucket = (label: string, min: number, max: number) => {
        const games = at.filter((f) => f.lead >= min && f.lead < max);
        return { label, games: games.length, wins: games.reduce((n, f) => n + f.win, 0) };
      };
      return {
        minute,
        games: at.length,
        avgCs: at.length ? at.reduce((n, f) => n + (f.cs ?? 0), 0) / at.length : null,
        buckets: [
          bucket("Behind by 2k or more", -Infinity, -2000),
          bucket("Behind by less than 2k", -2000, 0),
          bucket("Ahead by less than 2k", 0, 2000),
          bucket("Ahead by 2k or more", 2000, Infinity),
        ],
      };
    });

    // Every queue's economy between two moments; the previous period lets one queue compare to something
    const economy = (start: number | undefined, end: number | undefined) => {
      const bounds = [...where];
      const args = [...params];
      if (start != null) {
        bounds.push("g.game_creation >= ?");
        args.push(start);
      }
      if (end != null) {
        bounds.push("g.game_creation < ?");
        args.push(end);
      }
      return db
        .prepare(`
          SELECT g.queue_id AS queueId, COUNT(*) AS games, SUM(me.win) AS wins,
                 SUM(me.gold_earned) * 60.0 / NULLIF(SUM(g.game_duration), 0) AS goldPerMin,
                 SUM(me.cs) * 60.0 / NULLIF(SUM(g.game_duration), 0) AS csPerMin,
                 AVG(me.damage_to_objectives) AS objectiveDamage,
                 AVG(me.damage_to_turrets) AS turretDamage
          ${from}
          JOIN match_participants me ON me.game_id = g.game_id AND me.puuid = ${owner}
          WHERE ${bounds.join(" AND ")}
          GROUP BY g.queue_id
          ORDER BY games DESC
        `)
        .all(...args) as MatchInsights["queues"];
    };
    const queues = economy(since, undefined);
    const previousQueues = since != null && days ? economy(since - days * 86400000, since) : null;

    return { leads, queues, previousQueues };
  });
}
