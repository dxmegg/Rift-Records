// Pure aggregations behind the Trends page; checked by scripts/check-trend-stats.mjs
import type { TrendsAugments, TrendsData, TrendsDay, TrendsRange } from "../../shared/api";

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

export type Sitting = { start: number; end: number; games: number; wins: number };

// Every sitting of the period with its totals; the end is the last game's finish
export function sittings(games: TimelineGame[]): Sitting[] {
  const list: Sitting[] = [];
  for (const owned of perOwner(games)) {
    let current: Sitting | null = null;
    let lastStart = 0;
    for (const game of owned) {
      if (!current || game.time - lastStart > SESSION_GAP_MS) {
        current = { start: game.time, end: game.time, games: 0, wins: 0 };
        list.push(current);
      }
      current.games++;
      current.wins += game.win;
      current.end = game.time + game.duration * 1000;
      lastStart = game.time;
    }
  }
  return list.sort((a, b) => a.start - b.start);
}

// Count, games per sitting, the best one (by win rate, from MIN_GAMES games) and the longest
export function sittingSummary(games: TimelineGame[]) {
  const list = sittings(games);
  const rateOf = (s: Sitting) => s.wins / s.games;
  let best: Sitting | null = null;
  let longest: Sitting | null = null;
  for (const s of list) {
    if (
      s.games >= MIN_GAMES &&
      (!best || rateOf(s) > rateOf(best) || (rateOf(s) === rateOf(best) && s.games > best.games))
    )
      best = s;
    if (
      !longest ||
      s.games > longest.games ||
      (s.games === longest.games && s.end - s.start > longest.end - longest.start)
    )
      longest = s;
  }
  return {
    count: list.length,
    gamesPerSitting: list.length ? games.length / list.length : 0,
    best,
    longest,
  };
}

export function byLength(games: TimelineGame[]): Split[] {
  const splits = empty(LENGTHS);
  for (const game of games) {
    add(splits[Math.max(0, Math.min(3, Math.floor(game.duration / 300) - 2))], game.win);
  }
  return splits;
}

