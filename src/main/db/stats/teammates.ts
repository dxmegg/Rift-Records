import { db } from "../../db";
import type { FriendImpact, GroupDetail, HomeTimePeriod, ImpactSide } from "../../../shared/api";
import { groupGames } from "../../../shared/groups";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
import { applyQueueFilter, pushTimeFilter, EXCLUDED_STATS_SQL } from "../filters";
import { scopedPuuids, teammateKey, teammateName, teammateRows } from "./friends";

interface OwnGame {
  game_id: number;
  team_id: number;
  puuid: string;
  participant_id: number;
  champion_id: number;
  win: number;
  kills: number;
  deaths: number;
  assists: number;
}

// Prefer the owner among accounts on the friend's or group's side.
function ownGames(
  puuids: string[],
  teams: ReadonlyMap<number, { team_id: number }>,
  queue?: number,
  timePeriod?: HomeTimePeriod,
): Map<number, OwnGame> {
  const where = ["o.is_remake = 0", `o.puuid IN (${puuids.map(() => "?").join(", ")})`];
  const params: (string | number)[] = [...puuids];
  applyQueueFilter(where, params, queue, "o");
  pushTimeFilter(where, params, timePeriod);
  where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);
  const rows = db
    .prepare(
      `SELECT o.game_id, o.team_id, o.puuid, o.participant_id, o.champion_id, o.win, o.kills, o.deaths, o.assists
       FROM match_participants o JOIN games g ON g.game_id = o.game_id
       WHERE ${where.join(" AND ")}
       ORDER BY o.puuid IS g.puuid
       LIMIT 200000`,
    )
    .all(...params) as OwnGame[];
  // Later rows win, so the owner's stays
  const games = new Map<number, OwnGame>();
  for (const row of rows) {
    const team = teams.get(row.game_id);
    if (!team || team.team_id === row.team_id) games.set(row.game_id, row);
  }
  return games;
}

const emptySide = (): ImpactSide => ({ games: 0, wins: 0, kills: 0, deaths: 0, assists: 0 });

// Your games with one friend on your team against all your other games of the same scope
export function getFriendImpact(
  key: string,
  queue?: number,
  timePeriod?: HomeTimePeriod,
  account?: string,
): FriendImpact {
  return cachedQuery("getFriendImpact", [key, queue, timePeriod, account], DEFAULT_TTL_MS, () => {
    const result: FriendImpact = {
      together: emptySide(),
      apart: emptySide(),
      kills: { games: 0, yours: 0, theyHelped: 0, theirs: 0, youHelped: 0 },
    };
    const puuids = scopedPuuids(account);
    if (puuids.length === 0) return result;
    const theirs = new Map<number, { team_id: number; participant_id: number }>();
    // Older games can miss a puuid; those go by name, as on the rest of the page
    let name: string | null = null;
    for (const row of teammateRows(puuids, queue, "friends", timePeriod)) {
      const rowName = teammateName(row.game_name, row.tag_line, row.participant_id);
      const same = teammateKey(row.puuid, rowName) === key;
      if (same) name ??= rowName;
      if (same || (row.puuid == null && rowName === name)) theirs.set(row.game_id, row);
    }
    const shared: [number, number, number][] = [];
    for (const game of ownGames(puuids, theirs, queue, timePeriod).values()) {
      const friend = theirs.get(game.game_id)?.participant_id;
      if (friend !== undefined) shared.push([game.game_id, game.participant_id, friend]);
      const side = friend !== undefined ? result.together : result.apart;
      side.games++;
      side.wins += game.win;
      side.kills += game.kills;
      side.deaths += game.deaths;
      side.assists += game.assists;
    }
    const helped = (participant: string) =>
      `EXISTS (SELECT 1 FROM json_each(e.assisting_participant_ids) a WHERE a.value = ${participant})`;
    const kills = db
      .prepare(
        `WITH shared AS MATERIALIZED (
           SELECT json_extract(value, '$[0]') AS game_id, json_extract(value, '$[1]') AS me,
                  json_extract(value, '$[2]') AS friend
           FROM json_each(?)
         )
         SELECT COUNT(DISTINCT e.game_id) AS games,
                SUM(e.killer_id = s.me) AS yours,
                SUM(e.killer_id = s.me AND ${helped("s.friend")}) AS theyHelped,
                SUM(e.killer_id = s.friend) AS theirs,
                SUM(e.killer_id = s.friend AND ${helped("s.me")}) AS youHelped
         FROM shared s CROSS JOIN match_timeline_events e ON e.game_id = s.game_id
         WHERE e.event_type = 'CHAMPION_KILL'
         LIMIT 1`,
      )
      .get(JSON.stringify(shared)) as Record<keyof FriendImpact["kills"], number | null>;
    result.kills = {
      games: kills.games ?? 0,
      yours: kills.yours ?? 0,
      theyHelped: kills.theyHelped ?? 0,
      theirs: kills.theirs ?? 0,
      youHelped: kills.youHelped ?? 0,
    };
    return result;
  });
}

// One group from the Friends list: its games newest first, and what each member played in them
export function getTeammateGroup(
  id: string,
  queue?: number,
  timePeriod?: HomeTimePeriod,
  account?: string,
): GroupDetail | null {
  return cachedQuery("getTeammateGroup", [id, queue, timePeriod, account], DEFAULT_TTL_MS, () => {
    const puuids = scopedPuuids(account);
    if (puuids.length === 0) return null;
    const games = groupGames(
      teammateRows(puuids, queue, "friends", timePeriod).map((row) => {
        const name = teammateName(row.game_name, row.tag_line, row.participant_id);
        return { ...row, name, key: teammateKey(row.puuid, name) };
      }),
      id,
    );
    if (games.length === 0) return null;

    type Played = Pick<OwnGame, "champion_id" | "win" | "kills" | "deaths" | "assists">;
    const member = (key: string | null, name: string, rows: Played[]) => {
      const sum = (pick: (row: Played) => number) => rows.reduce((n, row) => n + pick(row), 0);
      const champions = new Map<number, { championId: number; games: number; wins: number }>();
      for (const row of rows) {
        const champion = champions.get(row.champion_id) ?? {
          championId: row.champion_id,
          games: 0,
          wins: 0,
        };
        champion.games++;
        champion.wins += row.win;
        champions.set(row.champion_id, champion);
      }
      return {
        key,
        name,
        kills: sum((r) => r.kills),
        deaths: sum((r) => r.deaths),
        assists: sum((r) => r.assists),
        champions: [...champions.values()].sort((a, b) => b.games - a.games || b.wins - a.wins),
      };
    };
    const teams = new Map(games.map(([first]) => [first.game_id, first]));
    const own = ownGames(puuids, teams, queue, timePeriod);
    return {
      members: [
        member(
          null,
          "You",
          games.flatMap((team) => own.get(team[0].game_id) ?? []),
        ),
        // The newest game carries the current names
        ...games[0].map((player) =>
          member(
            player.key,
            player.name,
            games.flatMap((team) => team.find((row) => row.key === player.key) ?? []),
          ),
        ),
      ],
      games: games.map((team) => ({
        game_id: team[0].game_id,
        account: own.get(team[0].game_id)?.puuid,
        game_creation: team[0].game_creation,
        win: team[0].win,
        champions: [own.get(team[0].game_id), ...team].flatMap((row) => row?.champion_id ?? []),
      })),
    };
  });
}
