import type { RecapGame } from "../../shared/api";

export type RecapUnit = "month" | "year";

export interface RecapTotals {
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  seconds: number;
  pentakills: number;
  // Null when no game of the period has a rating
  rating: number | null;
}

// Single-game marks a period can beat; "ties do not count" as on Personal Best
const RECORDS = [
  { key: "kills", label: "Most kills" },
  { key: "assists", label: "Most assists" },
  { key: "damage", label: "Most damage" },
  { key: "taken", label: "Most damage taken" },
  { key: "heal", label: "Most healing" },
  { key: "gold", label: "Most gold" },
  { key: "score", label: "Highest rating" },
] as const;

export interface RecapRecord {
  key: (typeof RECORDS)[number]["key"];
  label: string;
  value: number;
  before: number;
  game: RecapGame;
}

// "2026-12" or "2026", in the player's own time zone
export function periodKey(time: number, unit: RecapUnit): string {
  const date = new Date(time);
  const year = String(date.getFullYear());
  return unit === "year" ? year : `${year}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

// The calendar period before this one, with or without games
export function previousKey(key: string): string {
  const [year, month] = key.split("-").map(Number);
  if (month === undefined) return String(year - 1);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
}

// Periods with at least one game, newest first
export const recapPeriods = (games: RecapGame[], unit: RecapUnit): string[] =>
  [...new Set(games.map((game) => periodKey(game.game_creation, unit)))].sort().reverse();

export function recapTotals(games: RecapGame[]): RecapTotals {
  const sum = (pick: (game: RecapGame) => number) =>
    games.reduce((total, game) => total + pick(game), 0);
  const rated = games.filter((game) => game.score != null);
  return {
    games: games.length,
    wins: sum((g) => g.win),
    kills: sum((g) => g.kills),
    deaths: sum((g) => g.deaths),
    assists: sum((g) => g.assists),
    seconds: sum((g) => g.game_duration),
    pentakills: sum((g) => g.penta_kills),
    rating: rated.length
      ? rated.reduce((total, game) => total + (game.score ?? 0), 0) / rated.length
      : null,
  };
}

// The longest run of wins, each account on its own: two accounts' wins in a row are no streak
export function longestWinStreak<T extends Pick<RecapGame, "puuid" | "win">>(games: T[]): T[] {
  const runs = new Map<string, T[]>();
  let best: T[] = [];
  for (const game of games) {
    const run = game.win ? [...(runs.get(game.puuid) ?? []), game] : [];
    runs.set(game.puuid, run);
    if (run.length > best.length) best = run;
  }
  return best;
}

export const MIN_DAY_GAMES = 3;

// The day with the most wins over losses; more games decide a tie
export function bestDay(games: RecapGame[]): { time: number; games: number; wins: number } | null {
  const days = new Map<string, { time: number; games: number; wins: number }>();
  for (const game of games) {
    const key = new Date(game.game_creation).toDateString();
    const day = days.get(key) ?? { time: game.game_creation, games: 0, wins: 0 };
    day.games++;
    day.wins += game.win;
    days.set(key, day);
  }
  const lead = (day: { games: number; wins: number }) => day.wins * 2 - day.games;
  return (
    [...days.values()]
      .filter((day) => day.games >= MIN_DAY_GAMES && lead(day) > 0)
      .sort((a, b) => lead(b) - lead(a) || b.games - a.games)[0] ?? null
  );
}

// Everything the page shows for one period. `games` are all saved games of the scope.
export function buildRecap(games: RecapGame[], key: string, unit: RecapUnit) {
  const sorted = [...games].sort(
    (a, b) => a.game_creation - b.game_creation || a.game_id - b.game_id,
  );
  const inPeriod = sorted.filter((game) => periodKey(game.game_creation, unit) === key);
  const earlier = sorted.filter((game) => periodKey(game.game_creation, unit) < key);
  const before = previousKey(key);
  const previous = earlier.filter((game) => periodKey(game.game_creation, unit) === before);

  const champions = new Map<number, RecapGame[]>();
  for (const game of inPeriod)
    champions.set(game.champion_id, [...(champions.get(game.champion_id) ?? []), game]);

  // One bar per day of the month or month of the year, empty ones included
  const [year, month] = key.split("-").map(Number);
  const length = unit === "year" ? 12 : new Date(year, month, 0).getDate();
  const bars = Array.from({ length }, (_, index) => ({ label: index + 1, wins: 0, losses: 0 }));
  for (const game of inPeriod) {
    const date = new Date(game.game_creation);
    const bar = bars[unit === "year" ? date.getMonth() : date.getDate() - 1];
    if (game.win) bar.wins++;
    else bar.losses++;
  }

  // The earliest game keeps a tied mark; the first saved games beat nothing
  const top = (list: RecapGame[], record: (typeof RECORDS)[number]["key"]) =>
    list.reduce<RecapGame | null>((best, game) => {
      const value = game[record];
      return value != null && (best === null || value > (best[record] ?? 0)) ? game : best;
    }, null);
  const records = RECORDS.flatMap(({ key: record, label }): RecapRecord[] => {
    const game = top(inPeriod, record);
    const old = top(earlier, record)?.[record];
    const value = game?.[record];
    return game && value != null && old != null && value > old
      ? [{ key: record, label, value, before: old, game }]
      : [];
  });

  return {
    totals: recapTotals(inPeriod),
    previous: previous.length ? recapTotals(previous) : null,
    champions: [...champions.entries()]
      .map(([championId, list]) => ({ championId, ...recapTotals(list) }))
      .sort((a, b) => b.games - a.games || b.wins - a.wins)
      .slice(0, 5),
    championCount: champions.size,
    bars,
    bestGame: top(inPeriod, "score"),
    winStreak: longestWinStreak(inPeriod),
    bestDay: bestDay(inPeriod),
    records,
    // Saved games may start in the middle of the period
    firstSaved: earlier.length === 0 ? (inPeriod[0]?.game_creation ?? null) : null,
  };
}