// After a streak of two, or of three or more, in the same sitting; the next game's result counts
export function streakEffects(games: TimelineGame[]) {
  const splits = empty(["After 2 wins", "After 3+ wins", "After 2 losses", "After 3+ losses"]);
  for (const list of perOwner(games)) {
    let run = 0;
    let previous: TimelineGame | null = null;
    for (const game of list) {
      const sameSitting = previous != null && game.time - previous.time <= SESSION_GAP_MS;
      if (previous != null && sameSitting && run >= 2) {
        add(splits[(previous.win ? 0 : 2) + (run >= 3 ? 1 : 0)], game.win);
      }
      run = previous != null && sameSitting && previous.win === game.win ? run + 1 : 1;
      previous = game;
    }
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

// ---- Augments tab ----

export const pickRate = (picks: number, games: number) => (games > 0 ? (picks / games) * 100 : 0);

// Picks an augment needs before its win rate is ranked; a short range has fewer picks to go on
export const MIN_AUGMENT_PICKS: Record<TrendsRange, number> = {
  "7d": 4,
  "14d": 5,
  "30d": 6,
  "90d": 8,
  "180d": 10,
  "1y": 10,
  all: 10,
};
// A rise or fall of a pick rate needs this many picks in one of the two periods
const MIN_MOVE_PICKS = 5;

export type AugmentFigure = TrendsAugments["rows"][number] & {
  rate: number;
  previousRate: number | null;
  change: number | null;
};

// Pick rate = picks / games of the period; the change is in points against the period before
export function augmentFigures(data: TrendsAugments): AugmentFigure[] {
  const { games, previousGames } = data;
  return data.rows.map((row) => {
    const rate = pickRate(row.picks, games);
    const previousRate = previousGames ? pickRate(row.previousPicks, previousGames) : null;
    return {
      ...row,
      rate,
      previousRate,
      change: previousRate == null ? null : rate - previousRate,
    };
  });
}

export const mostPicked = (figures: AugmentFigure[], count: number) =>
  figures
    .filter((f) => f.picks > 0)
    .sort((a, b) => b.picks - a.picks || a.augmentId - b.augmentId)
    .slice(0, count);

export const bestWinRate = (figures: AugmentFigure[], range: TrendsRange, count: number) =>
  figures
    .filter((f) => f.picks >= MIN_AUGMENT_PICKS[range])
    .sort((a, b) => b.wins / b.picks - a.wins / a.picks || b.picks - a.picks)
    .slice(0, count);

export function risingFading(figures: AugmentFigure[], count: number) {
  const moved = figures.filter(
    (f) => f.change != null && Math.max(f.picks, f.previousPicks) >= MIN_MOVE_PICKS,
  );
  const change = (f: AugmentFigure) => f.change ?? 0;
  return {
    rising: moved
      .filter((f) => change(f) > 0)
      .sort((a, b) => change(b) - change(a))
      .slice(0, count),
    fading: moved
      .filter((f) => change(f) < 0)
      .sort((a, b) => change(a) - change(b))
      .slice(0, count),
  };
}

// A year or everything has no useful period before, so Rising and fading compares the last 30 days
export const comparesRecent = (range: TrendsRange) => range === "1y" || range === "all";

// The last 30 days of the range as the figures, the rest of the range as the period before
export function recentFigures(data: TrendsAugments): AugmentFigure[] {
  const restGames = data.games - data.recentGames;
  return data.rows.map((row) => {
    const previousPicks = row.picks - row.recentPicks;
    const rate = pickRate(row.recentPicks, data.recentGames);
    const previousRate = data.recentGames && restGames ? pickRate(previousPicks, restGames) : null;
    return {
      ...row,
      picks: row.recentPicks,
      wins: row.recentWins,
      previousPicks,
      previousWins: row.wins - row.recentWins,
      rate,
      previousRate,
      change: previousRate == null ? null : rate - previousRate,
    };
  });
}

// Augment pairs with enough games, best win rate first
export const bestCombos = (combos: TrendsAugments["combos"], range: TrendsRange, count: number) =>
  combos
    .filter((c) => c.games >= MIN_AUGMENT_PICKS[range])
    .sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games)
    .slice(0, count);

export const RARITY_GROUPS = ["Silver", "Gold", "Prismatic", "Other"] as const;
export type RarityGroup = (typeof RARITY_GROUPS)[number];

// Event choices and augments the data does not know are "Other"
export function rarityGroup(rarity: string | undefined): RarityGroup {
  if (rarity === "kSilver") return "Silver";
  if (rarity === "kGold") return "Gold";
  if (rarity === "kPrismatic") return "Prismatic";
  return "Other";
}

// Picks and wins per rarity in the range and in the period before
export function rarityRates(figures: AugmentFigure[], groupOf: (augmentId: number) => RarityGroup) {
  const rates = Object.fromEntries(
    RARITY_GROUPS.map((g) => [g, { picks: 0, wins: 0, previousPicks: 0, previousWins: 0 }]),
  ) as Record<
    RarityGroup,
    { picks: number; wins: number; previousPicks: number; previousWins: number }
  >;
  for (const f of figures) {
    const r = rates[groupOf(f.augmentId)];
    r.picks += f.picks;
    r.wins += f.wins;
    r.previousPicks += f.previousPicks;
    r.previousWins += f.previousWins;
  }
  return rates;
}

// Picks per rarity in each period of the unit, oldest first
export function rarityMix(
  daily: TrendsAugments["daily"],
  groupOf: (augmentId: number) => RarityGroup,
  unit: PeriodUnit,
) {
  const periods = new Map<number, { start: Date; picks: Record<RarityGroup, number> }>();
  for (const row of daily) {
    const start = periodStart(row.day, unit);
    const period = periods.get(start.getTime()) ?? {
      start,
      picks: { Silver: 0, Gold: 0, Prismatic: 0, Other: 0 },
    };
    period.picks[groupOf(row.augmentId)] += row.picks;
    periods.set(start.getTime(), period);
  }
  return [...periods.values()].sort((a, b) => a.start.getTime() - b.start.getTime());
}

// ---- Multikills ----

export const per100 = (count: number, games: number) => (games > 0 ? (count / games) * 100 : 0);

// Change of a count per 100 games against the period before; null when there is none to compare
export const per100Change = (
  count: number,
  games: number,
  before: { count: number; games: number } | null,
) =>
  before && before.games > 0 ? per100(count, games) - per100(before.count, before.games) : null;

// ---- Sides and summoner spells ----

// Two-proportion z test at 95%: a gap smaller than chance can explain is "no clear difference"
export function sideVerdict(team1: Split, team2: Split) {
  if (team1.games === 0 || team2.games === 0) return null;
  const p1 = team1.wins / team1.games;
  const p2 = team2.wins / team2.games;
  const pooled = (team1.wins + team2.wins) / (team1.games + team2.games);
  const error = Math.sqrt(pooled * (1 - pooled) * (1 / team1.games + 1 / team2.games));
  if (error === 0 || Math.abs(p1 - p2) / error < 1.96) return "No clear difference";
  return `${p1 > p2 ? team1.label : team2.label} +${(Math.abs(p1 - p2) * 100).toFixed(1)} pp`;
}

export type SpellPair = TrendsData["summonerSpells"][number];

// The most played pairs; the rest of the games are "Other". Share is of the games with both spells known.
export function spellShares(pairs: SpellPair[], top: number) {
  const total = pairs.reduce((sum, p) => sum + p.games, 0);
  const previousTotal = pairs.reduce((sum, p) => sum + p.previousGames, 0);
  const share = (games: number, of: number) => (of > 0 ? (games / of) * 100 : 0);
  const row = (p: { games: number; wins: number; previousGames: number }) => ({
    games: p.games,
    wins: p.wins,
    share: share(p.games, total),
    change:
      previousTotal > 0 ? share(p.games, total) - share(p.previousGames, previousTotal) : null,
  });
  const ranked = pairs
    .filter((p) => p.games > 0)
    .sort((a, b) => b.games - a.games || a.spellA - b.spellA || a.spellB - b.spellB);
  const rest = ranked.slice(top).reduce(
    (sum, p) => ({
      games: sum.games + p.games,
      wins: sum.wins + p.wins,
      previousGames: sum.previousGames + p.previousGames,
    }),
    { games: 0, wins: 0, previousGames: 0 },
  );
  return {
    pairs: ranked.slice(0, top).map((p) => ({ spellA: p.spellA, spellB: p.spellB, ...row(p) })),
    other: rest.games > 0 ? row(rest) : null,
  };
}

// ---- When you play: activity ----

const DAY_MS = 86_400_000;
const localDay = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
// Whole calendar days between two local dates; rounding absorbs daylight-saving hours
const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY_MS);
const shortDate = (date: Date) =>
  date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

