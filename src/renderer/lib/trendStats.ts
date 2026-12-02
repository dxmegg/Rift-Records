// Pure aggregations behind the Trends page; checked by scripts/check-trend-stats.mjs
import type { TrendsDay } from "../../shared/api";

export type TimelineGame = {
  owner: string;
  time: number;
  duration: number;
  win: number;
};

export type Split = { label: string; games: number; wins: number };

// A break longer than this starts a new sitting, as the recent sessions list does
const SESSION_GAP_MS = 2 * 60 * 60 * 1000;
const SESSION_SLOTS = [
  "1st game",
  "2nd game",
  "3rd game",
  "4th–5th game",
  "6th–10th game",
  "11th and later",
];
const LENGTHS = ["Under 15 min", "15–20 min", "20–25 min", "25+ min"];

const empty = (labels: string[]): Split[] => labels.map((label) => ({ label, games: 0, wins: 0 }));

function add(split: Split, win: number) {
  split.games++;
  split.wins += win;
}

// Each account's games in the order they were played
function perOwner(games: TimelineGame[]): TimelineGame[][] {
  const owners = new Map<string, TimelineGame[]>();
  for (const game of games) {
    const list = owners.get(game.owner) ?? [];
    list.push(game);
    owners.set(game.owner, list);
  }
  return [...owners.values()].map((list) => list.sort((a, b) => a.time - b.time));
}

export function sessionEffects(games: TimelineGame[]) {
  const slots = empty(SESSION_SLOTS);
  const after = empty(["After a win", "After a loss"]);
  for (const list of perOwner(games)) {
    let position = 0;
    let previous: TimelineGame | null = null;
    for (const game of list) {
      const sameSitting = previous != null && game.time - previous.time <= SESSION_GAP_MS;
      position = sameSitting ? position + 1 : 1;
      const slot = position <= 3 ? position - 1 : position <= 5 ? 3 : position <= 10 ? 4 : 5;
      add(slots[slot], game.win);
      // Only within a sitting: yesterday's loss is not what tilts today's game
      if (sameSitting) add(after[previous!.win ? 0 : 1], game.win);
      previous = game;
    }
  }
  return { slots, after };
}

export function byLength(games: TimelineGame[]): Split[] {
  const splits = empty(LENGTHS);
  for (const game of games) {
    add(splits[Math.max(0, Math.min(3, Math.floor(game.duration / 300) - 2))], game.win);
  }
  return splits;
}

// The group that sits furthest from the average on each side, ignoring thin samples
export function standouts(splits: Split[], average: number, minGames: number) {
  const rated = splits
    .filter((s) => s.games >= minGames)
    .map((s) => ({ ...s, delta: (s.wins / s.games) * 100 - average }))
    .sort((a, b) => b.delta - a.delta);
  return {
    best: rated.length && rated[0].delta > 0 ? rated[0] : null,
    worst: rated.length && rated[rated.length - 1].delta < 0 ? rated[rated.length - 1] : null,
  };
}

// Win rate of the last `size` games after every game; starts once there are that many
export function rollingWinRate(games: TimelineGame[], size: number) {
  const ordered = [...games].sort((a, b) => a.time - b.time);
  const points: { time: number; rate: number }[] = [];
  let wins = 0;
  ordered.forEach((game, index) => {
    wins += game.win;
    if (index >= size) wins -= ordered[index - size].win;
    if (index >= size - 1) points.push({ time: game.time, rate: (wins / size) * 100 });
  });
  return points;
}

// Fewer games than this are shown faded and never picked as best or worst
export const MIN_GAMES = 3;

export type Grade = { color: string; glow: boolean; label: string };

// Each step: the lowest value it covers, its colour and its name; highest first
type Steps = [number, string, string][];
const gradeOf = (value: number, steps: Steps, glowFrom: number): Grade => {
  const [, color, label] = steps.find(([from]) => value >= from) ?? steps[steps.length - 1];
  return { color: `var(${color})`, glow: value >= glowFrom, label };
};

const WIN_RATE: Steps = [
  [75, "--theme-gold", "golden"],
  [65, "--theme-sky", "very high"],
  [53.5, "--theme-win", "high"],
  [46.6, "--theme-blue", "even"],
  [37, "--theme-orange", "low"],
  [30, "--theme-orange-dark", "very low"],
  [13, "--theme-loss", "poor"],
  [0, "--theme-text", "awful"],
];
const SCORE: Steps = [
  [9, "--theme-gold", "outstanding"],
  [7.6, "--theme-sky", "great"],
  [6.5, "--theme-win", "good"],
  [5, "--theme-blue", "average"],
  [3.7, "--theme-orange", "weak"],
  [3, "--theme-orange-dark", "poor"],
  [2.5, "--theme-brown", "bad"],
  [0, "--theme-text", "awful"],
];
// Cut points follow the spread of KDA over the saved Mayhem games (median about 3.15)
const KDA: Steps = [
  [13, "--theme-gold", "perfect"],
  [8, "--theme-gold", "outstanding"],
  [6, "--theme-sky", "excellent"],
  [4.7, "--theme-teal", "amazing"],
  [3.75, "--theme-win", "great"],
  [3.15, "--theme-blue", "good"],
  [2.65, "--theme-orange", "mid"],
  [2.2, "--theme-orange-dark", "mediocre"],
  [1.55, "--theme-brown", "bad"],
  [0, "--theme-text", "tragic"],
];

export const winRateGrade = (rate: number) => gradeOf(rate, WIN_RATE, 90);
export const scoreGrade = (score: number) => gradeOf(score, SCORE, 10);
export const kdaGrade = (kda: number) => gradeOf(kda, KDA, 13);
// One colour scale for every win rate
export const winRateScale = (rate: number) => winRateGrade(rate).color;

export type Period = {
  start: Date;
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  scoreSum: number;
  scored: number;
};

// Day strings are local YYYY-MM-DD; building from parts keeps them on the local day
export type PeriodUnit = "day" | "week" | "month";

function periodStart(day: string, unit: PeriodUnit): Date {
  const [year, month, date] = day.split("-").map(Number);
  if (unit === "month") return new Date(year, month - 1, 1);
  if (unit === "day") return new Date(year, month - 1, date);
  const monday = new Date(year, month - 1, date);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

// Only periods that were played, oldest first, so a break never leaves a gap in a chart
export function buildPeriods(daily: TrendsDay[], unit: PeriodUnit): Period[] {
  const periods = new Map<number, Period>();
  for (const row of [...daily].sort((a, b) => a.day.localeCompare(b.day))) {
    if (row.games === 0) continue;
    const start = periodStart(row.day, unit);
    const period = periods.get(start.getTime()) ?? {
      start,
      games: 0,
      wins: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      scoreSum: 0,
      scored: 0,
    };
    period.games += row.games;
    period.wins += row.wins;
    period.kills += row.kills;
    period.deaths += row.deaths;
    period.assists += row.assists;
    period.scoreSum += row.score_sum ?? 0;
    period.scored += row.scored_games;
    periods.set(start.getTime(), period);
  }
  return [...periods.values()];
}
