import { inSameSession } from "../../shared/session.ts";
import type { MatchListItem } from "../../shared/api";
import { formatPatch } from "./format.ts";

// A game played before this hour still belongs to the previous evening
const DAY_START_HOUR = 5;
// Games further apart than this (end of one to start of the next) are separate sessions

export interface GroupStats {
  games: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  assists: number;
  avgScore: number | null;
  playedSec: number;
}

export interface MatchSession extends GroupStats {
  key: number;
  index: number; // 1-based, oldest session of the day first
  startMs: number;
  endMs: number;
  // The group spans several days, so the session needs its date
  dated: boolean;
  matches: MatchListItem[];
}

export interface MatchDay extends GroupStats {
  key: number;
  label: string;
  dateLabel: string;
  sessions: MatchSession[];
}

// One representative per match, preferring the first person in the ranking.
export function recentTeammates<T extends { lastPlayed: number; lastGameId: number }>(
  players: readonly T[],
): T[] {
  const games = new Map<number, T>();
  for (const player of players) {
    if (!games.has(player.lastGameId)) games.set(player.lastGameId, player);
  }
  return [...games.values()].sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, 4);
}

// Two tracked accounts in one game make two rows; lists of games show it once
export function uniqueGames<T extends { game_id: number }>(rows: T[]): T[] {
  return [...new Map(rows.map((row) => [row.game_id, row])).values()];
}

// The games at the head of a newest-first list with no session break between them
export function latestSession<T extends { game_creation: number; game_duration: number }>(
  games: T[],
): T[] {
  let end = 1;
  while (end < games.length && inSameSession(games[end], games[end - 1])) {
    end++;
  }
  return games.slice(0, end);
}

// Calendar dates are local midnight keys. The history day starts at 5 am,
// including on daylight-saving changes, so use local dates rather than 24h offsets.
export function matchRange(day: number, month = false) {
  const d = new Date(day);
  const year = d.getFullYear(),
    m = d.getMonth(),
    date = d.getDate();
  return {
    fromMs: new Date(year, m, month ? 1 : date, DAY_START_HOUR).getTime(),
    untilMs: new Date(year, month ? m + 1 : m, month ? 1 : date + 1, DAY_START_HOUR).getTime(),
  };
}