export type ActivityCell = {
  key: string;
  label: string; // full name for the hover
  short: string; // what the cell itself prints
  games: number;
  wins: number;
  seconds: number;
};
export type ActivityGrid = {
  unit: PeriodUnit;
  columns: string[] | null;
  rows: { label: string; cells: (ActivityCell | null)[] }[];
};

// First day the range reaches: the range counts back from now, so its first calendar day is
// partly inside; "all" starts at the first game
export function activityStart(daily: TrendsDay[], days: number | null, today: Date): Date {
  if (days != null) return periodStart(localDay(new Date(today.getTime() - days * DAY_MS)), "day");
  const first = daily.find((d) => d.games > 0);
  return periodStart(first?.day ?? localDay(today), "day");
}

// The range cut to fit its length: a week day by day in one row, up to a month as a calendar,
// three months by week, longer by month in rows of a year
export function activityGrid(daily: TrendsDay[], days: number | null, today: Date): ActivityGrid {
  const start = activityStart(daily, days, today);
  const end = periodStart(localDay(today), "day");
  const unit: PeriodUnit =
    days != null && days <= 30 ? "day" : days != null && days <= 90 ? "week" : "month";
  const totals = new Map<number, ActivityCell>();
  const cellAt = (date: Date, label: string, short: string) => {
    const cell = totals.get(date.getTime()) ?? {
      key: localDay(date),
      label,
      short,
      games: 0,
      wins: 0,
      seconds: 0,
    };
    totals.set(date.getTime(), cell);
    return cell;
  };
  const steps: Date[] = [];
  for (let date = periodStart(localDay(start), unit); date <= end; ) {
    steps.push(date);
    date = new Date(date);
    if (unit === "day") date.setDate(date.getDate() + 1);
    else if (unit === "week") date.setDate(date.getDate() + 7);
    else date.setMonth(date.getMonth() + 1);
  }
  const cells = steps.map((date) => {
    if (unit === "day") {
      const weekday = date.toLocaleDateString("en-US", { weekday: "short" });
      // The calendar names the weekday in its header; a single row has to print it
      return cellAt(
        date,
        date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }),
        days != null && days <= 7 ? `${weekday} ${date.getDate()}` : String(date.getDate()),
      );
    }
    if (unit === "week") {
      const sunday = new Date(date);
      sunday.setDate(date.getDate() + 6);
      return cellAt(date, `${shortDate(date)} – ${shortDate(sunday)}`, shortDate(date));
    }
    return cellAt(
      date,
      date.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
      date.toLocaleDateString("en-US", { month: "short" }),
    );
  });
  for (const row of daily) {
    const cell = totals.get(periodStart(row.day, unit).getTime());
    if (!cell) continue;
    cell.games += row.games;
    cell.wins += row.wins;
    cell.seconds += row.duration_sum;
  }
  if (unit === "week" || (unit === "day" && days != null && days <= 7)) {
    return { unit, columns: null, rows: [{ label: "", cells }] };
  }
  if (unit === "day") {
    const padded: (ActivityCell | null)[] = [
      ...Array<null>((start.getDay() + 6) % 7).fill(null),
      ...cells,
    ];
    while (padded.length % 7) padded.push(null);
    return {
      unit,
      columns: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
      rows: Array.from({ length: padded.length / 7 }, (_, i) => ({
        label: "",
        cells: padded.slice(i * 7, i * 7 + 7),
      })),
    };
  }
  const rows = [];
  for (let year = start.getFullYear(); year <= end.getFullYear(); year++) {
    rows.push({
      label: String(year),
      cells: Array.from(
        { length: 12 },
        (_, month) => totals.get(new Date(year, month, 1).getTime()) ?? null,
      ),
    });
  }
  return {
    unit,
    columns: Array.from({ length: 12 }, (_, month) =>
      new Date(2000, month, 1).toLocaleDateString("en-US", { month: "short" }),
    ),
    rows,
  };
}

