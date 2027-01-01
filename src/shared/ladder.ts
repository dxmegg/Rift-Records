export const LADDER_BASE_URL = "https://rift-ladder.dxmegg.workers.dev";
// The address people visit; uploads and reads stay on the Worker above
export const LADDER_SITE_URL = "https://rift-ladder.pages.dev";
export const LADDER_ELITE_RV = 2600;

// Turns the consent question and uploads on in packaged builds
export const LADDER_RELEASED = true;

// The settings that hold the answer about the online ranking, and everything it keeps
export const LADDER_CONSENT = ["ladder_enabled", "ladder_notice_seen"] as const;
export const LADDER_SETTINGS = [
  ...LADDER_CONSENT,
  "ladder_since",
  // ARAM games are sent only from this moment: consent given before it was Mayhem only
  "ladder_aram_since",
  "ladder_completed_item_since",
  "ladder_item_times_since",
  "ladder_skill_order_since",
  "ladder_token",
  "ladder_raw_denials",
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
  matches?: number;
  players: LadderPlayer[];
  pending: LadderPlayer[];
  updatedAt?: number;
};

// Mirrors the public record cards in rift-ladder/web/views/Records.tsx.
export const LADDER_RECORD_GROUPS = [
  {
    id: "combat",
    title: "Combat",
    note: "Fighting in a single game",
    stats: [
      ["kills", "Most kills", "in one game", "whole"],
      ["assists", "Most assists", "in one game", "whole"],
      ["kda", "Best KDA", "kills and assists per death", "two"],
      ["points", "Rift Rating", "out of 100", "whole"],
      ["deaths", "Most deaths", "we don't talk about it", "whole"],
      ["takedowns", "Most takedowns", "kills + assists", "whole"],
      ["doubles", "Most double kills", "in one game", "whole"],
      ["triples", "Most triple kills", "in one game", "whole"],
      ["quadras", "Most quadra kills", "in one game", "whole"],
      ["pentas", "Most pentakills", "in one game", "whole"],
      ["takedownsPerMinute", "Best takedowns/min", "kills + assists pace", "two"],
      ["killParticipation", "Best kill participation", "share of team kills", "share"],
      ["killingSpree", "Longest killing spree", "kills without dying", "whole"],
      ["longestAlive", "Longest time alive", "without dying", "clock"],
      ["soloKills", "Most solo kills", "without help", "whole"],
    ],
  },
  {
    id: "damage",
    title: "Damage & durability",
    note: "Dealt, soaked and healed",
    stats: [
      ["damage", "Most damage", "to champions", "whole"],
      ["damageTaken", "Most damage taken", "front line work", "whole"],
      ["healing", "Most healing", "in one game", "whole"],
      ["mitigated", "Most damage mitigated", "blocked by resistances and shields", "whole"],
      ["damagePerMinute", "Best damage/min", "to champions", "whole"],
      ["takenPerMinute", "Most damage taken/min", "front line pace", "whole"],
      ["damageShare", "Highest damage share", "of your team's damage to champions", "share"],
      ["totalDamage", "Most total damage", "everything you hit", "whole"],
      ["trueDamage", "Most true damage", "ignores resistances", "whole"],
      ["criticalStrike", "Biggest crit", "single hit", "whole"],
      ["physicalDamage", "Most physical damage", "to champions", "whole"],
      ["magicDamage", "Most magic damage", "to champions", "whole"],
      ["physicalTaken", "Most physical damage taken", "in one game", "whole"],
      ["magicTaken", "Most magic damage taken", "in one game", "whole"],
      ["trueTaken", "Most true damage taken", "in one game", "whole"],
      ["physicalDamageAll", "Most total physical damage", "everything you hit", "whole"],
      ["magicDamageAll", "Most total magic damage", "everything you hit", "whole"],
      ["trueDamageAll", "Most total true damage", "everything you hit", "whole"],
    ],
  },
  {
    id: "economy",
    title: "Economy & farming",
    note: "Gold and creeps",
    stats: [
      ["gold", "Most gold", "earned in one game", "whole"],
      ["cs", "Most CS", "creeps killed", "whole"],
      ["csPerMinute", "Best CS/min", "farming pace", "two"],
      ["goldPerMinute", "Best gold/min", "income pace", "whole"],
      ["damagePerGold", "Best damage per gold", "to champions", "two"],
      ["comeback", "Biggest comeback", "gold behind before winning", "whole"],
      ["goldSpent", "Most gold spent", "in one game", "whole"],
    ],
  },
  {
    id: "teamwork",
    title: "Objectives & teamwork",
    note: "Towers, control and support",
    stats: [
      ["turretDamage", "Most turret damage", "to towers", "whole"],
      ["cc", "Most crowd control", "time spent on others", "seconds"],
      ["allyHealing", "Most ally healing", "healing on teammates", "whole"],
      ["allyShielding", "Most ally shielding", "shields on teammates", "whole"],
      ["objectiveDamage", "Most objective damage", "all objectives", "whole"],
      ["turretKills", "Most turrets destroyed", "in one game", "whole"],
      ["saves", "Most allies saved", "from death", "whole"],
      ["ccDealt", "Most total crowd control", "on any target", "seconds"],
      ["skillshotsHit", "Most skillshots hit", "in one game", "whole"],
      ["skillshotsDodged", "Most skillshots dodged", "in one game", "whole"],
      ["snowballsHit", "Most snowballs hit", "in one game", "whole"],
      ["spellCasts", "Most abilities cast", "in one game", "whole"],
      ["summonerCasts", "Most summoner spells cast", "in one game", "whole"],
      ["pings", "Most pings", "in one game", "whole"],
    ],
  },
  {
    id: "time",
    title: "Streaks & game length",
    note: "Runs, marathons and pentakills",
    stats: [
      ["winStreak", "Longest win streak", "wins in a row", "games"],
      ["lossStreak", "Longest loss streak", "losses in a row", "games"],
      ["longestGame", "Longest game", "either result", "clock"],
      ["shortestGame", "Shortest game", "either result", "clock"],
      ["fastestPentakill", "Fastest pentakill", "game time", "clock"],
    ],
  },
  {
    id: "raw",
    title: "Raw Numbers",
    note: "Highest recorded values. Coverage varies by metric.",
    stats: [
      ["raw_abilityPower", "Highest ability power", "peak reached in a game", "whole"],
      ["raw_attackDamage", "Highest attack damage", "peak reached in a game", "whole"],
      ["raw_lifeSteal", "Highest life steal", "peak reached in a game", "ratio"],
      ["raw_omnivamp", "Highest omnivamp", "peak reached in a game", "ratio"],
      ["raw_moveSpeed", "Highest move speed", "peak reached in a game", "whole"],
      ["raw_attackSpeed", "Highest attack speed", "peak reached in a game", "two"],
      ["raw_abilityHaste", "Highest ability haste", "peak reached in a game", "whole"],
      ["raw_maxHealth", "Highest max health", "peak reached in a game", "whole"],
      ["raw_armor", "Highest armor", "peak reached in a game", "whole"],
      ["raw_magicResist", "Highest magic resist", "peak reached in a game", "whole"],
      ["raw_critChance", "Highest crit chance", "peak reached in a game", "ratio"],
      ["raw_critDamage", "Highest crit damage", "peak reached in a game", "share"],
      ["raw_physicalLethality", "Highest lethality", "peak reached in a game", "whole"],
      ["raw_magicLethality", "Highest magic lethality", "peak reached in a game", "whole"],
      ["raw_magicPenetrationFlat", "Highest magic penetration", "peak reached in a game", "whole"],
      ["raw_effectiveHpPhysical", "Highest effective HP (phys)", "peak reached in a game", "whole"],
      ["raw_effectiveHpMagic", "Highest effective HP (magic)", "peak reached in a game", "whole"],
      ["raw_tenacity", "Highest tenacity", "peak reached in a game", "share"],
      ["raw_physicalVamp", "Highest physical vamp", "peak reached in a game", "ratio"],
      ["raw_spellVamp", "Highest spell vamp", "peak reached in a game", "ratio"],
      ["raw_healShieldPower", "Highest heal and shield power", "peak reached in a game", "ratio"],
      ["raw_healthRegenRate", "Highest health regen", "peak reached in a game", "two"],
      ["raw_attackRange", "Highest attack range", "peak reached in a game", "whole"],
      ["raw_resourceMax", "Highest max resource", "peak reached in a game", "whole"],
      ["raw_resourceRegenRate", "Highest resource regen", "peak reached in a game", "two"],
      ["raw_itemValue", "Highest item value", "peak reached in a game", "whole"],
      ["raw_gold", "Highest gold held", "peak reached in a game", "whole"],
    ],
  },
  {
    id: "accounts",
    title: "Account records",
    note: "Totals from the ranking database",
    stats: [
      ["totalPentas", "Most pentakills", "career total", "whole"],
      ["totalQuadras", "Most quadra kills", "career total", "whole"],
      ["totalTriples", "Most triple kills", "career total", "whole"],
      ["totalDoubles", "Most double kills", "career total", "whole"],
      ["totalFirstBloods", "Most first bloods", "career total", "whole"],
      ["totalTurrets", "Most turrets destroyed", "career total", "whole"],
      ["totalWins", "Most wins", "per account", "games"],
      ["bestWinRate", "Highest win rate", "25 games minimum", "winRate"],
      ["uniqueChampions", "Most unique champions played", "per account", "whole"],
      ["totalKills", "Highest total kills", "career total", "whole"],
      ["totalDeaths", "Highest total deaths", "career total", "whole"],
      ["totalAssists", "Highest total assists", "career total", "whole"],
      ["pentaChampions", "Most champions with a pentakill", "distinct champions", "whole"],
      ["longestSession", "Longest game session", "under 2 hours between games", "games"],
    ],
  },
] as const;