export function dayStart(ms: number): number {
  const d = new Date(ms);
  d.setHours(d.getHours() - DAY_START_HOUR);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// Remakes count as games but stay out of the record and averages
function stats(matches: MatchListItem[]): GroupStats {
  const s: GroupStats = {
    games: matches.length,
    wins: 0,
    losses: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    avgScore: null,
    playedSec: 0,
  };
  let scoreSum = 0;
  let scored = 0;
  for (const m of matches) {
    s.playedSec += m.game_duration;
    if (m.is_remake) continue;
    if (m.win) s.wins++;
    else s.losses++;
    s.kills += m.kills;
    s.deaths += m.deaths;
    s.assists += m.assists;
    if (m.score != null) {
      scoreSum += m.score;
      scored++;
    }
  }
  if (scored > 0) s.avgScore = scoreSum / scored;
  return s;
}

const dayFormat = { weekday: "long", day: "numeric", month: "long" } as const;
const dayLabel = new Intl.DateTimeFormat("en-GB", dayFormat);
const dayWithYearLabel = new Intl.DateTimeFormat("en-GB", { ...dayFormat, year: "numeric" });
const weekLabel = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

function dayLabels(day: number): { label: string; dateLabel: string } {
  const d = new Date(day);
  const today = new Date(dayStart(Date.now()));
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const formatter = d.getFullYear() === today.getFullYear() ? dayLabel : dayWithYearLabel;
  const dateLabel = Number.isNaN(day) ? d.toString() : formatter.format(d);
  if (d.toDateString() === today.toDateString()) return { label: "Today", dateLabel };
  if (d.toDateString() === yesterday.toDateString()) return { label: "Yesterday", dateLabel };
  return { label: dateLabel, dateLabel: "" };
}

export type SessionGrouping = "day" | "week" | "patch" | "off";

// Monday of the week the game belongs to
function weekStart(ms: number): number {
  const d = new Date(dayStart(ms));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

function groupLabels(grouping: SessionGrouping, id: number | string) {
  if (grouping === "patch") return { label: `Patch ${formatPatch(String(id))}`, dateLabel: "" };
  if (grouping === "week") {
    const week = new Date(id as number);
    const date = Number.isNaN(week.getTime()) ? week.toString() : weekLabel.format(week);
    return { label: `Week of ${date}`, dateLabel: "" };
  }
  return dayLabels(id as number);
}

// Expects a list ordered by date, newest first or oldest first. Groups follow the
// input order; sessions inside a group are numbered oldest first.
export function groupDaysAndSessions(
  matches: MatchListItem[],
  grouping: Exclude<SessionGrouping, "off"> = "day",
): MatchDay[] {
  const idOf = (m: MatchListItem): number | string =>
    grouping === "patch"
      ? (m.game_version ?? "unknown")
      : grouping === "week"
        ? weekStart(m.game_creation)
        : dayStart(m.game_creation);
  const byGroup: Array<{ id: number | string; matches: MatchListItem[] }> = [];
  for (const m of matches) {
    const id = idOf(m);
    const last = byGroup[byGroup.length - 1];
    if (last && last.id === id) last.matches.push(m);
    else byGroup.push({ id, matches: [m] });
  }

  // The list is briefly out of date order while a new sort loads, so one day can form several
  // groups. Their keys must still differ, or React leaves the old rows on screen.
  const repeats = new Map<number | string, number>();
  return byGroup.map(({ id, matches: dayMatches }) => {
    const repeat = repeats.get(id) ?? 0;
    repeats.set(id, repeat + 1);
    const newestFirst =
      dayMatches[0].game_creation > dayMatches[dayMatches.length - 1].game_creation;
    const ordered = [...dayMatches];
    if (newestFirst) ordered.reverse();
    ordered.sort((a, b) => a.game_creation - b.game_creation);
    const chunks: MatchListItem[][] = [];
    for (const m of ordered) {
      const chunk = chunks[chunks.length - 1];
      const prev = chunk?.[chunk.length - 1];
      if (prev && inSameSession(prev, m)) {
        chunk.push(m);
      } else {
        chunks.push([m]);
      }
    }
    const sessions: MatchSession[] = chunks.map((chunk, i) => {
      const start = chunk[0];
      const end = chunk[chunk.length - 1];
      return {
        ...stats(chunk),
        // The first displayed game stays in place when pagination extends this session.
        key: (newestFirst ? end : start).game_id,
        index: i + 1,
        dated: grouping !== "day",
        startMs: start.game_creation,
        endMs: end.game_creation + end.game_duration * 1000,
        matches: newestFirst ? [...chunk].reverse() : chunk,
      };
    });
    if (newestFirst) sessions.reverse();
    // A patch can come up twice when accounts overlap, so the first game keeps the key unique
    const key = typeof id === "number" ? id + repeat : dayMatches[0].game_id;
    return { ...stats(dayMatches), key, ...groupLabels(grouping, id), sessions };
  });
}

export interface BreakdownRow {
  label: string;
  wins: number;
  losses: number;
  avgScore: number | null;
}

// A newest-first list split by `key`: the groups come back oldest first
export function breakdown<T extends { win: number; score: number | null }>(
  games: T[],
  key: (game: T) => string,
): BreakdownRow[] {
  const groups = new Map<string, T[]>();
  for (const game of [...games].reverse()) {
    const label = key(game);
    groups.set(label, [...(groups.get(label) ?? []), game]);
  }
  return [...groups].map(([label, rows]) => {
    const wins = rows.filter((g) => g.win).length;
    const scores = rows.flatMap((g) => (g.score == null ? [] : [g.score]));
    return {
      label,
      wins,
      losses: rows.length - wins,
      avgScore: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    };
  });
}
