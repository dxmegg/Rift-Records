import { db } from "../db";
import type { MatchInsights, ScoreParts } from "../../shared/api";
import { readRating, type ScoreComponent } from "../../shared/opScore";
import {
  MIN_BASELINE_GAMES,
  type GameMetrics,
  type LastGame,
  type Versus,
} from "../../shared/lastGame";
import { MAYHEM_QUEUE_IDS, QUEUE_SCOPE_MAYHEM } from "../../shared/queues";
import { cachedQuery, DEFAULT_TTL_MS } from "./cache";
import {
  applyQueueFilter,
  localGamesFilter,
  sharedGamesFilter,
  statsSource,
  EXCLUDED_STATS_SQL,
} from "./filters";

// The games one champion is compared over: in the mode of the given queue, or, with under
// MIN_BASELINE_GAMES there, in the mode where the champion has the most games. Every player's
// games in the visible accounts' matches, or only `puuid`'s ("all" = every visible account of
// yours). `except` leaves one game out.
function baselineSample(champion: number, queue: number, puuid: string | null, except?: number) {
  const base = [
    "g.is_remake = 0",
    puuid ? sharedGamesFilter("g") : localGamesFilter("g"),
    "mp.champion_id = ?",
  ];
  const baseParams: unknown[] = [champion];
  if (puuid === "all") base.push("mp.puuid IN (SELECT puuid FROM visible_summoner)");
  else if (puuid) {
    base.push("mp.puuid = ?");
    baseParams.push(puuid);
  }
  if (except != null) {
    base.push("g.game_id != ?");
    baseParams.push(except);
  }
  const scopeOf = (id: number) => (MAYHEM_QUEUE_IDS.includes(id) ? QUEUE_SCOPE_MAYHEM : id);
  const own = scopeOf(queue);
  const all = [...base];
  const allParams = [...baseParams];
  applyQueueFilter(all, allParams);
  const counts = new Map<number, number>();
  for (const row of db
    .prepare(
      `SELECT g.queue_id AS queue, COUNT(*) AS n
       FROM games g JOIN match_participants mp ON mp.game_id = g.game_id
       WHERE ${all.join(" AND ")} GROUP BY g.queue_id`,
    )
    .all(...allParams) as { queue: number; n: number }[])
    counts.set(scopeOf(row.queue), (counts.get(scopeOf(row.queue)) ?? 0) + row.n);
  let picked = own;
  if ((counts.get(own) ?? 0) < MIN_BASELINE_GAMES)
    for (const [scope, n] of counts) if (n > (counts.get(picked) ?? 0)) picked = scope;
  const where = [...base];
  const params = [...baseParams];
  applyQueueFilter(where, params, picked);
  return { where, params, queue: picked, games: counts.get(picked) ?? 0 };
}

// How many scores of one champion sit at each value: in one mode (see baselineSample) and in
// every player's games, or only `puuid`'s. `queue` is the mode actually used.
export function getScoreSpread(
  queue: number,
  champion: number,
  puuid?: string,
): { queue: number; rows: { score: number; n: number }[] } {
  return cachedQuery("getScoreSpread", [queue, champion, puuid], DEFAULT_TTL_MS, () => {
    const sample = baselineSample(champion, queue, puuid ?? null);
    const rows = db
      .prepare(
        `SELECT mp.score AS score, COUNT(*) AS n
         FROM games g JOIN match_participants mp ON mp.game_id = g.game_id
         WHERE ${[...sample.where, "mp.score IS NOT NULL"].join(" AND ")}
         GROUP BY mp.score`,
      )
      .all(...sample.params) as { score: number; n: number }[];
    return { queue: sample.queue, rows };
  });
}

// The same expressions measure the one game and the average it is held against
// What a game's rating parts weigh against the same champion's other games (everyone's, newest
// first). Totals are turned into per minute so a short game is not judged against a long one.
const PER_MINUTE_PARTS = new Set(["dmg", "taken", "heal", "gold"]);
const MIN_PART_GAMES = 20;
const PART_SAMPLE = 1000;
// Parts under this weight are not shown in the score window either
const MIN_PART_WEIGHT = 0.5;

