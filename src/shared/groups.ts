// Which teammates keep showing up together. No imports, so a script can test this.

export interface TeammateGameRow {
  game_id: number;
  team_id: number;
  game_creation: number;
  key: string;
  name: string;
  win: number;
  kills: number;
  deaths: number;
  assists: number;
}

export interface TeammateGroup {
  id: string;
  names: string[];
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  lastPlayed: number;
}

// A teammate met this often is no longer a random one
const MIN_GAMES = 2;

// The regulars on your team in each game, by the id of their group
function regularTeams<T extends Pick<TeammateGameRow, "game_id" | "team_id" | "key">>(rows: T[]) {
  const met = new Map<string, number>();
  const games = new Map<string, T[]>();
  for (const row of rows) {
    met.set(row.key, (met.get(row.key) ?? 0) + 1);
    const side = `${row.game_id}:${row.team_id}`;
    games.set(side, [...(games.get(side) ?? []), row]);
  }
  return [...games.values()].flatMap((team) => {
    const regulars = team
      .filter((row) => (met.get(row.key) ?? 0) >= MIN_GAMES)
      .sort((a, b) => a.key.localeCompare(b.key));
    return regulars.length < 2 ? [] : [{ id: regulars.map((row) => row.key).join("|"), regulars }];
  });
}

// The members' rows of every game one group played, in the order of `rows`
export const groupGames = <T extends Pick<TeammateGameRow, "game_id" | "team_id" | "key">>(
  rows: T[],
  id: string,
): T[][] => regularTeams(rows).flatMap((team) => (team.id === id ? [team.regulars] : []));

// A group is the set of regulars on your team in one game; it counts once it repeats
export function groupTeammates(rows: TeammateGameRow[]): TeammateGroup[] {
  const groups = new Map<string, TeammateGroup>();
  for (const { id, regulars } of regularTeams(rows)) {
    const group = groups.get(id) ?? {
      id,
      names: [],
      games: 0,
      wins: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      lastPlayed: 0,
    };
    group.games++;
    group.wins += regulars[0].win;
    for (const r of regulars) {
      group.kills += r.kills;
      group.deaths += r.deaths;
      group.assists += r.assists;
    }
    if (regulars[0].game_creation > group.lastPlayed) {
      group.lastPlayed = regulars[0].game_creation;
      group.names = regulars.map((r) => r.name);
    }
    groups.set(id, group);
  }
  return [...groups.values()].filter((g) => g.games >= MIN_GAMES).sort((a, b) => b.games - a.games);
}