export type LadderRecordCard = (typeof LADDER_RECORD_GROUPS)[number]["stats"][number];
export const LADDER_RECORD_STATS = LADDER_RECORD_GROUPS.flatMap((group): LadderRecordCard[] => [
  ...group.stats,
]).map(([key]) => key);

export type LadderRecordStat = (typeof LADDER_RECORD_STATS)[number];
export const isAccountRecord = (stat: LadderRecordStat) =>
  LADDER_RECORD_GROUPS.some(
    (group) => group.id === "accounts" && group.stats.some(([key]) => key === stat),
  );

export type LadderRecordEntry = {
  id?: number;
  gameName: string;
  tagLine: string;
  profileIcon: number;
  championId: number;
  value: number;
  playedMs: number;
  platform: string;
  gameId: number;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
  since?: number;
  games?: number;
};

export type LadderMatchRecord = {
  platform: string;
  gameId: number;
  playedMs: number;
  value: number;
  participants: { championId: number; gameName: string }[];
};

export type LadderRecords = {
  previous?: Partial<Record<LadderRecordStat, LadderRecordEntry>>;
  longestGames?: LadderMatchRecord[];
  shortestGames?: LadderMatchRecord[];
  accountRecords?: Partial<Record<LadderRecordStat, LadderRecordEntry[]>>;
  partialSources?: string[];
  rawCoverage?: Partial<Record<LadderRecordStat, LadderRawCoverage>>;
  records: Record<LadderRecordStat, LadderRecordEntry[]>;
  totalGames: number;
  multikills: Record<"doubles" | "triples" | "quadras" | "pentas", number>;
};

