import { ARENA_QUEUE_IDS, isArenaQueue } from "./queues.ts";
import { DRAIN_TANK_IDS, SPECIALIST_CLASS, WIKI_ROLES, type AppClass } from "./champion-roles.ts";
import { isTankItem, ITEM_KINDS, SITUATIONAL_ITEMS, TANK_ITEMS } from "./item-roles.ts";
import {
  classifyPlayStyle,
  STYLE_TUNING,
  type BuildStyle,
  type DamageKind,
  type PlayStyle,
} from "./play-style.ts";
import { MAYHEM_QUEUE_IDS, QUEUE_ID_ARAM } from "./queues.ts";
import {
  THRESHOLD_FIELDS,
  thresholdKey,
  type ThresholdField,
  type ThresholdGroup,
  type ThresholdSample,
  type ThresholdTable,
} from "./score-thresholds.ts";

// Shared between the main process (insert-time scoring + score backfill) and the renderer.
// The score grades the player, not the result: winning adds nothing. The weights follow the way the
// player actually played, read from the match, with the champion's classes as the fallback.
// Stored scores are recomputed at startup whenever the code version or the hash of every number
// below changes (scoreConfigHash), so tuning a weight needs no manual version bump. Settings →
// Repair rescores unconditionally, which is the way out when stored values went stale.
export const SCORE_FORMULA_VERSION = 18;

export type ScoreBadge = "MVP" | "ACE" | null;

// Summoner's Rift adds objectives, wards and lanes
const SR_QUEUES = new Set([400, 420, 430, 440, 480, 490, 700]);

export interface PlayerScore {
  breakdown?: ScoreBreakdown;
  score: number;
  // Unclamped, unrounded total. Stored alongside `score` purely as an ordering
  // key: `score` is whole points from 0 to 100, so sorting on it leaves ties to the
  // secondary sort. Never display it; it can exceed 100 and fall below 0.
  raw: number;
  badge: ScoreBadge;
}

