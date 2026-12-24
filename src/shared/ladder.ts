export const LADDER_BASE_URL = "https://rift-ladder.dxmegg.workers.dev";
// The address people visit; uploads and reads stay on the Worker above
export const LADDER_SITE_URL = "https://rift-ladder.pages.dev";

// Turns the consent question and uploads on in packaged builds
export const LADDER_RELEASED = true;

// The settings that hold the answer about the online ranking, and everything it keeps
export const LADDER_CONSENT = ["ladder_enabled", "ladder_notice_seen"] as const;
export const LADDER_SETTINGS = [...LADDER_CONSENT, "ladder_since", "ladder_token"] as const;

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
};

export type Leaderboard = { minGames: number; players: LadderPlayer[]; pending: LadderPlayer[] };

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

function isPlayer(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.multikills)) return false;
  const { triple, quadra, penta } = value.multikills;
  return (
    typeof value.gameName === "string" &&
    typeof value.tagLine === "string" &&
    PLAYER_NUMBERS.every((key) => Number.isFinite(value[key])) &&
    [triple, quadra, penta].every((count) => Number.isFinite(count))
  );
}

// The server's answer is outside data: only the shape the page draws gets through
export function isLeaderboard(value: unknown): value is Leaderboard {
  return (
    isRecord(value) &&
    Number.isFinite(value.minGames) &&
    [value.players, value.pending].every((list) => Array.isArray(list) && list.every(isPlayer))
  );
}