export type LadderRawCoverage = {
  source: "timeline" | "live-items" | "live-owner" | "unavailable";
  observed: number;
  matches: number;
  complete: number;
};

export function rawCoverageLabel(coverage?: LadderRawCoverage) {
  if (!coverage) return "Coverage unknown";
  if (coverage.source === "unavailable") return "No observations";
  const source =
    coverage.source === "timeline"
      ? "Timeline samples"
      : coverage.source === "live-items"
        ? "Live Client · patch-priced"
        : "Active player recording";
  return `${source} · ${coverage.observed}/${coverage.matches * 10} player slots`;
}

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
    return [
      {
        player,
        place: board.players.findIndex((entry) => entry.score === player.score) + 1,
        gap: other ? Math.abs(other.score - player.score) : null,
      },
    ];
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
  typeof value.platform === "string" &&
  LADDER_PLATFORMS.includes(value.platform) &&
  typeof value.win === "boolean" &&
  optional(value.id, Number.isSafeInteger) &&
  optional(value.since, Number.isFinite) &&
  optional(value.games, Number.isSafeInteger) &&
  hasNumbers(value, [
    "profileIcon",
    "championId",
    "value",
    "playedMs",
    "gameId",
    "kills",
    "deaths",
    "assists",
  ]);

const isMatchRecordList = (games: unknown): boolean =>
  Array.isArray(games) &&
  games.every(
    (game) =>
      isRecord(game) &&
      typeof game.platform === "string" &&
      LADDER_PLATFORMS.includes(game.platform) &&
      hasNumbers(game, ["gameId", "playedMs", "value"]) &&
      Array.isArray(game.participants) &&
      game.participants.length === 10 &&
      game.participants.every(
        (p: unknown) =>
          isRecord(p) && typeof p.gameName === "string" && Number.isFinite(p.championId),
      ),
  );

