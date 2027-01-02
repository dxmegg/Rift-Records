export function formatKDA(kills: number, deaths: number, assists: number): string {
  return `${kills} / ${deaths} / ${assists}`;
}

export function kdaRatio(kills: number, deaths: number, assists: number): string {
  if (deaths === 0) return "Perfect";
  return ((kills + assists) / deaths).toFixed(2);
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

// Long spans of accumulated game time, where minute precision only matters
// until the hours pile up
export function formatPlaytime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hours === 0) return `${mins}m`;
  if (hours >= 100) return `${formatPlain(hours, 0)}h`;
  return `${hours}h ${mins}m`;
}

// formatPlaytime that keeps the minutes past 100 hours, for headline totals
export function formatPlaytimeExact(seconds: number): string {
  const text = formatPlaytime(seconds);
  return seconds >= 360000 ? `${text} ${Math.floor((seconds % 3600) / 60)}m` : text;
}

// The tag of a comeback or a thrown lead, null for every other game
export function goldTurn(win: boolean, swing: number | null | undefined): string | null {
  if (!swing) return null;
  const gold = `${(swing / 1000).toFixed(1)}k`;
  return win ? `Won from ${gold} behind` : `Lost from ${gold} ahead`;
}

export { gameEndedAt } from "../../shared/session.ts";

export function formatTimeAgo(timestamp: number): string {
  return formatRecentTime(timestamp) ?? formatDate(timestamp);
}

export function formatRecentTime(timestamp: number, now = Date.now()): string | null {
  const diff = now - timestamp;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return null;
}

const DAY_MS = 86_400_000;
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const shortDateWithYear = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

// The app's one date format: relative for the last week ("today", "3 days ago"),
// then "4 Dec", and "12 Mar 2025" once it is more than a year old
export function formatDate(timestamp: number, now = Date.now()): string {
  const startOf = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((startOf(now) - startOf(timestamp)) / DAY_MS);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days > 1 && days < 7) return `${days} days ago`;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return date.toString();
  return (now - timestamp > 365 * DAY_MS ? shortDateWithYear : shortDate).format(date);
}

// The full date and time, for hover titles next to a formatDate value
export function formatFullDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export { formatPatch } from "../../shared/version.ts";

export function winRatePercent(wins: number, total: number): string {
  if (total === 0) return "0%";
  return `${((wins / total) * 100).toFixed(1)}%`;
}

// Short form for tiles and chart axes: below 100 000 the full number fits, so it stays full
export function formatCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${formatPlain(value / 1_000_000, 1)}M`;
  if (abs >= 100_000) return `${formatPlain(value / 1000, 0)}K`;
  return formatNumber(value);
}

// Narrow axis labels: 6 821 becomes 6.8k, so a 42px value axis does not cut it
export function formatAxis(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${formatPlain(value / 1_000_000, 1)}M`;
  if (abs >= 1000) return `${formatPlain(value / 1000, abs >= 10_000 ? 0 : 1)}k`;
  return formatNumber(Math.round(value));
}

export function formatNumber(n: number): string {
  return formatPlain(n, 0);
}

export const formatGames = (games: number): string =>
  `${formatNumber(games)} ${games === 1 ? "game" : "games"}`;

export function formatPlain(value: number | null | undefined, maxDecimals = 2): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const rounded = maxDecimals > 0 ? Number(value.toFixed(maxDecimals)) : Math.round(value);
  const [intPart, decPart] = String(rounded).split(".");
  const sign = intPart.startsWith("-") ? "-" : "";
  const digits = sign ? intPart.slice(1) : intPart;
  // No-break space, so "1 237" never splits across two lines
  const withSpaces = digits.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  return decPart ? `${sign}${withSpaces}.${decPart}` : `${sign}${withSpaces}`;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

// A match length as "23m 55s": "23:55" reads as a time of day next to "3h ago"
export function formatMatchLength(seconds: number): string {
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}