// Figures under the activity map; all of them come from the daily rows of the range
export function activityStats(daily: TrendsDay[], days: number | null, today: Date) {
  const played = daily.filter((d) => d.games > 0).sort((a, b) => a.day.localeCompare(b.day));
  const games = played.reduce((sum, d) => sum + d.games, 0);
  const busiest = played.reduce<TrendsDay | null>(
    (best, d) => (best == null || d.games > best.games ? d : best),
    null,
  );
  let longestBreak: { days: number; from: string; to: string } | null = null;
  for (let i = 1; i < played.length; i++) {
    const gap =
      daysBetween(periodStart(played[i - 1].day, "day"), periodStart(played[i].day, "day")) - 1;
    if (gap > 0 && (longestBreak == null || gap > longestBreak.days)) {
      // The days off themselves: the day after one played day to the day before the next
      const from = periodStart(played[i - 1].day, "day");
      from.setDate(from.getDate() + 1);
      const to = periodStart(played[i].day, "day");
      to.setDate(to.getDate() - 1);
      longestBreak = { days: gap, from: localDay(from), to: localDay(to) };
    }
  }
  const start = activityStart(daily, days, today);
  return {
    games,
    busiest,
    activeDays: played.length,
    spanDays: daysBetween(start, periodStart(localDay(today), "day")) + 1,
    perActiveDay: played.length ? games / played.length : 0,
    longestBreak,
    seconds: played.reduce((sum, d) => sum + d.duration_sum, 0),
  };
}

export type Opponent = { championId: number; games: number; wins: number };

// Hardest, easiest and most faced opponents. Only champions met `minGames` times are judged, and the
// hardest and easiest halves never share a champion, so a short list is not shown twice.
export function opponentLists(rows: Opponent[], minGames: number, count: number) {
  const rated = rows
    .filter((r) => r.games >= minGames)
    .sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games);
  const easiest = rated.slice(0, Math.min(count, Math.ceil(rated.length / 2)));
  const hardest = rated.slice(easiest.length).reverse().slice(0, count);
  const mostFaced = [...rows].sort((a, b) => b.games - a.games || b.wins - a.wins).slice(0, count);
  return { easiest, hardest, mostFaced };
}

// Games against one champion before it is judged: 8 in a long range, fewer in a short one so a week
// still has a list (about one game against a champion per 40 played), never under MIN_GAMES
export const matchupMinGames = (games: number) =>
  Math.min(8, Math.max(MIN_GAMES, Math.round(games / 40)));