// A stat the server does not send passes: the reader fills it with an empty list
export function isLadderRecords(value: unknown): value is LadderRecords {
  if (
    !isRecord(value) ||
    !isRecord(value.records) ||
    !Number.isFinite(value.totalGames) ||
    !hasNumbers(value.multikills, ["doubles", "triples", "quadras", "pentas"])
  )
    return false;
  const {
    records,
    previous,
    longestGames,
    shortestGames,
    partialSources,
    accountRecords,
    rawCoverage,
  } = value;
  if (previous !== undefined && (!isRecord(previous) || Array.isArray(previous))) return false;
  if (accountRecords !== undefined && (!isRecord(accountRecords) || Array.isArray(accountRecords)))
    return false;
  return (
    optional(longestGames, isMatchRecordList) &&
    optional(shortestGames, isMatchRecordList) &&
    optional(
      rawCoverage,
      (coverage) =>
        isRecord(coverage) &&
        !Array.isArray(coverage) &&
        Object.values(coverage).every(
          (item) =>
            isRecord(item) &&
            ["timeline", "live-items", "live-owner", "unavailable"].some(
              (source) => item.source === source,
            ) &&
            [item.observed, item.matches, item.complete].every(
              (n) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0,
            ) &&
            typeof item.observed === "number" &&
            typeof item.matches === "number" &&
            typeof item.complete === "number" &&
            item.observed <= item.matches * 10 &&
            item.complete * 10 <= item.observed,
        ),
    ) &&
    optional(
      partialSources,
      (keys) => Array.isArray(keys) && keys.every((key) => typeof key === "string"),
    ) &&
    LADDER_RECORD_STATS.every(
      (stat) =>
        optional(records[stat], (list) => Array.isArray(list) && list.every(isRecordEntry)) &&
        optional(
          accountRecords?.[stat],
          (list) => Array.isArray(list) && list.every(isRecordEntry),
        ) &&
        optional(previous?.[stat], isRecordEntry),
    )
  );
}

// The server's answer is outside data: only the shape the page draws gets through
export function isLeaderboard(value: unknown): value is Leaderboard {
  return (
    isRecord(value) &&
    Number.isFinite(value.minGames) &&
    optional(
      value.matches,
      (matches) => typeof matches === "number" && Number.isSafeInteger(matches) && matches >= 0,
    ) &&
    optional(value.updatedAt, Number.isFinite) &&
    [value.players, value.pending].every((list) => Array.isArray(list) && list.every(isPlayer))
  );
}
