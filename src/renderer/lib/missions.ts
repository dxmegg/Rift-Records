import type { RecapGame } from "../../shared/api";
import { longestWinStreak } from "./recap.ts";

type Game = Pick<
  RecapGame,
  | "puuid"
  | "game_creation"
  | "champion_id"
  | "win"
  | "kills"
  | "deaths"
  | "assists"
  | "damage"
  | "score"
>;

interface MissionKind {
  key: string;
  // What one week counts to; the games come oldest first
  measure: (games: Game[]) => number;
  text: (target: string) => string;
  least: number;
  step: number;
}

const count = (games: Game[], test: (game: Game) => boolean) => games.filter(test).length;
const total = (games: Game[], pick: (game: Game) => number) =>
  games.reduce((sum, game) => sum + pick(game), 0);

const GOOD_RATING = 70;
const GOOD_KDA = 3;

const KINDS: MissionKind[] = [
  {
    key: "wins",
    measure: (g) => count(g, (x) => x.win === 1),
    text: (n) => `Win ${n} games`,
    least: 3,
    step: 1,
  },
  {
    key: "champions",
    measure: (g) => new Set(g.map((x) => x.champion_id)).size,
    text: (n) => `Play ${n} different champions`,
    least: 3,
    step: 1,
  },
  {
    key: "assists",
    measure: (g) => total(g, (x) => x.assists),
    text: (n) => `Get ${n} assists`,
    least: 50,
    step: 10,
  },
  {
    key: "rating",
    measure: (g) => count(g, (x) => (x.score ?? 0) >= GOOD_RATING),
    text: (n) => `Finish ${n} games rated ${GOOD_RATING} or higher`,
    least: 2,
    step: 1,
  },
  {
    key: "games",
    measure: (g) => g.length,
    text: (n) => `Play ${n} games`,
    least: 5,
    step: 1,
  },
  {
    key: "streak",
    measure: (g) => longestWinStreak(g).length,
    text: (n) => `Win ${n} games in a row`,
    least: 2,
    step: 1,
  },
  {
    key: "damage",
    measure: (g) => total(g, (x) => x.damage),
    text: (n) => `Deal ${n} damage to champions`,
    least: 50_000,
    step: 10_000,
  },
  {
    key: "kda",
    measure: (g) => count(g, (x) => (x.kills + x.assists) / Math.max(1, x.deaths) >= GOOD_KDA),
    text: (n) => `Finish ${n} games with a KDA of ${GOOD_KDA} or more`,
    least: 2,
    step: 1,
  },
];

const SHOWN = 4;
// The goal is the average of this many earlier weeks with games
const PAST_WEEKS = 4;

// Midnight on Monday, in the player's own time zone
export function weekStart(ms: number): number {
  const date = new Date(ms);
  const sinceMonday = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - sinceMonday).getTime();
}

// This week's missions. The goals come only from earlier weeks, so they stay put until Monday.
export function weeklyMissions(games: Game[], now: number, format: (n: number) => string = String) {
  const monday = weekStart(now);
  const weeks = new Map<number, Game[]>();
  for (const game of [...games].sort((a, b) => a.game_creation - b.game_creation)) {
    const week = weekStart(game.game_creation);
    const list = weeks.get(week);
    if (list) list.push(game);
    else weeks.set(week, [game]);
  }
  const current = weeks.get(monday) ?? [];
  const past = [...weeks]
    .filter(([week]) => week < monday)
    .sort((a, b) => b[0] - a[0])
    .slice(0, PAST_WEEKS)
    .map(([, list]) => list);

  // Whole weeks since a fixed Monday, free of daylight saving
  const day = new Date(monday);
  const week = Math.floor(
    (Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86_400_000 - 4) / 7,
  );
  return Array.from({ length: SHOWN }, (_, i) => {
    const kind = KINDS[(week * 3 + i) % KINDS.length];
    const usual = past.length
      ? past.reduce((sum, list) => sum + kind.measure(list), 0) / past.length
      : 0;
    const target = Math.max(kind.least, Math.round(usual / kind.step) * kind.step);
    const value = kind.measure(current);
    return { key: kind.key, text: kind.text(format(target)), value, target, done: value >= target };
  });
}
