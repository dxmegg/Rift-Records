import { db } from "../../db";
import { getVisiblePuuids } from "../summoner";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
import { computeMatchScores } from "../../../shared/opScore";
import { groupTeammates, type TeammateGroup } from "../../../shared/groups";
import type { HomeTimePeriod, TeammateChampionStats, TeammatePick } from "../../../shared/api";
import { riotIdKey } from "../../../shared/live-identity";
import { getChampionData } from "../../dragon";
import {
  applyQueueFilter,
  pushTimeFilter,
  EXCLUDED_STATS_SQL,
  GAME_MAX_STATS_SQL,
} from "../filters";
import { displayName } from "../payloads";
import { groupByGame, scoreInputsFromRows, SCORE_ROW_COLUMNS, type ScoreRow } from "../scoring";

const THEIR_COLUMNS = [
  "cs",
  "gold_earned",
  "vision_score",
  "double_kills",
  "triple_kills",
  "quadra_kills",
  "penta_kills",
  "spell1",
  "spell2",
  "item0",
  "item1",
  "item2",
  "item3",
  "item4",
  "item5",
  "item6",
] as const;
type TheirBuild = Partial<Record<(typeof THEIR_COLUMNS)[number], number | null>>;

// The id the Friends list keys a teammate on — puuid when we know it, so name
// changes don't split a player in two.
export function teammateKey(puuid: string | null, name: string): string {
  return puuid || name;
}

export function teammateName(
  gameName: string | null,
  tagLine: string | null,
  participantId: number,
) {
  return displayName(gameName, tagLine) ?? `Player ${participantId}`;
}

interface TeammateRow {
  game_id: number;
  team_id: number;
  game_creation: number;
  // When the game ended, for "last played"
  ended_at: number;
  participant_id: number;
  puuid: string | null;
  game_name: string | null;
  tag_line: string | null;
  profile_icon: number | null;
  champion_id: number;
  win: number;
  kills: number;
  deaths: number;
  assists: number;
  total_games: number;
}

// Our visible accounts, or just the one picked in the app
export function scopedPuuids(account?: string): string[] {
  const puuids = getVisiblePuuids();
  if (!account || account === "all") return puuids;
  return puuids.filter((puuid) => puuid === account);
}

// Every participant who shared a team with one of our accounts, one row per
// player per game.
//
// Which (game, team) pairs are ours is resolved up front in a CTE rather than
// as an EXISTS against each candidate row: the CTE is a single indexed lookup
// per account, where the correlated form made SQLite build a throwaway index
// on every call — 2.8 ms against 46 ms on a 580-game library, and it doesn't
// swing on whether ANALYZE has ever run. DISTINCT is what keeps the row count
// honest when two of our own accounts played the same game on the same side.
export function teammateRows(
  puuids: string[],
  queue?: number,
  relation: "friends" | "enemies" = "friends",
  timePeriod?: HomeTimePeriod,
): TeammateRow[] {
  const ours = puuids.map(() => "?").join(", ");
  const where = [
    "o.is_remake = 0",
    `(o.puuid IS NULL OR o.puuid NOT IN (${ours}))`,
    // Hidden accounts are still you, so they never show up as a friend or a foe
    "(o.puuid IS NULL OR o.puuid NOT IN (SELECT puuid FROM summoner))",
  ];
  const params: any[] = [...puuids];
  applyQueueFilter(where, params, queue, "o");
  pushTimeFilter(where, params, timePeriod);
  where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);

  return db
    .prepare(`
      WITH our_teams AS (
        SELECT DISTINCT game_id, team_id FROM match_participants WHERE puuid IN (${ours})
      ),
      scoped_rows AS (
        SELECT o.game_id, g.game_creation, g.game_creation + g.game_duration * 1000 AS ended_at,
               o.team_id, o.participant_id, o.puuid, o.game_name, o.tag_line,
               o.profile_icon, o.champion_id, o.win, o.kills, o.deaths, o.assists
        FROM our_teams t
        JOIN match_participants o ON o.game_id = t.game_id
        JOIN games g ON g.game_id = o.game_id
        WHERE ${where.join(" AND ")}
          AND ${relation === "enemies" ? "o.team_id != t.team_id" : "o.team_id = t.team_id"}
      )
      SELECT scoped_rows.*,
             (SELECT COUNT(DISTINCT game_id) FROM scoped_rows) AS total_games
      FROM scoped_rows
      ORDER BY scoped_rows.game_creation DESC
    `)
    .all(...puuids, ...params) as TeammateRow[];
}