export interface ScoreInput {
  participantId: number;
  teamId: number;
  championId: number;
  kills: number;
  deaths: number;
  assists: number;
  doubleKills: number;
  tripleKills: number;
  quadraKills: number;
  pentaKills: number;
  totalDamageDealtToChampions: number;
  totalDamageTaken: number;
  goldEarned: number;
  win: boolean;
  // Missing measurements are optional so older or incomplete lobbies can still be scored.
  items?: number[] | null;
  damageSelfMitigated?: number | null;
  queueId?: number | null;
  // Seconds
  gameDuration?: number | null;
  teamPosition?: string | null;
  // Lane + jungle minions
  cs?: number | null;
  visionScore?: number | null;
  timeCcingOthers?: number | null;
  healOnTeammates?: number | null;
  shieldedOnTeammates?: number | null;
  damageToObjectives?: number | null;
  dragonTakedowns?: number | null;
  baronTakedowns?: number | null;
  // Display and build recognition only: the share of magic damage never changes a score
  totalHeal?: number | null;
  magicDamage?: number | null;
  physicalDamage?: number | null;
  trueDamage?: number | null;
  // Snowballs that hit (ARAM and Mayhem)
  snowballsHit?: number | null;
  // Arena: the duo/trio this player belongs to, and where that team finished (1 = best)
  subteamId?: number | null;
  placement?: number | null;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const n = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export type ScoreComponentKey = (typeof PROFILE_KEYS)[number];

// One weighted term of the score. `points` and `weight` are post-scale, so
// across a breakdown they sum to `raw` (with the bonuses) and read as
// "earned X of a possible Y".
export interface ScoreComponent {
  key: ScoreComponentKey;
  // The player's stat: kills plus half the assists for "takedowns", a 0–1 fraction for "kp" and "obj", per-minute rates
  // for "cc", "cs" and "vision", raw totals for the rest
  value: number;
  // The value that earns full credit
  reference: number;
  ratio: number;
  weight: number;
  points: number;
  unit?: string;
  rank?: number;
}

export interface ScoreBreakdown {
  version: number;
  // The profile the player was scored as, and why; null for an unknown champion
  cls: string | null;
  styleLabel: string;
  // Official and build subclasses, AD/AP and the weight rows the score used
  style: {
    cls: string | null;
    official: string | null;
    build: string[];
    damage: DamageKind | null;
    rows: string[];
  };
  // Games behind the champion's own thresholds and their share in the blend; null: class only
  basis: { games: number; weight: number } | null;
  components: ScoreComponent[];
  multikill: { label: string; points: number } | null;
  snowballs: { hits: number; points: number } | null;
  // Points taken off for deaths above the norm, and for parts far below the champion's threshold
  deaths: { count: number; norm: number; relief: number; points: number } | null;
  lowStats: { points: number; parts: { key: ScoreComponentKey; points: number }[] } | null;
  // Damage-dominance bonus for the lobby's top damage dealer. `lead` is the multiple of the
  // second-best damage.
  carry: { lead: number; points: number } | null;
  flags: { afk: boolean };
  // Unrounded total before display bounds, used for ranking and badges.
  raw: number;
  score: number;
  badge: ScoreBadge;
  lobbyRank?: { place: number; size: number };
  // The queue the score is ranked against
  queueId?: number;
}

export function readRating(json?: string | null): ScoreBreakdown | null {
  if (!json) return null;
  try {
    const value = JSON.parse(json);
    const rank = value?.lobbyRank;
    if (
      value?.version !== SCORE_FORMULA_VERSION ||
      !Number.isInteger(value.score) ||
      value.score < 0 ||
      value.score > 100 ||
      !Number.isFinite(value.raw) ||
      ![null, "MVP", "ACE"].includes(value.badge) ||
      typeof value.flags?.afk !== "boolean" ||
      !Array.isArray(value.components) ||
      !Array.isArray(value.style?.build) ||
      !Array.isArray(value.style?.rows) ||
      !value.components.every(
        (c: ScoreComponent) =>
          c &&
          typeof c.key === "string" &&
          [c.value, c.reference, c.weight, c.points].every(Number.isFinite),
      ) ||
      (value.multikill != null && !Number.isFinite(value.multikill.points)) ||
      (value.snowballs != null && !Number.isFinite(value.snowballs.points)) ||
      (value.deaths != null && !Number.isFinite(value.deaths.points)) ||
      (value.lowStats != null && !Number.isFinite(value.lowStats.points)) ||
      (value.carry != null &&
        (!Number.isFinite(value.carry.lead) || !Number.isFinite(value.carry.points))) ||
      (rank !== undefined &&
        (!Number.isInteger(rank?.place) ||
          !Number.isInteger(rank?.size) ||
          rank.place < 1 ||
          rank.place > rank.size))
    )
      return null;
    return value;
  } catch {
    // Older and damaged imports can still display the numeric score.
    return null;
  }
}

// ---- Tuning -------------------------------------------------------------------------------------

// The damage leader is compared against the runner-up: a 20% lead is the floor and a 70% lead
// earns the whole bonus.
const CARRY_KNEE = 1.2;

const CARRY_SPAN = 0.5;

// A player with almost no damage and gold per minute was not playing
const AFK = { dmg: 40, gold: 110, minSeconds: 360 };

const KP_CAP = 0.9;

// ---- Shared pieces --------------------------------------------------------------------------------

// Carry bonus from the leader's multiple of the runner-up; 0 below the knee
function carryOf(lead: number, max: number): number {
  return clamp01((lead - CARRY_KNEE) / CARRY_SPAN) * max;
}

// Top two values of a list, for the runner-up comparison
function topTwo(values: number[]): { top: number; second: number } {
  let top = 0;
  let second = 0;
  for (const v of values) {
    if (v > top) {
      second = top;
      top = v;
    } else if (v > second) {
      second = v;
    }
  }
  return { top, second };
}

function minutesOf(p: ScoreInput): number {
  const sec = n(p.gameDuration);
  return sec > 0 ? sec / 60 : 20;
}

function isAfk(p: ScoreInput): boolean {
  const sec = n(p.gameDuration);
  if (sec < AFK.minSeconds) return false;
  const min = sec / 60;
  return n(p.totalDamageDealtToChampions) / min < AFK.dmg && n(p.goldEarned) / min < AFK.gold;
}

export type ArenaLobby = { teams: number; size: number };

const arenaLobbyShapes: ArenaLobby[] = [
  { teams: 4, size: 2 },
  { teams: 6, size: 3 },
  { teams: 8, size: 2 },
];

export function completeArenaLobby(
  players: readonly Pick<ScoreInput, "participantId" | "subteamId" | "placement">[],
): ArenaLobby | null {
  const shape = arenaLobbyShapes.find(({ teams, size }) => teams * size === players.length);
  if (!shape || new Set(players.map((p) => p.participantId)).size !== players.length) return null;

  const subteams = new Map<number, { placement: number; count: number }>();
  for (const { subteamId, placement } of players) {
    if (
      subteamId == null ||
      !Number.isSafeInteger(subteamId) ||
      subteamId < 1 ||
      placement == null ||
      !Number.isSafeInteger(placement) ||
      placement < 1 ||
      placement > shape.teams
    )
      return null;
    const team = subteams.get(subteamId);
    if (!team) subteams.set(subteamId, { placement, count: 1 });
    else if (team.placement === placement) team.count++;
    else return null;
  }

  return subteams.size === shape.teams &&
    [...subteams.values()].every((team) => team.count === shape.size) &&
    new Set([...subteams.values()].map((team) => team.placement)).size === shape.teams
    ? shape
    : null;
}

export function arenaVictory(lobby: ArenaLobby | null, placement: number | null | undefined) {
  return lobby && placement != null ? placement <= lobby.teams / 2 : null;
}

function completeTwoSidedLobby(players: ScoreInput[]): boolean {
  return (
    players.length === 10 &&
    new Set(players.map((p) => p.participantId)).size === 10 &&
    players.filter((p) => p.teamId === 100).length === 5 &&
    players.filter((p) => p.teamId === 200).length === 5
  );
}

// Best player on the winning side gets MVP, best on the losing side gets ACE. Ranked on `raw`, not
// `score`: score is rounded to 0.1 and clamped at 10, so comparing it leaves every near-tie to
// participant order. Two-sided games pick one of each per team; Arena has no two sides, so it
// picks one MVP among the winning teams and one ACE among the losing ones for the whole lobby.
function assignBadges(
  participants: ScoreInput[],
  breakdowns: Map<number, ScoreBreakdown>,
  perTeam: boolean,
  complete: boolean,
  won: (p: ScoreInput) => boolean = (p) => p.win,
) {
  const ranked = participants.flatMap((p) => {
    const b = breakdowns.get(p.participantId);
    return b ? [{ p, b, afk: b.flags.afk }] : [];
  });
  ranked.sort(
    (a, b) =>
      Number(a.afk) - Number(b.afk) || b.b.raw - a.b.raw || a.p.participantId - b.p.participantId,
  );
  const awarded = new Set<string>();
  for (const [index, { p, b, afk }] of ranked.entries()) {
    if (complete) b.lobbyRank = { place: index + 1, size: ranked.length };
    if (afk) continue;
    const victory = won(p);
    const key = perTeam ? String(p.teamId) : victory ? "win" : "loss";
    if (!awarded.has(key)) {
      awarded.add(key);
      b.badge = victory ? "MVP" : "ACE";
    }
  }
}

export interface ChampionProfile {
  class?: string;
  second?: string;
  // Data Dragon base attack range
  range?: number;
}

export type ChampionProfileMap = Record<number, ChampionProfile | undefined>;

const PROFILE_TUNING = {
  base: 96,
  curve: 1.3,
  carry: 6.24,
  // Multiple of the team average that earns a part in full, before the champion's own data
  full: { dmg: 1.6, gold: 1.6, taken: 1.7, heal: 3, takedowns: 1.6 },
  // Crowd control seconds per minute that earn full marks (ARAM Mayhem)
  cc: 2.1,
  // Summoner's Rift has about half the crowd control per minute of ARAM Mayhem
  riftCc: 0.5,
  // Players who do two jobs need more of each for full marks
  hybrid: 1.3,
  // Team-average multiples that show a play style
  front: 1.15,
  frontWithoutItems: 1.5,
  frontItems: 2,
  damage: 1.15,
  support: 1.5,
  supportPerMinute: 300,
};

// How the champion's own data (score-thresholds.ts) enters
const DATA = {
  // Below this many games the class threshold stands alone; at fullGames the champion's own does
  minGames: 20,
  fullGames: 50,
  // Healing and taken damage the champion usually reaches (its p90, as a team multiple) shrink the
  // weight in proportion to this; below dropBelow of it the part is left out
  usual: 1,
  dropBelow: 0.5,
  // Crowd control per minute below which the part is left out
  ccFloor: 1,
};

const DEATHS = {
  // Points lost per death above the norm, and the most that can be lost
  perDeath: 2.5,
  limit: 15,
  tankLimit: 10,
  // Team multiple that earns the full relief
  fullRelief: 1.5,
};

// Parts far below the champion's threshold cost points
const LOW_STATS = { below: 0.35, factor: 0.25, cap: 10 };

// Points per multikill by mode: the counters are nested, so each one counts its own extra
const MULTIKILL = {
  cap: 15,
  mayhem: { double: 0.4, triple: 1.2, quadra: 2.5, penta: 4 },
  aram: { double: 0.7, triple: 1.5, quadra: 3, penta: 5 },
  rift: { double: 1.2, triple: 2, quadra: 4, penta: 7 },
};

const SNOWBALLS = { perHit: 0.5, cap: 3 };

const PROFILE_KEYS = [
  "takedowns",
  "kp",
  "dmg",
  "taken",
  "heal",
  "cc",
  "gold",
  "obj",
  "vision",
  "cs",
] as const;

type ProfileKey = (typeof PROFILE_KEYS)[number];

type WeightRow =
  | "Marksman"
  | "Mage"
  | "Assassin"
  | "Fighter"
  | "Bruiser"
  | "Battlemage"
  | "Tank"
  | "Healer";

// takedowns, kp, dmg, taken, heal, cc, gold (points of 96 in ARAM and Mayhem, divided by 10), then
// what only Summoner's Rift adds: obj, vision, cs
const ROW_WEIGHTS: Record<WeightRow, number[]> = {
  Marksman: [1.7, 1.7, 3.6, 0.6, 0.8, 0.5, 0.7, 1.2, 0.4, 1.4],
  Mage: [1.6, 1.6, 3.6, 0.6, 0.8, 0.8, 0.6, 0.8, 0.5, 1.2],
  Assassin: [1.8, 1.6, 3.6, 0.6, 0.8, 0.4, 0.8, 1, 0.4, 1],
  Fighter: [1.5, 1.5, 2.8, 1.4, 1, 0.6, 0.8, 1.2, 0.4, 1],
  Bruiser: [1.2, 1.2, 2.6, 2, 1.4, 0.6, 0.6, 1.2, 0.4, 1],
  Battlemage: [1.4, 1.4, 3, 1.4, 1, 0.8, 0.6, 0.8, 0.5, 1.2],
  Tank: [1.2, 1.6, 1, 2.6, 1.4, 1.6, 0.2, 0.8, 0.8, 0.5],
  Healer: [1.4, 2, 1, 1, 2.6, 1.2, 0.4, 0.5, 2.2, 0],
};

// Multiple of every threshold of a weight row, applied after the class and champion thresholds are
// blended. Above 1 makes full marks harder; it evens out the share of 90+ scores between rows.
const ROW_THRESHOLD: Record<WeightRow, number> = {
  Marksman: 1.1,
  Mage: 1,
  Assassin: 1.08,
  Fighter: 1.05,
  Bruiser: 1,
  Battlemage: 1,
  Tank: 0.95,
  Healer: 0.9,
};

// The weight row of each build subclass; Standard follows the champion's class
const BUILD_ROW: Partial<Record<BuildStyle, WeightRow>> = {
  Caster: "Mage",
  "Burst Mage": "Mage",
  Poke: "Mage",
  Healer: "Healer",
  "On-Hit": "Marksman",
  Crit: "Marksman",
  Lethality: "Assassin",
  Duelist: "Fighter",
  Bruiser: "Bruiser",
  "Drain Tank": "Bruiser",
  "Battle Tank": "Bruiser",
  Battlemage: "Battlemage",
  Tank: "Tank",
  Engage: "Tank",
};

const CLASS_ROW: Record<AppClass, WeightRow> = {
  Marksman: "Marksman",
  Mage: "Mage",
  Assassin: "Assassin",
  Fighter: "Fighter",
  Tank: "Tank",
  Support: "Healer",
};

// Players who do two jobs need more damage and more taken damage for full marks
const hybridOf = (row: WeightRow) =>
  row === "Bruiser" || row === "Battlemage" ? PROFILE_TUNING.hybrid : 1;

export const isRiftQueue = (queueId?: number | null) => SR_QUEUES.has(queueId ?? 0);

// Numbers the breakdown window quotes in its hints
export const SCORE_RULES = {
  perDeath: DEATHS.perDeath,
  deathLimit: DEATHS.limit,
  tankDeathLimit: DEATHS.tankLimit,
  lowBelow: LOW_STATS.below,
  lowCap: LOW_STATS.cap,
  snowballCap: SNOWBALLS.cap,
  minGames: DATA.minGames,
};

// The choices of the "what is worth how much" card: every class and build subclass with its row
export const CARD_STYLES: { label: string; row: WeightRow }[] = [
  ...Object.entries(CLASS_ROW).map(([name, row]) => ({ label: `${name} (class)`, row })),
  ...Object.entries(BUILD_ROW).flatMap(([name, row]) =>
    row ? [{ label: `${name} (subclass)`, row }] : [],
  ),
];

export interface CardPart {
  key: ProfileKey;
  // Points of 96 the part is worth
  points: number;
  // The value that earns it in full, from the class threshold: a multiple of the team average, a
  // share or per minute; null when the lobby average decides
  full: { value: number; unit: "×" | "%" | "/min" } | null;
}

// Weights and full-credit values of one weight row, read from the same tables as the formula
// (before the champion's own thresholds blend in)
export function weightCard(
  row: WeightRow,
  rift: boolean,
): { parts: CardPart[]; deathLimit: number } {
  const t = PROFILE_TUNING;
  const scale = ROW_THRESHOLD[row];
  const hybrid = hybridOf(row);
  const weights = ROW_WEIGHTS[row].map((w, i) => (i >= 7 && !rift ? 0 : w));
  const total = weights.reduce((a, b) => a + b, 0);
  const full: Record<ProfileKey, CardPart["full"]> = {
    takedowns: { value: t.full.takedowns * scale, unit: "×" },
    kp: { value: KP_CAP * scale * 100, unit: "%" },
    dmg: { value: t.full.dmg * hybrid * scale, unit: "×" },
    taken: { value: t.full.taken * hybrid * scale, unit: "×" },
    heal: { value: t.full.heal * scale, unit: "×" },
    cc: { value: t.cc * (rift ? t.riftCc : 1) * scale, unit: "/min" },
    gold: { value: t.full.gold * scale, unit: "×" },
    obj: null,
    vision: null,
    cs: null,
  };
  return {
    parts: PROFILE_KEYS.flatMap((key, i) =>
      weights[i] > 0 ? [{ key, points: (weights[i] / total) * t.base, full: full[key] }] : [],
    ),
    deathLimit: row === "Tank" ? DEATHS.tankLimit : DEATHS.limit,
  };
}

// The part that takes the weight another part gives up
const mainKeyOf = (row: WeightRow): ProfileKey =>
  row === "Tank" ? "taken" : row === "Healer" ? "heal" : "dmg";

const MINUS_KEYS = new Set<ProfileKey>(["takedowns", "kp", "dmg", "taken", "heal", "cc"]);

const frontOf = (p: ScoreInput) => p.totalDamageTaken + n(p.damageSelfMitigated);

const protectionOf = (p: ScoreInput) =>
  p.healOnTeammates == null && p.shieldedOnTeammates == null
    ? null
    : n(p.healOnTeammates) + n(p.shieldedOnTeammates);

// All healing of the player plus the shields on teammates; the ally-only figure when the match has
// no total
const healOf = (p: ScoreInput) =>
  p.totalHeal == null ? protectionOf(p) : p.totalHeal + n(p.shieldedOnTeammates);

const killCreditOf = (p: ScoreInput) => p.kills + 0.5 * p.assists;

const objectiveTakedownsOf = (p: ScoreInput) =>
  p.dragonTakedowns == null && p.baronTakedowns == null
    ? null
    : n(p.dragonTakedowns) + n(p.baronTakedowns);

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

// The player's multiple of the team average; null when the match has no such data
function teamShare(
  p: ScoreInput,
  mates: ScoreInput[],
  pick: (m: ScoreInput) => number | null | undefined,
): number | null {
  const own = pick(p);
  const total = mates.reduce((sum, m) => sum + n(pick(m)), 0);
  return own == null || total <= 0 ? null : (own * mates.length) / total;
}

const teamKillsOf = (mates: ScoreInput[]) => mates.reduce((sum, m) => sum + m.kills, 0);

// What the match statistics say about the player, shared by the class and the build subclass
function styleStats(p: ScoreInput, mates: ScoreInput[]) {
  const t = PROFILE_TUNING;
  // Two players cannot show who carried which role
  const readable = mates.length >= 3;
  const front = readable ? (teamShare(p, mates, frontOf) ?? 0) : 0;
  const isFront =
    front >= t.frontWithoutItems ||
    (front >= t.front && (p.items ?? []).filter(isTankItem).length >= t.frontItems);
  const damageShare = readable ? teamShare(p, mates, (m) => m.totalDamageDealtToChampions) : null;
  const isDamage = (damageShare ?? 0) >= t.damage;
  const minutes = Math.max(1, n(p.gameDuration) / 60);
  const isSupport =
    readable &&
    !isDamage &&
    (teamShare(p, mates, protectionOf) ?? 0) >= t.support &&
    n(protectionOf(p)) / minutes >= t.supportPerMinute;
  const selfHeal = (m: ScoreInput) =>
    m.totalHeal == null ? null : Math.max(0, m.totalHeal - n(m.healOnTeammates));
  return {
    isFront,
    isDamage,
    isSupport,
    selfHealShare: readable ? teamShare(p, mates, selfHeal) : null,
  };
}

export function playStyle(
  p: ScoreInput,
  mates: ScoreInput[],
  champion: ChampionProfile | undefined,
): { reason: string; style: PlayStyle } {
  const { isFront, isDamage, isSupport, selfHealShare } = styleStats(p, mates);
  const style = classifyPlayStyle({
    championId: p.championId,
    fallbackClass: champion?.class,
    items: p.items ?? [],
    highDamage: isDamage,
    selfHealShare,
    statHealer: isSupport,
    statFront: isFront && !isDamage,
    magicDamage: p.magicDamage,
    physicalDamage: p.physicalDamage,
    trueDamage: p.trueDamage,
  });
  return { reason: style.reason, style };
}

// The threshold group of a queue: ARAM and Mayhem share one table, Summoner's Rift has its own,
// Arena and the rest none
function groupOf(queueId: number | null | undefined): ThresholdGroup | null {
  if (SR_QUEUES.has(queueId ?? 0)) return "rift";
  return queueId === QUEUE_ID_ARAM || MAYHEM_QUEUE_IDS.includes(queueId ?? 0) ? "aram" : null;
}

const field = (name: ThresholdField) => THRESHOLD_FIELDS.indexOf(name);

type Thresholds = Record<"dmg" | "taken" | "heal" | "gold" | "takedowns" | "kp" | "cc", number>;

interface BuildPlan {
  row: WeightRow;
  weights: number[];
  thresholds: Thresholds;
  limit: number;
  // Games behind the champion's own thresholds and their share of the blend; null: class only
  basis: { games: number; weight: number } | null;
}

// Weights and thresholds of one build subclass: the class row, the champion's own data on top
function planFor(
  build: BuildStyle,
  p: ScoreInput,
  cls: AppClass | null,
  rift: boolean,
  table: ThresholdTable | undefined,
): BuildPlan {
  const t = PROFILE_TUNING;
  const group = groupOf(p.queueId);
  // A Support whose build is a mage build (Yuumi, Nami) is still graded as a healer
  const row =
    cls === "Support" && BUILD_ROW[build] === "Mage"
      ? "Healer"
      : (BUILD_ROW[build] ?? (cls ? CLASS_ROW[cls] : "Fighter"));
  const entry =
    group && table ? table.entries[thresholdKey(group, p.championId, build)] : undefined;
  const known = entry && entry[0] >= DATA.minGames ? entry : undefined;

  const weights = ROW_WEIGHTS[row].map((w, i) =>
    // Lane farm is the carry's job, and only Summoner's Rift has objectives, wards and lanes
    i >= 7 && (!rift || (PROFILE_KEYS[i] === "cs" && p.teamPosition === "UTILITY")) ? 0 : w,
  );
  const main = PROFILE_KEYS.indexOf(mainKeyOf(row));
  if (known) {
    // A part the champion usually reaches little in gives its weight to the main part. The main
    // part itself never shrinks: a tank that takes no damage played badly, not "like this champion".
    let freed = 0;
    for (const key of ["taken", "heal"] as const) {
      const i = PROFILE_KEYS.indexOf(key);
      if (i === main) continue;
      const factor = Math.min(1, known[field(key)] / DATA.usual);
      const kept = factor < DATA.dropBelow ? 0 : factor;
      freed += weights[i] * (1 - kept);
      weights[i] *= kept;
    }
    const cc = PROFILE_KEYS.indexOf("cc");
    if (known[field("cc")] < DATA.ccFloor) {
      freed += weights[cc];
      weights[cc] = 0;
    }
    weights[main] += freed;
  }

  // Class threshold to the champion's own: nothing below minGames, all of it from fullGames
  const share = known ? clamp01((known[0] - DATA.minGames) / (DATA.fullGames - DATA.minGames)) : 0;
  const blend = (classValue: number, name: ThresholdField) =>
    (known ? classValue * (1 - share) + (known[field(name)] ?? classValue) * share : classValue) *
    ROW_THRESHOLD[row];
  const hybrid = hybridOf(row);
  const thresholds: Thresholds = {
    dmg: blend(t.full.dmg * hybrid, "dmg"),
    taken: blend(t.full.taken * hybrid, "taken"),
    heal: blend(t.full.heal, row === "Healer" ? "heal90" : "heal"),
    gold: blend(t.full.gold, "gold"),
    takedowns: blend(t.full.takedowns, "takedowns"),
    kp: blend(KP_CAP, "kp"),
    cc: blend(t.cc * (rift ? t.riftCc : 1), "cc"),
  };
  return {
    row,
    weights,
    thresholds,
    limit: row === "Tank" ? DEATHS.tankLimit : DEATHS.limit,
    basis: known ? { games: known[0], weight: share } : null,
  };
}

// How much of the deaths the player's game makes up for: 0 at the team's level, 1 at 1.5 ×
function reliefOf(tank: boolean, p: ScoreInput, mates: ScoreInput[]): number {
  let level: number | null;
  if (tank) {
    const taken = mates.reduce((sum, m) => sum + m.totalDamageTaken, 0);
    const deaths = mates.reduce((sum, m) => sum + m.deaths, 0);
    level =
      taken > 0 ? p.totalDamageTaken / Math.max(1, p.deaths) / (taken / Math.max(1, deaths)) : null;
  } else {
    const shares = [
      teamShare(p, mates, (m) => m.totalDamageDealtToChampions),
      teamShare(p, mates, (m) => m.kills + m.assists),
    ].filter((s): s is number => s != null);
    level = shares.length ? mean(shares) : null;
  }
  return level == null ? 0 : clamp01((level - 1) / (DEATHS.fullRelief - 1));
}

const multikillRates = (queueId: number | null | undefined) =>
  SR_QUEUES.has(queueId ?? 0)
    ? MULTIKILL.rift
    : MAYHEM_QUEUE_IDS.includes(queueId ?? 0)
      ? MULTIKILL.mayhem
      : MULTIKILL.aram;

// Bonus for the multikills of the game, capped; null without one
function multikillOf(p: ScoreInput): { label: string; points: number } | null {
  const rate = multikillRates(p.queueId);
  const extra = (own: number, higher: number) => Math.max(0, own - higher);
  const points =
    extra(p.doubleKills, p.tripleKills) * rate.double +
    extra(p.tripleKills, p.quadraKills) * rate.triple +
    extra(p.quadraKills, p.pentaKills) * rate.quadra +
    Math.max(0, p.pentaKills) * rate.penta;
  const label =
    p.pentaKills > 0
      ? "Penta kill"
      : p.quadraKills > 0
        ? "Quadra kill"
        : p.tripleKills > 0
          ? "Triple kill"
          : p.doubleKills > 0
            ? "Double kill"
            : null;
  return label ? { label, points: Math.min(MULTIKILL.cap, points) } : null;
}

// What a game adds to the threshold table: team multiples, kill share, crowd control per minute
function sampleOf(p: ScoreInput, mates: ScoreInput[]): (number | null)[] {
  const teamKills = teamKillsOf(mates);
  return [
    teamShare(p, mates, (m) => m.totalDamageDealtToChampions),
    teamShare(p, mates, frontOf),
    teamShare(p, mates, healOf),
    teamShare(p, mates, (m) => m.goldEarned),
    teamShare(p, mates, killCreditOf),
    teamKills > 0 ? (p.kills + p.assists) / teamKills : null,
    p.timeCcingOthers == null ? null : p.timeCcingOthers / minutesOf(p),
  ];
}

// The players who took part; an idle one would otherwise inflate everyone else's share
function playingByTeam(participants: ScoreInput[]) {
  // Arena players share kills with their subteam, not with the whole teamId side.
  const team = (p: ScoreInput) => p.subteamId || p.teamId;
  const playing = new Map<number, ScoreInput[]>();
  for (const p of participants) {
    if (isAfk(p)) continue;
    playing.set(team(p), [...(playing.get(team(p)) ?? []), p]);
  }
  return { playing, team };
}

// Games of complete ARAM, Mayhem and Summoner's Rift lobbies as threshold samples. The builds do not
// depend on any table, so the table can be built from its own games.
export function thresholdSamples(
  participants: ScoreInput[],
  champions?: ChampionProfileMap,
): ThresholdSample[] {
  const group = groupOf(participants[0]?.queueId);
  if (!group || participants.every((p) => p.kills === 0) || !completeTwoSidedLobby(participants))
    return [];
  const { playing, team } = playingByTeam(participants);
  return participants
    .filter((p) => !isAfk(p) && n(p.gameDuration) >= AFK.minSeconds)
    .map((p) => {
      const mates = playing.get(team(p)) ?? [p];
      const { style } = playStyle(p, mates, champions?.[p.championId]);
      return { championId: p.championId, group, builds: style.build, values: sampleOf(p, mates) };
    });
}

// The shown score: whole points, the fraction rounding up from .75; 0–100
export function toShown(total: number): number {
  const cents = Math.round(total * 100);
  const whole = Math.floor(cents / 100);
  return Math.max(0, Math.min(100, whole + (cents - whole * 100 >= 75 ? 1 : 0)));
}

function profileBreakdown(
  p: ScoreInput,
  mates: ScoreInput[],
  lobby: { vision: number; cs: number; dmg: number; runnerUpDmg: number; deaths: number },
  champion: ChampionProfile | undefined,
  rift: boolean,
  complete: boolean,
  table: ThresholdTable | undefined,
) {
  const t = PROFILE_TUNING;
  const { style, reason } = playStyle(p, mates, champion);
  const plans = style.build.map((build) => planFor(build, p, style.cls, rift, table));
  const rows = [...new Set(plans.map((plan) => plan.row))];
  const weights = PROFILE_KEYS.map((_, i) => mean(plans.map((plan) => plan.weights[i])));
  const threshold = (name: keyof Thresholds) => mean(plans.map((plan) => plan.thresholds[name]));

  type Part = { value: number; reference: number; ratio: number } | null;
  const part = (value: number | null | undefined, reference: number): Part =>
    value == null
      ? null
      : { value, reference, ratio: reference > 0 ? clamp01(value / reference) : 0 };
  const fromTeam = (pick: (m: ScoreInput) => number | null | undefined, full: number): Part => {
    const own = pick(p);
    const average = mates.reduce((sum, m) => sum + n(pick(m)), 0) / mates.length;
    return part(own, average * full);
  };
  const teamKills = teamKillsOf(mates);
  const objectives = [
    fromTeam((m) => m.damageToObjectives, t.full.dmg),
    fromTeam(objectiveTakedownsOf, t.full.dmg),
  ].flatMap((o) => (o && o.reference > 0 ? [o.ratio] : []));
  let taken = fromTeam(frontOf, threshold("taken"));
  // On Summoner's Rift a tank pushes as well as fights: the better of the two counts
  if (rift && taken && rows.includes("Tank")) {
    const pushed = fromTeam((m) => m.damageToObjectives, t.full.taken * ROW_THRESHOLD.Tank);
    if (pushed && pushed.reference > 0)
      taken = { ...taken, ratio: Math.max(taken.ratio, pushed.ratio) };
  }
  const parts: Record<ProfileKey, Part> = {
    takedowns: fromTeam(killCreditOf, threshold("takedowns")),
    kp: part(teamKills > 0 ? (p.kills + p.assists) / teamKills : 0, threshold("kp")),
    dmg: fromTeam((m) => m.totalDamageDealtToChampions, threshold("dmg")),
    taken,
    heal: fromTeam(healOf, threshold("heal")),
    cc: part(p.timeCcingOthers == null ? null : p.timeCcingOthers / minutesOf(p), threshold("cc")),
    gold: fromTeam((m) => m.goldEarned, threshold("gold")),
    obj: objectives.length
      ? part(objectives.reduce((a, b) => a + b, 0) / objectives.length, 1)
      : null,
    vision: part(
      p.visionScore == null ? null : p.visionScore / minutesOf(p),
      lobby.vision / minutesOf(p),
    ),
    cs: part(p.cs == null ? null : p.cs / minutesOf(p), lobby.cs / minutesOf(p)),
  };

  // A part without data or a benchmark drops out and the others share its weight. It stays in
  // `parts`, so the players who do have a benchmark can still be placed against this one.
  const active = PROFILE_KEYS.flatMap((key, i) => {
    const measured = parts[key];
    return weights[i] > 0 && measured && measured.reference > 0
      ? [{ key, weight: weights[i], ...measured }]
      : [];
  });
  const total = active.reduce((sum, a) => sum + a.weight, 0);
  const components: ScoreComponent[] = active.map((a) => {
    const weight = (a.weight / total) * t.base;
    const unit = a.key === "obj" ? { unit: "%" } : a.key === "cc" ? { unit: "s / min" } : {};
    return { ...a, ...unit, weight, points: weight * a.ratio ** t.curve };
  });

  const multikill = multikillOf(p);
  const hits = p.snowballsHit;
  const snowballs =
    hits != null && groupOf(p.queueId) === "aram"
      ? { hits, points: Math.min(SNOWBALLS.cap, Math.max(0, hits) * SNOWBALLS.perHit) }
      : null;
  let carry: ScoreBreakdown["carry"] = null;
  if (p.totalDamageDealtToChampions >= lobby.dmg && lobby.runnerUpDmg > 0) {
    const lead = p.totalDamageDealtToChampions / lobby.runnerUpDmg;
    const points = carryOf(lead, t.carry);
    if (points > 0) carry = { lead, points };
  }

  // Deaths above what the team and the lobby usually die; not in Arena
  let deaths: ScoreBreakdown["deaths"] = null;
  if (!isArenaQueue(p.queueId)) {
    const norm = Math.max(mean(mates.map((m) => m.deaths)), lobby.deaths);
    const over = Math.max(0, p.deaths - norm) * DEATHS.perDeath;
    const relief = mean(plans.map((plan) => reliefOf(plan.row === "Tank", p, mates)));
    const points = mean(plans.map((plan) => Math.min(plan.limit, over))) * (1 - relief);
    deaths = { count: p.deaths, norm, relief, points };
  }
  const lowParts = components.flatMap((c) =>
    MINUS_KEYS.has(c.key) && c.ratio < LOW_STATS.below
      ? [
          {
            key: c.key,
            points: (c.weight * (LOW_STATS.below - c.ratio) * LOW_STATS.factor) / LOW_STATS.below,
          },
        ]
      : [],
  );
  const lowTotal = Math.min(
    LOW_STATS.cap,
    lowParts.reduce((sum, l) => sum + l.points, 0),
  );
  const lowStats = lowTotal > 0 ? { points: lowTotal, parts: lowParts } : null;

  const raw =
    components.reduce((sum, term) => sum + term.points, 0) +
    (carry?.points ?? 0) +
    (multikill?.points ?? 0) +
    (snowballs?.points ?? 0) -
    (deaths?.points ?? 0) -
    lowTotal;
  const afk = complete && isAfk(p);
  const basis = plans.find((plan) => plan.basis)?.basis ?? null;
  const breakdown: ScoreBreakdown = {
    version: SCORE_FORMULA_VERSION,
    queueId: p.queueId ?? undefined,
    cls: rows.join("/"),
    styleLabel: reason,
    style: {
      cls: style.cls,
      official: style.official,
      build: style.build,
      damage: style.damage,
      rows,
    },
    basis,
    components,
    multikill,
    carry,
    snowballs,
    deaths,
    lowStats,
    flags: { afk },
    raw,
    score: Math.min(afk ? 10 : 100, toShown(raw)),
    badge: null,
  };
  const measured: Partial<Record<ScoreComponentKey, Part>> = parts;
  return { breakdown, measured };
}

function profileBreakdowns(
  participants: ScoreInput[],
  champions: ChampionProfileMap | undefined,
  complete: boolean,
  table: ThresholdTable | undefined,
): Map<number, ScoreBreakdown> {
  const { playing, team } = playingByTeam(participants);
  const { top, second } = topTwo(participants.map((p) => p.totalDamageDealtToChampions));
  const awake = participants.filter((p) => !isAfk(p));
  const lobby = {
    vision: Math.max(0, ...participants.map((p) => n(p.visionScore))),
    cs: Math.max(0, ...participants.map((p) => n(p.cs))),
    dmg: top,
    runnerUpDmg: second,
    deaths: awake.length ? mean(awake.map((p) => p.deaths)) : 0,
  };
  const rift = SR_QUEUES.has(participants[0].queueId ?? 0);
  const scored = participants.map((p) => ({
    id: p.participantId,
    ...profileBreakdown(
      p,
      playing.get(team(p)) ?? [p],
      lobby,
      champions?.[p.championId],
      rift,
      complete,
      table,
    ),
  }));
  // A place compares everyone's measured value, also players whose profile gives it no weight
  if (complete) {
    for (const { breakdown } of scored) {
      for (const c of breakdown.components) {
        const peers = scored.map((s) => s.measured[c.key]);
        if (peers.every((peer) => peer)) {
          c.rank = 1 + peers.filter((peer) => peer && peer.value > c.value).length;
        }
      }
    }
  }
  return new Map(scored.map((s) => [s.id, s.breakdown]));
}

// The active score. Custom games and lobbies without a single kill are practice, not matches, and
// get no score.
export function computeMatchScoreBreakdowns(
  participants: ScoreInput[],
  champions?: ChampionProfileMap,
  thresholds?: ThresholdTable,
): Map<number, ScoreBreakdown> {
  if (participants.length === 0) return new Map();
  if (participants[0].queueId === 0 || participants.every((p) => p.kills === 0)) return new Map();
  const arena = isArenaQueue(participants[0].queueId);
  const lobby = arena ? completeArenaLobby(participants) : null;
  const complete = !arena && completeTwoSidedLobby(participants);
  const breakdowns = profileBreakdowns(
    participants,
    champions,
    lobby != null || complete,
    thresholds,
  );
  if (lobby) {
    const won = (p: ScoreInput) => arenaVictory(lobby, p.placement) === true;
    assignBadges(participants, breakdowns, false, true, won);
  } else if (complete) {
    assignBadges(participants, breakdowns, true, true);
  }
  return breakdowns;
}

export function computeMatchScores(
  participants: ScoreInput[],
  champions?: ChampionProfileMap,
  thresholds?: ThresholdTable,
): Map<number, PlayerScore> {
  const scores = new Map<number, PlayerScore>();
  for (const [id, b] of computeMatchScoreBreakdowns(participants, champions, thresholds)) {
    scores.set(id, { score: b.score, raw: b.raw, badge: b.badge, breakdown: b });
  }
  return scores;
}

// FNV-1a over every number that shapes a score. Part of the startup recompute key, so changing a
// weight, benchmark or scale rescoring stored games without anyone remembering to bump a version.
export function scoreConfigHash(thresholds?: ThresholdTable): string {
  return fnv([
    [MULTIKILL, SNOWBALLS, DEATHS, LOW_STATS, DATA],
    [CARRY_KNEE, CARRY_SPAN, AFK, KP_CAP],
    [[...SR_QUEUES], [...ARENA_QUEUE_IDS], arenaLobbyShapes],
    [PROFILE_TUNING, ROW_WEIGHTS, ROW_THRESHOLD, BUILD_ROW, CLASS_ROW],
    styleListsHash(),
    thresholds ?? null,
  ]);
}

// The lists the build subclasses come from. The threshold table stores it, so a changed list
// shows that the table needs building again.
export function styleListsHash(): string {
  return fnv([
    STYLE_TUNING,
    [...SITUATIONAL_ITEMS],
    [...TANK_ITEMS],
    ITEM_KINDS,
    WIKI_ROLES,
    SPECIALIST_CLASS,
    [...DRAIN_TANK_IDS],
  ]);
}

function fnv(value: unknown): string {
  const text = JSON.stringify(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