export function getScoreParts(
  gameId: number,
  participantId?: number,
  puuid?: string,
): ScoreParts | null {
  if (participantId == null && !puuid) return null;
  return cachedQuery("getScoreParts", [gameId, participantId, puuid], DEFAULT_TTL_MS, () => {
    const own = db
      .prepare(
        `SELECT mp.champion_id AS champion, mp.score_breakdown_json AS json,
                g.queue_id AS queue, g.game_duration AS duration
         FROM games g JOIN match_participants mp ON mp.game_id = g.game_id
         WHERE g.game_id = ? AND ${participantId != null ? "mp.participant_id = ?" : "mp.puuid = ?"}
         LIMIT 1`,
      )
      .get(gameId, participantId ?? puuid) as
      | { champion: number; json: string | null; queue: number; duration: number }
      | undefined;
    const rating = readRating(own?.json);
    if (!own || !rating || !(own.duration > 0)) return null;

    const sample = baselineSample(own.champion, own.queue, null, gameId);
    const peers = db
      .prepare(
        `SELECT mp.score_breakdown_json AS json, g.game_duration AS duration
         FROM games g JOIN match_participants mp ON mp.game_id = g.game_id
         WHERE ${[...sample.where, "mp.score_breakdown_json IS NOT NULL", "g.game_duration > 0"].join(" AND ")}
         ORDER BY g.game_id DESC LIMIT ?`,
      )
      .all(...sample.params, PART_SAMPLE) as { json: string; duration: number }[];

    const perMinute = (c: ScoreComponent, duration: number) =>
      PER_MINUTE_PARTS.has(c.key) ? (c.value * 60) / duration : c.value;
    const values = new Map<string, number[]>();
    let games = 0;
    for (const peer of peers) {
      const rated = readRating(peer.json);
      if (!rated) continue;
      games++;
      for (const c of rated.components) {
        const list = values.get(c.key) ?? [];
        list.push(perMinute(c, peer.duration));
        values.set(c.key, list);
      }
    }

    const parts = rating.components
      .filter((c) => c.weight >= MIN_PART_WEIGHT)
      .sort((a, b) => b.weight - a.weight)
      .flatMap((c) => {
        const others = values.get(c.key) ?? [];
        if (others.length < MIN_PART_GAMES) return [];
        const value = perMinute(c, own.duration);
        // A tie counts half, so a value everyone shares lands in the middle
        const beaten = others.reduce((sum, v) => sum + (v < value ? 1 : v === value ? 0.5 : 0), 0);
        return [{ key: c.key, value, below: beaten / others.length }];
      });
    return { champion: own.champion, queue: sample.queue, games, parts };
  });
}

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

// The newest game in the mode and account picked, next to other games on the same champion:
// every player's, or only that account's
export function getLastGame(
  account: string,
  queue?: number,
  versus: Versus = "everyone",
): LastGame | null {
  const source = statsSource(account);
  const where = ["g.is_remake = 0", source.accountFilter];
  const params: unknown[] = account === "all" ? [] : [account];
  applyQueueFilter(where, params, queue);
  const last = db
    .prepare(
      `SELECT g.game_id AS gameId, g.queue_id AS queueId,
              ps.puuid AS puuid, ps.champion_id AS championId
       FROM games g JOIN ${source.table} ps ON ps.game_id = g.game_id
       WHERE ${where.join(" AND ")}
       ORDER BY g.game_creation DESC LIMIT 1`,
    )
    .get(...params) as
    | { gameId: number; queueId: number; puuid: string; championId: number }
    | undefined;
  if (!last) return null;
  const current = gameMetrics(["mp.game_id = ?", "mp.puuid = ?"], [last.gameId, last.puuid]);
  const sample = baselineSample(
    last.championId,
    last.queueId,
    versus === "mine" ? account : null,
    last.gameId,
  );
  const average = gameMetrics(sample.where, sample.params);
  // The standing counts this game too, as the score window's does, so both show the same percent
  const whole = baselineSample(last.championId, last.queueId, versus === "mine" ? account : null);
  const standing =
    current.score === null
      ? { scores: 0, scoresBelow: 0 }
      : (db
          .prepare(
            `SELECT COUNT(mp.score) AS scores, COALESCE(SUM(mp.score < ?), 0) AS scoresBelow
             FROM games g JOIN match_participants mp ON mp.game_id = g.game_id
             WHERE ${whole.where.join(" AND ")}`,
          )
          .get(current.score, ...whole.params) as { scores: number; scoresBelow: number });
  return {
    gameId: last.gameId,
    puuid: last.puuid,
    championId: last.championId,
    current,
    baseline: average.games ? { ...average, versus, queue: sample.queue, ...standing } : null,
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
  return cachedQuery("getMatchInsights", [queue, account, days], DEFAULT_TTL_MS, () => {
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