export function getTeammateStats(
  queue?: number,
  relation: "friends" | "enemies" = "friends",
  timePeriod?: HomeTimePeriod,
  account?: string,
  pick?: TeammatePick,
): any[] {
  const cacheKey = [queue, relation, timePeriod, account];
  const all: any[] = cachedQuery("getTeammateStats", cacheKey, DEFAULT_TTL_MS, () => {
    const puuids = scopedPuuids(account);
    if (puuids.length === 0) return [];

    const playerMap = new Map<
      string,
      {
        name: string;
        puuid: string | null;
        profileIcon: number | null;
        games: number;
        wins: number;
        kills: number;
        deaths: number;
        assists: number;
        champions: Map<number, number>;
        lastPlayed: number;
        lastGameId: number;
      }
    >();

    const rows = teammateRows(puuids, queue, relation, timePeriod);
    const totalGames = rows[0]?.total_games ?? 0;
    for (const row of rows) {
      const name = teammateName(row.game_name, row.tag_line, row.participant_id);
      const key = teammateKey(row.puuid, name);

      // If we now have a puuid but previously tracked this player by name, merge
      if (row.puuid && !playerMap.has(row.puuid) && playerMap.has(name)) {
        const old = playerMap.get(name)!;
        if (!old.puuid) {
          playerMap.set(row.puuid, old);
          old.puuid = row.puuid;
          playerMap.delete(name);
        }
      }

      if (!playerMap.has(key)) {
        playerMap.set(key, {
          name,
          puuid: row.puuid,
          profileIcon: null,
          games: 0,
          wins: 0,
          kills: 0,
          deaths: 0,
          assists: 0,
          champions: new Map(),
          lastPlayed: 0,
          lastGameId: row.game_id,
        });
      }

      const entry = playerMap.get(key)!;
      // Update name and icon to the most recent version
      if (row.ended_at > entry.lastPlayed) {
        entry.lastGameId = row.game_id;
        entry.name = name;
        if (row.profile_icon != null) entry.profileIcon = row.profile_icon;
      }
      entry.games++;
      if (row.win) entry.wins++;
      entry.kills += row.kills;
      entry.deaths += row.deaths;
      entry.assists += row.assists;
      entry.lastPlayed = Math.max(entry.lastPlayed, row.ended_at);
      entry.champions.set(row.champion_id, (entry.champions.get(row.champion_id) || 0) + 1);
    }

    return Array.from(playerMap.entries())
      .filter(([, p]) => p.games >= 1)
      .map(([key, p]) => ({
        key,
        name: p.name,
        puuid: p.puuid,
        profileIcon: p.profileIcon,
        games: p.games,
        wins: p.wins,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        // Champion id breaks ties so the same five champions come back in the
        // same order every time, rather than in whatever order the rows arrived.
        champions: Array.from(p.champions.entries())
          .sort((a, b) => b[1] - a[1] || a[0] - b[0])
          .slice(0, 5)
          .map(([champion_id, games]) => ({ champion_id, games })),
        lastPlayed: p.lastPlayed,
        lastGameId: p.lastGameId,
        totalGames,
      }))
      .sort((a, b) => b.games - a.games);
  });
  return pickTeammates(all, pick);
}

// The full list weighs megabytes on a big library, so it is cut before it crosses IPC.
// A name shared by two players keeps both, so the caller still sees that it is ambiguous.
function pickTeammates(rows: any[], pick?: TeammatePick): any[] {
  if (!pick) return rows;
  const wanted = pick.players && new Set(pick.players);
  const found = wanted
    ? rows.filter((row) => wanted.has(row.puuid) || wanted.has(riotIdKey(row.name)))
    : rows;
  return found.slice(0, pick.limit);
}

