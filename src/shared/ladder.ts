export const LADDER_BASE_URL = "https://rift-ladder.dxmegg.workers.dev";
// The address people visit; uploads and reads stay on the Worker above
export const LADDER_SITE_URL = "https://rift-ladder.pages.dev";

// Turns the consent question and uploads on in packaged builds
export const LADDER_RELEASED = true;

// The settings that hold the answer about the online ranking, and everything it keeps
export const LADDER_CONSENT = ["ladder_enabled", "ladder_notice_seen"] as const;
export const LADDER_SETTINGS = [
  ...LADDER_CONSENT,
  "ladder_since",
  // ARAM games are sent only from this moment: consent given before it was Mayhem only
  "ladder_aram_since",
  "ladder_token",
  // The user knows that games being played show on the Live games page
  "ladder_live_notice",
] as const;

// The platforms the server accepts; a game under any other waits instead of being refused for good
export const LADDER_PLATFORMS = [
  "na1",
  "br1",
  "la1",
  "la2",
  "oc1",
  "euw1",
  "eun1",
  "tr1",
  "ru",
  "me1",
  "kr",
  "jp1",
  "sg2",
  "ph2",
  "th2",
  "tw2",
  "vn2",
];

export type LadderResult = "created" | "duplicate" | "rejected";

export type LadderAction = LadderResult | "reset-token" | "skip" | "stop";

// What an answer to an upload means for the queue
export function ladderAction(status: number): LadderAction {
  if (status === 201) return "created";
  if (status === 200) return "duplicate";
  if (status === 400 || status === 413) return "rejected";
  if (status === 401) return "reset-token";
  if (status >= 500) return "skip";
  return "stop";
}

// Server errors in a row that end a run: an outage costs a few requests, not one per game
export const LADDER_MAX_SERVER_ERRORS = 3;

export type LadderPeriod = "all" | "30d" | "7d";
// Each mode has its own ranking
export type LadderMode = "mayhem" | "aram";

export type LadderPlayer = {
  gameName: string;
  tagLine: string;
  profileIcon: number;
  games: number; // in the selected period
  totalGames: number; // all time, used for the ranking threshold
  score: number;
  winRate: number;
  kda: number;
  kp: number;
  dpm: number;
  damageShare: number;
  multikills: { triple: number; quadra: number; penta: number };
  // An older server sends none of these
  valor?: number;
  rank?: { tier: string; division: 1 | 2 | 3 | 4 | null } | null;
  wins?: number;
  streak?: number;
  championId?: number;
  lastGameMs?: number;
  recent?: { win: boolean; rv: number }[]; // newest first
  breakdown?: {
    win: number;
    kda: number;
    kp: number;
    damage: number;
    frontline: number;
    support: number;
    cc: number;
    turrets: number;
    multikills: number;
    gold?: number;
    carry?: number;
  };
};

export type Leaderboard = {
  minGames: number;
  players: LadderPlayer[];
  pending: LadderPlayer[];
  updatedAt?: number;
};

export const LADDER_RECORD_STATS = [
  "points",
  "damage",
  "damageTaken",
  "mitigated",
  "kills",
  "assists",
  "healing",
  "cc",
  "gold",
  "pentas",
] as const;

export type LadderRecordStat = (typeof LADDER_RECORD_STATS)[number];

export type LadderRecordEntry = {
  gameName: string;
  tagLine: string;
  profileIcon: number;
  championId: number;
  value: number;
  playedMs: number;
};

export type LadderRecords = { records: Record<LadderRecordStat, LadderRecordEntry[]> };

// Riot IDs compare without case
export const riotIdKey = (gameName: string, tagLine: string) =>
  `${gameName}#${tagLine}`.toLowerCase();

export type Standing = { player: LadderPlayer } & (
  | { place: number; gap: number | null } // gap: behind the place above; for first, ahead of second
  | { gamesNeeded: number }
);

// The own accounts found on the board, ranked ones first
export function ownStandings(board: Leaderboard, own: ReadonlySet<string>): Standing[] {
  const mine = (p: LadderPlayer) => own.has(riotIdKey(p.gameName, p.tagLine));
  const ranked = board.players.flatMap((player, i) => {
    if (!mine(player)) return [];
    const other = board.players[i === 0 ? 1 : i - 1];
    return [{ player, place: i + 1, gap: other ? Math.abs(other.score - player.score) : null }];
  });
  const pending = board.pending
    .filter(mine)
    .map((player) => ({ player, gamesNeeded: board.minGames - player.totalGames }));
  return [...ranked, ...pending];
}

const PLAYER_NUMBERS = [
  "profileIcon",
  "games",
  "totalGames",
  "score",
  "winRate",
  "kda",
  "kp",
  "dpm",
  "damageShare",
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const BREAKDOWN_NUMBERS = [
  "win",
  "kda",
  "kp",
  "damage",
  "frontline",
  "support",
  "cc",
  "turrets",
  "multikills",
];

const hasNumbers = (value: unknown, keys: string[]): boolean =>
  isRecord(value) && keys.every((key) => Number.isFinite(value[key]));

const optional = (value: unknown, check: (present: unknown) => boolean): boolean =>
  value === undefined || check(value);

const isRank = (value: unknown): boolean =>
  value === null ||
  (isRecord(value) &&
    typeof value.tier === "string" &&
    [1, 2, 3, 4, null].some((division) => division === value.division));

const isRecentGame = (value: unknown): boolean =>
  isRecord(value) && typeof value.win === "boolean" && Number.isFinite(value.rv);

function isPlayer(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.multikills)) return false;
  const { triple, quadra, penta } = value.multikills;
  return (
    typeof value.gameName === "string" &&
    typeof value.tagLine === "string" &&
    PLAYER_NUMBERS.every((key) => Number.isFinite(value[key])) &&
    [triple, quadra, penta].every((count) => Number.isFinite(count)) &&
    ["valor", "wins", "streak", "championId", "lastGameMs"].every((key) =>
      optional(value[key], Number.isFinite),
    ) &&
    optional(value.rank, isRank) &&
    optional(value.recent, (list) => Array.isArray(list) && list.every(isRecentGame)) &&
    optional(
      value.breakdown,
      (parts) =>
        isRecord(parts) &&
        hasNumbers(parts, BREAKDOWN_NUMBERS) &&
        ["gold", "carry"].every((key) => optional(parts[key], Number.isFinite)),
    )
  );
}

const isRecordEntry = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value.gameName === "string" &&
  typeof value.tagLine === "string" &&
  hasNumbers(value, ["profileIcon", "championId", "value", "playedMs"]);

// A stat the server does not send passes: the reader fills it with an empty list
export function isLadderRecords(value: unknown): value is LadderRecords {
  if (!isRecord(value) || !isRecord(value.records)) return false;
  const { records } = value;
  return LADDER_RECORD_STATS.every((stat) =>
    optional(records[stat], (list) => Array.isArray(list) && list.every(isRecordEntry)),
  );
}

// The server's answer is outside data: only the shape the page draws gets through
export function isLeaderboard(value: unknown): value is Leaderboard {
  return (
    isRecord(value) &&
    Number.isFinite(value.minGames) &&
    optional(value.updatedAt, Number.isFinite) &&
    [value.players, value.pending].every((list) => Array.isArray(list) && list.every(isPlayer))
  );
}