export function getTeammateGroups(
  queue?: number,
  timePeriod?: HomeTimePeriod,
  account?: string,
): TeammateGroup[] {
  return cachedQuery("getTeammateGroups", [queue, timePeriod, account], DEFAULT_TTL_MS, () => {
    const puuids = scopedPuuids(account);
    if (puuids.length === 0) return [];
    return groupTeammates(
      teammateRows(puuids, queue, "friends", timePeriod).map((row) => {
        const name = teammateName(row.game_name, row.tag_line, row.participant_id);
        return { ...row, name, key: teammateKey(row.puuid, name) };
      }),
    );
  });
}

export function getTeammateChampions(
  queue?: number,
  relation: "friends" | "enemies" = "friends",
  timePeriod?: HomeTimePeriod,
  account?: string,
): TeammateChampionStats[] {
  const cacheKey = [queue, relation, timePeriod, account];
  return cachedQuery("getTeammateChampions", cacheKey, DEFAULT_TTL_MS, () => {
    const puuids = scopedPuuids(account);
    if (puuids.length === 0) {
      console.warn("[db] getTeammateChampions empty:", { reason: "no owned accounts" });
      return [];
    }

    const ours = puuids.map(() => "?").join(", ");
    // Our other accounts are not teammates either, whichever one is picked
    const where = [
      "o.is_remake = 0",
      "(o.puuid IS NULL OR o.puuid NOT IN (SELECT puuid FROM summoner))",
    ];
    const params: any[] = [];
    applyQueueFilter(where, params, queue, "o");
    pushTimeFilter(where, params, timePeriod);
    where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`, "o.champion_id > 0");

    return db
      .prepare(`
        WITH our_teams AS (
          SELECT DISTINCT game_id, team_id
          FROM match_participants
          WHERE puuid IN (${ours})
        ),
        scoped_rows AS (
          SELECT o.game_id, o.champion_id, o.win, o.kills, o.deaths, o.assists
          FROM our_teams t
          JOIN match_participants o ON o.game_id = t.game_id
          JOIN games g ON g.game_id = o.game_id
          WHERE ${where.join(" AND ")}
            AND ${relation === "enemies" ? "o.team_id != t.team_id" : "o.team_id = t.team_id"}
        )
        SELECT champion_id,
               COUNT(DISTINCT game_id) AS games,
               SUM(CASE WHEN win = 1 THEN 1 ELSE 0 END) AS wins,
               SUM(kills) AS kills,
               SUM(deaths) AS deaths,
               SUM(assists) AS assists,
               AVG((kills + assists) * 1.0 / MAX(deaths, 1)) AS kda,
               (SELECT COUNT(DISTINCT game_id) FROM scoped_rows) AS totalGames
        FROM scoped_rows
        GROUP BY champion_id
        ORDER BY games DESC, champion_id ASC
      `)
      .all(...puuids, ...params) as TeammateChampionStats[];
  });
}

// Every game we played alongside one teammate, from both sides: our stored
// stats for the row plus the teammate's own line in that game.
export function getTeammateDetail(
  key: string,
  queue?: number,
  relation: "friends" | "enemies" = "friends",
  timePeriod?: HomeTimePeriod,
  account?: string,
): { player: any; matches: any[] } | null {
  const cacheKey = [key, queue, relation, timePeriod, account];
  return cachedQuery("getTeammateDetail", cacheKey, DEFAULT_TTL_MS, () => {
    const puuids = scopedPuuids(account);
    if (puuids.length === 0) return null;

    // Rows are newest-first, so the first hit carries the current name and icon.
    // Older games can be missing puuids; once we know who we're looking at, match
    // those on name too — the same merge the Friends list does.
    const theirs: TeammateRow[] = [];
    let name: string | null = null;
    for (const row of teammateRows(puuids, queue, relation, timePeriod)) {
      const rowName = teammateName(row.game_name, row.tag_line, row.participant_id);
      if (teammateKey(row.puuid, rowName) === key) {
        name ??= rowName;
        theirs.push(row);
      } else if (name != null && row.puuid == null && rowName === name) {
        theirs.push(row);
      }
    }
    if (theirs.length === 0) return null;

    const byGame = new Map(theirs.map((row) => [row.game_id, row]));
    const gameIds = Array.from(byGame.keys());
    const idList = gameIds.map(() => "?").join(", ");

    // Each shared game with its owner's saved row: the same columns the match list shows.
    // An imported game has none.
    const ourMatches = db
      .prepare(`
      SELECT g.game_id, g.queue_id, g.game_creation, g.game_duration, g.is_remake, g.favorite,
             g.puuid, g.game_version,
             ps.champion_id, ps.win, ps.kills, ps.deaths, ps.assists,
             ps.double_kills, ps.triple_kills, ps.quadra_kills, ps.penta_kills,
             ps.total_damage_dealt, ps.total_damage_taken, ps.total_heal, ps.gold_earned,
             ps.score, ps.score_badge, ps.spell1, ps.spell2, ps.cs,
             ps.item0, ps.item1, ps.item2, ps.item3, ps.item4, ps.item5, ps.item6,
             (SELECT mp.vision_score FROM match_participants mp
               WHERE mp.game_id = g.game_id AND mp.puuid = g.puuid) AS vision_score,
             (SELECT GROUP_CONCAT(augment_id, ',')
              FROM (SELECT augment_id FROM game_augments
                    WHERE game_id = g.game_id
                    ORDER BY slot)) as augment_ids,
${GAME_MAX_STATS_SQL}
      FROM games g
      LEFT JOIN player_stats ps ON g.game_id = ps.game_id
      WHERE g.game_id IN (${idList})
      ORDER BY g.game_creation DESC
    `)
      .all(...gameIds) as any[];

    // The teammate's score has to be computed rather than looked up — player_stats
    // only ever scores our own row — so each shared game needs all ten players.
    const scoreRows = groupByGame(
      db
        .prepare(
          `SELECT game_id, ${SCORE_ROW_COLUMNS}, spell1, spell2 FROM match_participants WHERE game_id IN (${idList})`,
        )
        .all(...gameIds) as (ScoreRow & TheirBuild & { game_id: number })[],
    );
    const augmentRows = groupByGame(
      db
        .prepare(
          `SELECT game_id, participant_id, augment_id FROM match_participant_augments
           WHERE game_id IN (${idList}) ORDER BY game_id, participant_id, slot`,
        )
        .all(...gameIds) as { game_id: number; participant_id: number; augment_id: number }[],
    );
    const augmentsOf = (gameId: number, participantId: number) =>
      augmentRows
        .get(gameId)
        ?.filter((a) => a.participant_id === participantId)
        .map((a) => a.augment_id)
        .join(",") || null;

    interface ChampionTotals {
      games: number;
      wins: number;
      kills: number;
      deaths: number;
      assists: number;
    }

    const matches: any[] = [];
    const champions = new Map<number, ChampionTotals>();
    const first = theirs[0];
    const player = {
      key,
      name: name ?? key,
      puuid: first.puuid,
      profileIcon: first.profile_icon,
      games: 0,
      wins: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      champions: [] as ({ champion_id: number } & ChampionTotals)[],
      lastPlayed: first.ended_at,
      lastGameId: first.game_id,
    };

    for (let row of ourMatches) {
      const friend = byGame.get(row.game_id);
      if (!friend) continue;
      const gameRows = scoreRows.get(row.game_id) ?? [];
      const scores = computeMatchScores(scoreInputsFromRows(gameRows), getChampionData());

      // "Our" row is the account of ours on the right side of the game, the owner first. The
      // owner's saved row describes only the owner.
      const theirTeam = gameRows.find((p) => p.participant_id === friend.participant_id)?.team_id;
      const onOurSide = gameRows.filter(
        (p) =>
          p.puuid != null &&
          puuids.includes(p.puuid) &&
          (p.team_id === theirTeam) === (relation === "friends"),
      );
      const us = onOurSide.find((p) => p.puuid === row.puuid) ?? onOurSide[0];
      if (!us) continue;
      if (us.puuid !== row.puuid || row.champion_id == null) {
        const own: TheirBuild = {};
        for (const column of THEIR_COLUMNS) own[column] = us[column] ?? null;
        row = {
          ...row,
          ...own,
          // Opening the row reads the match as this account
          puuid: us.puuid,
          champion_id: us.champion_id,
          win: us.win,
          kills: us.kills,
          deaths: us.deaths,
          assists: us.assists,
          total_damage_dealt: us.total_damage_dealt,
          total_damage_taken: us.total_damage_taken,
          total_heal: us.total_heal,
          augment_ids: augmentsOf(row.game_id, us.participant_id),
          score: scores.get(us.participant_id)?.score ?? null,
          score_badge: scores.get(us.participant_id)?.badge ?? null,
        };
      }

      if (player.profileIcon == null) player.profileIcon = friend.profile_icon;

      player.games++;
      if (friend.win) player.wins++;
      player.kills += friend.kills;
      player.deaths += friend.deaths;
      player.assists += friend.assists;

      if (!champions.has(friend.champion_id)) {
        champions.set(friend.champion_id, { games: 0, wins: 0, kills: 0, deaths: 0, assists: 0 });
      }
      const champ = champions.get(friend.champion_id)!;
      champ.games++;
      if (friend.win) champ.wins++;
      champ.kills += friend.kills;
      champ.deaths += friend.deaths;
      champ.assists += friend.assists;

      const friendScore = scores.get(friend.participant_id);
      const friendStats = gameRows.find((p) => p.participant_id === friend.participant_id);

      const build: TheirBuild = {};
      for (const column of THEIR_COLUMNS) build[column] = friendStats?.[column] ?? null;
      const base = {
        ...row,
        friend: {
          champion_id: friend.champion_id,
          win: friend.win,
          kills: friend.kills,
          deaths: friend.deaths,
          assists: friend.assists,
          total_damage_dealt: friendStats?.total_damage_dealt ?? 0,
          total_damage_taken: friendStats?.total_damage_taken ?? 0,
          total_heal: friendStats?.total_heal ?? 0,
          score: friendScore?.score ?? null,
          score_badge: friendScore?.badge ?? null,
          ...build,
        },
      };
      if (relation === "enemies") {
        const enemy = base.friend;
        const ourBuild: TheirBuild = {};
        for (const column of THEIR_COLUMNS) ourBuild[column] = row[column] ?? null;
        base.friend = {
          ...ourBuild,
          champion_id: row.champion_id,
          win: row.win,
          kills: row.kills,
          deaths: row.deaths,
          assists: row.assists,
          total_damage_dealt: row.total_damage_dealt,
          total_damage_taken: row.total_damage_taken,
          total_heal: row.total_heal,
          score: row.score,
          score_badge: row.score_badge,
        };
        base.champion_id = enemy.champion_id;
        // The row is theirs here, so the build, multikills and farm must be too
        Object.assign(base, build);
        base.augment_ids = augmentsOf(row.game_id, friend.participant_id);
        base.win = enemy.win;
        base.kills = enemy.kills;
        base.deaths = enemy.deaths;
        base.assists = enemy.assists;
        base.total_damage_dealt = enemy.total_damage_dealt;
        base.total_damage_taken = enemy.total_damage_taken;
        base.total_heal = enemy.total_heal;
        base.score = enemy.score;
        base.score_badge = enemy.score_badge;
      }
      matches.push(base);
    }

    if (player.games === 0) return null;
    player.champions = Array.from(champions.entries())
      .map(([champion_id, totals]) => ({ champion_id, ...totals }))
      .sort((a, b) => b.games - a.games);

    return { player, matches };
  });
}
