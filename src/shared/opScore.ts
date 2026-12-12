import { ARENA_QUEUE_IDS, isArenaQueue, MAYHEM_QUEUE_IDS, QUEUE_ID_ARAM } from "./queues.ts";
import { CHAMPION_CC, TYPICAL_CC } from "./champion-cc.ts";
import { traitConfig } from "./champion-traits.ts";
import {
  arenaPillarBreakdowns,
  applyPillars,
  ratingConfig,
  ratingStyleConfig,
  type PillarScore,
  type RatingMode,
  type TempoEvidence,
} from "./rift-rating.ts";
export function ratingMode(queue?: number | null): RatingMode | null {
  if (queue != null && MAYHEM_QUEUE_IDS.includes(queue)) return "mayhem";
  if (queue === QUEUE_ID_ARAM) return "aram";
  if (queue === 480) return "swiftplay";
  return queue === 400 || queue === 420 || queue === 440 ? "rift" : null;
}

// Shared between the main process (insert-time scoring + migration backfill)
// and the renderer (full-scoreboard scoring).
//
// Scoring systems, picked by queue (see scoreSystemFor):
//   aram    — ARAM, ARAM Mayhem, Mayhem Classic: one long teamfight, graded by class
//   sr      — Summoner's Rift: graded by role first, class second
//   arena   — Arena in every lobby shape (8x2, 6x3, 4x2...), placement is the strongest signal
//   generic — every other queue (co-op, URF, rotating modes): class-weighted lobby benchmarks
//
// Stored scores are recomputed at startup whenever the code version or the hash of every number
// below changes (scoreConfigHash), so tuning a weight needs no manual version bump. Settings →
// Repair rescores unconditionally, which is the way out when stored values went stale.
export const SCORE_FORMULA_VERSION = 17;

// championId → Data Dragon class tag ("Assassin" | "Fighter" | "Mage" |
// "Marksman" | "Support" | "Tank"). Supplied by the caller from live champion
// data; champions missing from the map score with the system's default weights.
export type ChampionClassMap = Record<number, string | undefined>;

export type ScoreBadge = "MVP" | "ACE" | null;

export type ScoreSystem = "aram" | "sr" | "arena" | "generic";

const ARAM_QUEUES = new Set([65, 100, 450, ...MAYHEM_QUEUE_IDS]);
const SR_QUEUES = new Set([400, 420, 430, 440, 480, 490, 700]);

export function scoreSystemFor(queueId?: number | null): ScoreSystem {
  if (queueId == null) return "generic";
  if (ARAM_QUEUES.has(queueId)) return "aram";
  if (SR_QUEUES.has(queueId)) return "sr";
  if (isArenaQueue(queueId)) return "arena";
  return "generic";
}

export interface PlayerScore {
  breakdown?: ScoreBreakdown;
  score: number;
  // Unclamped, unrounded total. Stored alongside `score` purely as an ordering
  // key: `score` tops out at 10 and rounds to 0.1, so sorting on it leaves the
  // whole top of a score-sorted list to the secondary sort. Never display it;
  // it can exceed 10 and fall below 1.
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
  totalHeal: number;
  win: boolean;
  // Missing measurements are optional so older or incomplete lobbies can still be scored.
  tempo?: TempoEvidence;
  runes?: Array<number | null>;
  primaryStyle?: number | null;
  secondaryStyle?: number | null;
  items?: number[] | null;
  augments?: number[] | null;
  magicDamageToChampions?: number | null;
  physicalDamageToChampions?: number | null;
  trueDamageToChampions?: number | null;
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
  damageDealtToTurrets?: number | null;
  firstBlood?: boolean | null;
  objectivesStolen?: number | null;
  turretTakedowns?: number | null;
  secondsDead?: number | null;
  soloKills?: number | null;
  outnumberedKills?: number | null;
  saveAllyFromDeath?: number | null;
  largeShutdownsConceded?: number | null;
  wardsPlaced?: number | null;
  wardsKilled?: number | null;
  controlWardsPlaced?: number | null;
  dragonTakedowns?: number | null;
  baronTakedowns?: number | null;
  voidMonsterKill?: number | null;
  turretPlatesTaken?: number | null;
  // Null distinguishes a missing measurement from zero on normalized historical rows.
  allyProtection?: number | null;
  // Arena: the duo/trio this player belongs to, and where that team finished (1 = best)
  subteamId?: number | null;
  placement?: number | null;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const n = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export type ScoreComponentKey =
  | "kda"
  | "kp"
  | "dmg"
  | "taken"
  | "heal"
  | "gold"
  | "laneLead"
  | "cc"
  | "cs"
  | "vision"
  | "obj"
  | "tower"
  | "uptime"
  | "placement"
  | "contrib";

// One weighted term of the score. `points` and `weight` are post-scale, so
// across a breakdown they sum to `raw` (with the bonuses) and read as
// "earned X of a possible Y".
export interface ScoreComponent {
  key: ScoreComponentKey;
  // The player's stat: KDA ratio for "kda", a 0–1 fraction for "kp", "contrib" and
  // "placement", per-minute rates for "cs" and "vision", raw totals for the rest.
  value: number;
  // The value that earns full credit: a fixed cap, a role benchmark, or the lobby max.
  reference: number;
  referenceRank?: 1 | 2;
  ratio: number;
  weight: number;
  points: number;
  unit?: string;
  rank?: number;
}

export interface ScoreBreakdown {
  roleLabel?: string;
  subclass?: string;
  pillars?: PillarScore[];
  // Always empty: match tags were removed, the field stays in the stored format.
  tags?: [];
  bonusesTotal?: number;
  impactTotal?: number;
  version?: number;
  variant?: "transitional" | "pillars";
  system: ScoreSystem;
  // Class (aram, arena) or role (sr) whose weights were used; null means the system default.
  cls: string | null;
  styleLabel?: string;
  components: ScoreComponent[];
  multikill: { label: string; points: number } | null;
  // Damage-dominance bonus. Null for everyone but the top damage dealer (of the lobby, or of the
  // team in Arena), and for a leader whose margin doesn't reach the knee. `lead` is the multiple
  // of the second-best damage.
  carry: { lead: number; points: number } | null;
  // Smaller bonuses: first blood, objective steals, a first-place finish.
  extras: Array<{ label: string; points: number }>;
  // Win bonus points (0 on a loss).
  win: number;
  // Calibration offset: the points the rows above don't account for. 0 for the generic formula.
  adjust: number;
  impact?: Array<{ label: string; points: number }>;
  flags: { afk: boolean; lowSample: boolean; consistencyFallback: boolean };
  // Unrounded total before display bounds, used for ranking and badges.
  raw: number;
  score: number;
  badge: ScoreBadge;
  lobbyRank?: { place: number; size: number };
  // The queue the score is ranked against
  queueId?: number;
  transfers?: {
    key: ScoreComponentKey;
    reason: "profile" | "measurement" | "low-impact";
    weight: number;
  }[];
}

const ratingPillarIds = ["combat", "survival", "support", "objectives", "consistency"];
const isRatingScore = (score: number) => Number.isInteger(score) && score >= 0 && score <= 100;
const isRatingBonus = (bonus: { label: string; points: number }) =>
  bonus && typeof bonus.label === "string" && Number.isFinite(bonus.points);

function flagsFromNames(names: readonly string[]): ScoreBreakdown["flags"] {
  return {
    afk: names.includes("afk"),
    lowSample: names.includes("low-sample"),
    consistencyFallback: false,
  };
}

export function readRating(json?: string | null): ScoreBreakdown | null {
  if (!json) return null;
  try {
    const value = JSON.parse(json);
    if (
      value?.version !== SCORE_FORMULA_VERSION ||
      !isRatingScore(value.score) ||
      !Number.isFinite(value.raw) ||
      ![null, "MVP", "ACE"].includes(value.badge) ||
      !Array.isArray(value.components) ||
      !Array.isArray(value.extras)
    )
      return null;

    if (Array.isArray(value.flags)) {
      if (!value.flags.every((flag: unknown) => typeof flag === "string")) return null;
      value.flags = flagsFromNames(value.flags);
    } else if (
      typeof value.flags?.afk !== "boolean" ||
      typeof value.flags.lowSample !== "boolean" ||
      typeof value.flags.consistencyFallback !== "boolean"
    ) {
      return null;
    }

    const rank = value.lobbyRank;
    if (
      rank !== undefined &&
      (!Number.isInteger(rank?.place) ||
        !Number.isInteger(rank?.size) ||
        rank.place < 1 ||
        rank.place > rank.size)
    )
      return null;

    if (value.variant === "transitional") {
      if (
        !value.components.every(
          (component: ScoreComponent) =>
            component &&
            typeof component.key === "string" &&
            [component.value, component.reference, component.weight, component.points].every(
              Number.isFinite,
            ),
        ) ||
        !value.extras.every(isRatingBonus) ||
        (value.impact !== undefined &&
          (!Array.isArray(value.impact) || !value.impact.every(isRatingBonus))) ||
        (value.multikill != null && !isRatingBonus(value.multikill)) ||
        (value.carry != null &&
          (!Number.isFinite(value.carry.lead) || !Number.isFinite(value.carry.points))) ||
        !Number.isFinite(value.win) ||
        !Number.isFinite(value.adjust) ||
        (value.transfers !== undefined &&
          (!Array.isArray(value.transfers) ||
            !value.transfers.every(
              (transfer: NonNullable<ScoreBreakdown["transfers"]>[number]) =>
                transfer && typeof transfer.key === "string" && Number.isFinite(transfer.weight),
            ))) ||
        value.tags !== undefined
      )
        return null;
      return value;
    }
    if (value.variant !== "pillars") return null;

    if (
      !Array.isArray(value.pillars) ||
      value.pillars.length !== ratingPillarIds.length ||
      !value.pillars.every(
        (p: PillarScore) =>
          p &&
          ratingPillarIds.includes(p.id) &&
          Number.isFinite(p.weight) &&
          (p.score === null ? p.weight === 0 : p.weight > 0 && isRatingScore(p.score)) &&
          (p.estimated === undefined || typeof p.estimated === "boolean") &&
          (p.note === undefined || typeof p.note === "string"),
      ) ||
      new Set(value.pillars.map((p: PillarScore) => p.id)).size !== ratingPillarIds.length ||
      !Array.isArray(value.tags) ||
      typeof value.roleLabel !== "string" ||
      !Number.isFinite(value.bonusesTotal) ||
      !Number.isFinite(value.impactTotal)
    )
      return null;
    return value;
  } catch {
    // Older and damaged imports can still display the numeric score.
    return null;
  }
}

// ---- Tuning -------------------------------------------------------------------------------------
//
// curve: every component is ratio^curve, which spreads the middle of the range.
// anchors: three [sum, score] points the weighted sum is mapped through with straight lines, so a
// sum at the 6th percentile of real games reads 2.0, the median reads 6.0 and the 95th percentile
// reads 9.0. A plain multiplier can't do that: the weighted sum bunches at the top (even a weak
// player earns partial credit on every component), so fixing the median alone leaves the bottom
// of the scale empty. scripts/calibrate-scores.mjs reproduces the numbers. Arena has one set per
// lobby shape, "<teams>x<teamSize>", because placement and damage spread differ between them.
type Anchors = [[number, number], [number, number], [number, number]];
// classShift: a per-class nudge to the weighted sum so every class has the same median (Fighters
// would otherwise land a point under Tanks). Fitted on 1839 ARAM, 83 Rift and 649 six-team Arena
// games with class weights. 8x2 and 4x2 lobbies had too few games (5 and 0) to fit, so they use the
// 6x3 set until enough are stored; rerun the script then.
export const SCORE_TUNING = {
  aram: {
    curve: 1.3,
    classShift: {
      Fighter: 0.446,
      Assassin: 0.028,
      Mage: -0.074,
      Tank: -0.225,
      Marksman: -0.067,
      Support: -0.311,
    } as Record<string, number>,
    anchors: [
      [3.464, 2],
      [5.633, 6],
      [8.508, 9],
    ] as Anchors,
  },
  sr: {
    curve: 1.3,
    anchors: [
      [2.87, 2],
      [4.895, 6],
      [7.977, 9],
    ] as Anchors,
  },
  arena: {
    curve: 1.3,
    classShift: {
      Tank: -0.6,
      Marksman: 0.001,
      Fighter: 0.396,
      Mage: -0.241,
      Support: -0.116,
      Assassin: 0.341,
    } as Record<string, number>,
    anchors: {
      default: [
        [2.069, 2],
        [4.921, 6],
        [9.304, 9],
      ] as Anchors,
    } as Record<string, Anchors>,
  },
};

// Straight-line map through the anchors: the lower pair below the median, the upper pair above it,
// each extended past its end.
function calibrate(sum: number, anchors: Anchors): { k: number; c: number } {
  const [a, b, d] = anchors;
  const [[x1, y1], [x2, y2]] = sum <= b[0] ? [a, b] : [b, d];
  const k = (y2 - y1) / (x2 - x1);
  return { k, c: y1 - k * x1 };
}

// Bonus sizes, added before scaling
const MULTIKILL_BONUS = { penta: 0.6, quadra: 0.45, triple: 0.3, double: 0.15 };
const WIN_BONUS = 0.6;
const ARENA_WIN_BONUS = 0.4; // "win" in Arena is the top half, so placement already says most of it
const FIRST_PLACE_BONUS = 0.5;
const FIRST_BLOOD_BONUS = 0.1;
const OBJECTIVE_STEAL_BONUS = 0.15;
// The damage leader is compared against the runner-up: a 20% lead is the floor and a 70% lead
// earns the whole bonus.
const CARRY_KNEE = 1.2;
const CARRY_SPAN = 0.5;
const CARRY_MAX = { lobby: 0.6, sr: 0.5, arena: 0.4 };
// Below this many seconds a game is flagged low-sample
const LOW_SAMPLE_SECONDS = { aram: 600, sr: 900 };
// A player with almost no damage and gold per minute was not playing
const AFK = { aram: { dmg: 40, gold: 120 }, sr: { dmg: 40, gold: 110 }, minSeconds: 360 };

const KDA_CAP = 8;
const KP_CAP = 0.9;

// ---- Weights ------------------------------------------------------------------------------------
// Every row of a table sums to the same constant, so different classes and roles stay comparable.

const ARAM_KEYS = ["kda", "kp", "dmg", "taken", "heal", "cc", "gold"] as const;
// Sum 9.8. ARAM is a constant teamfight: participation and damage weigh most, gold least, healing
// and crowd control more than on the Rift. Healing is 0 for classes that don't heal (assassins,
// marksmen, mages), and a 0 weight drops the row from the breakdown. Tanks are graded on soaking and CC, supports on
// healing/shielding and participation.
const ARAM_WEIGHTS: Record<string, number[]> = {
  Assassin: [2.5, 2.4, 2.7, 0.5, 0, 0.5, 1.2],
  Marksman: [2.1, 2.3, 3.0, 0.6, 0, 0.4, 1.4],
  Mage: [2.1, 2.6, 3.0, 0.6, 0, 0.6, 0.9],
  Fighter: [2.1, 2.3, 2.4, 1.3, 0.5, 0.7, 0.5],
  Tank: [1.8, 2.4, 1.8, 2.1, 0.3, 1.2, 0.2],
  Support: [2.0, 2.8, 1.4, 0.7, 1.6, 0.9, 0.4],
  default: [2.1, 2.4, 2.5, 1.0, 0.7, 0.6, 0.5],
};

const SR_KEYS = ["kda", "kp", "cs", "gold", "dmg", "taken", "vision", "heal", "obj"] as const;
// Sum 9.8. The role decides what is expected of a player; class only nudges it (SR_CLASS_MOD).
const SR_ROLE_WEIGHTS: Record<string, number[]> = {
  TOP: [1.7, 1.0, 1.5, 1.0, 1.6, 0.8, 0.4, 0, 1.8],
  JUNGLE: [1.5, 2.0, 0.9, 0.8, 1.1, 0.7, 0.8, 0, 2.0],
  MIDDLE: [1.7, 1.4, 1.5, 1.1, 2.0, 0.3, 0.5, 0, 1.3],
  BOTTOM: [1.7, 1.3, 1.7, 1.2, 2.1, 0.3, 0.4, 0, 1.1],
  UTILITY: [1.7, 2.3, 0.1, 0.4, 0.5, 0.8, 2.4, 1.2, 0.4],
};
// Per-minute values that earn full credit, by role: about the 90th percentile of real Rift games
const SR_BENCH: Record<string, { cs: number; gold: number; vision: number }> = {
  TOP: { cs: 8.0, gold: 520, vision: 1.2 },
  JUNGLE: { cs: 7.0, gold: 500, vision: 1.6 },
  MIDDLE: { cs: 8.2, gold: 540, vision: 1.2 },
  BOTTOM: { cs: 8.6, gold: 560, vision: 1.1 },
  UTILITY: { cs: 1.5, gold: 380, vision: 3.0 },
};
const SR_ROLE_LABEL: Record<string, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MIDDLE: "Mid",
  BOTTOM: "Bot",
  UTILITY: "Support",
};
// Multipliers of ±8–15% on a role's weights; the row is renormalised afterwards
const SR_CLASS_MOD: Record<string, Partial<Record<(typeof SR_KEYS)[number], number>>> = {
  Tank: { taken: 1.15, dmg: 0.9, kda: 0.95 },
  Support: { heal: 1.12, vision: 1.1, kp: 1.05 },
  Assassin: { kda: 1.1, dmg: 1.08, taken: 0.9 },
  Mage: { dmg: 1.08, taken: 0.9 },
  Marksman: { dmg: 1.08, taken: 0.9, cs: 1.05 },
  Fighter: { taken: 1.08, obj: 1.05 },
};
const SR_SUM = 9.8;

const ARENA_KEYS = ["kda", "dmg", "taken", "heal", "cc", "gold", "contrib"] as const;
// Sum 6.8, plus a fixed placement weight, for the same 9.8 total as the other systems.
const ARENA_PLACEMENT_WEIGHT = 3.0;
const ARENA_WEIGHTS: Record<string, number[]> = {
  Assassin: [1.5, 1.9, 0.4, 0, 0.3, 0.8, 1.9],
  Marksman: [1.1, 2.05, 0.5, 0, 0.3, 1.05, 1.8],
  Mage: [1.1, 2.05, 0.5, 0, 0.4, 0.95, 1.8],
  Fighter: [1.1, 1.6, 0.9, 0.4, 0.5, 0.5, 1.8],
  Tank: [0.9, 1.1, 1.5, 0.2, 0.9, 0.3, 1.9],
  Support: [1.0, 0.9, 0.7, 1.3, 0.6, 0.4, 1.9],
  default: [1.1, 1.6, 0.7, 0.4, 0.4, 0.6, 2.0],
};

// ---- Shared pieces --------------------------------------------------------------------------------

interface Comp {
  key: ScoreComponentKey;
  value: number;
  reference: number;
  weight: number;
}

function multikillOf(p: ScoreInput): { label: string; unscaled: number } | null {
  if (p.pentaKills > 0) return { label: "Penta kill", unscaled: MULTIKILL_BONUS.penta };
  if (p.quadraKills > 0) return { label: "Quadra kill", unscaled: MULTIKILL_BONUS.quadra };
  if (p.tripleKills > 0) return { label: "Triple kill", unscaled: MULTIKILL_BONUS.triple };
  if (p.doubleKills > 0) return { label: "Double kill", unscaled: MULTIKILL_BONUS.double };
  return null;
}

// Carry bonus from the leader's multiple of the runner-up; 0 below the knee
function carryOf(lead: number, max: number): number {
  return clamp01((lead - CARRY_KNEE) / CARRY_SPAN) * max;
}

function assemble(args: {
  system: ScoreSystem;
  p: ScoreInput;
  cls: string | null;
  comps: Comp[];
  curve: number;
  anchors: Anchors;
  carry: { lead: number; unscaled: number } | null;
  win: number;
  extras: Array<{ label: string; unscaled: number }>;
  flags: string[];
  // Added to the sum before calibration so every class has the same median (SCORE_TUNING.*.classShift)
  shift: number;
}): ScoreBreakdown {
  const { p, curve } = args;
  let sum = 0;
  // A weight of 0 means the stat is not part of this class's or role's job: it is left out of the
  // breakdown entirely instead of showing up as a row that can only score nothing
  const parts = args.comps
    .filter((c) => c.weight > 0)
    .map((c) => {
      const ratio = clamp01(c.value / c.reference);
      const unscaled = c.weight * ratio ** curve;
      sum += unscaled;
      return { c, ratio, unscaled };
    });
  const mk = multikillOf(p);
  if (mk) sum += mk.unscaled;
  if (args.carry) sum += args.carry.unscaled;
  for (const e of args.extras) sum += e.unscaled;
  sum += args.win + args.shift;

  // k scales every point so the breakdown reads in score units; c is what is left over from the
  // straight-line calibration (plus the class shift), shown as one adjustment row so the rows
  // still add up to `raw`
  const { k, c } = calibrate(sum, args.anchors);
  const components: ScoreComponent[] = parts.map(({ c: comp, ratio, unscaled }) => ({
    key: comp.key,
    value: comp.value,
    reference: comp.reference,
    ratio,
    weight: comp.weight * k,
    points: unscaled * k,
  }));
  const raw = sum * k + c;
  const afk = args.flags.includes("afk");
  return {
    system: args.system,
    cls: args.cls,
    components,
    multikill: mk ? { label: mk.label, points: mk.unscaled * k } : null,
    carry:
      args.carry && args.carry.unscaled > 0
        ? { lead: args.carry.lead, points: args.carry.unscaled * k }
        : null,
    extras: args.extras.map((e) => ({ label: e.label, points: e.unscaled * k })),
    win: args.win * k,
    adjust: c + args.shift * k,
    flags: flagsFromNames(args.flags),
    raw,
    score: afk ? 1 : Math.min(10, Math.max(1, Math.round(raw * 10) / 10)),
    badge: null,
  };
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

function isAfk(p: ScoreInput, limit: { dmg: number; gold: number }): boolean {
  const sec = n(p.gameDuration);
  if (sec < AFK.minSeconds) return false;
  const min = sec / 60;
  return n(p.totalDamageDealtToChampions) / min < limit.dmg && n(p.goldEarned) / min < limit.gold;
}

// Healing and shielding of allies. Games stored from the client have none of it (every value is a
// default 0), so a lobby with no ally data at all falls back to total healing, self-healing
// included, rather than grading everyone on a column of zeros.
function supportStat(participants: ScoreInput[]): (p: ScoreInput) => number {
  const ally = (p: ScoreInput) => n(p.healOnTeammates) + n(p.shieldedOnTeammates);
  const haveAlly = participants.some((p) => ally(p) > 0);
  return (p) => (haveAlly ? ally(p) : n(p.totalHeal));
}

function pickWeights(table: Record<string, number[]>, cls: string | undefined) {
  const known = cls && table[cls] ? cls : null;
  return { cls: known, weights: table[known ?? "default"] };
}

// ---- ARAM ---------------------------------------------------------------------------------------

function aramBreakdowns(
  participants: ScoreInput[],
  classes: ChampionClassMap | undefined,
): Map<number, ScoreBreakdown> {
  const { curve, anchors } = SCORE_TUNING.aram;
  // Healing and shielding of allies; falls back to total healing when the lobby has no ally data
  const support = supportStat(participants);
  const max = { dmg: 1, taken: 1, heal: 1, cc: 1, gold: 1 };
  const teamKills = new Map<number, number>();
  for (const p of participants) {
    max.dmg = Math.max(max.dmg, p.totalDamageDealtToChampions);
    max.taken = Math.max(max.taken, p.totalDamageTaken);
    max.heal = Math.max(max.heal, support(p));
    max.cc = Math.max(max.cc, n(p.timeCcingOthers));
    max.gold = Math.max(max.gold, p.goldEarned);
    teamKills.set(p.teamId, (teamKills.get(p.teamId) ?? 0) + p.kills);
  }
  const { second: runnerUp } = topTwo(participants.map((p) => p.totalDamageDealtToChampions));

  const out = new Map<number, ScoreBreakdown>();
  for (const p of participants) {
    const kda = (p.kills + p.assists) / Math.max(p.deaths, 1);
    const tk = teamKills.get(p.teamId) ?? 0;
    const kp = tk > 0 ? (p.kills + p.assists) / tk : 0;
    const { cls, weights } = pickWeights(ARAM_WEIGHTS, classes?.[p.championId]);
    const values: Record<(typeof ARAM_KEYS)[number], [number, number]> = {
      kda: [kda, KDA_CAP],
      kp: [kp, KP_CAP],
      dmg: [p.totalDamageDealtToChampions, max.dmg],
      taken: [p.totalDamageTaken, max.taken],
      heal: [support(p), max.heal],
      cc: [n(p.timeCcingOthers), max.cc],
      gold: [p.goldEarned, max.gold],
    };
    const comps = ARAM_KEYS.map((key, i) => ({
      key,
      value: values[key][0],
      reference: values[key][1],
      weight: weights[i],
    }));
    const leads = p.totalDamageDealtToChampions >= max.dmg && runnerUp > 0;
    const lead = leads ? p.totalDamageDealtToChampions / runnerUp : 0;
    const flags: string[] = [];
    if (isAfk(p, AFK.aram)) flags.push("afk");
    if (n(p.gameDuration) > 0 && n(p.gameDuration) < LOW_SAMPLE_SECONDS.aram)
      flags.push("low-sample");
    out.set(
      p.participantId,
      assemble({
        system: "aram",
        p,
        cls,
        comps,
        curve,
        anchors,
        carry: leads ? { lead, unscaled: carryOf(lead, CARRY_MAX.lobby) } : null,
        win: p.win ? WIN_BONUS : 0,
        extras: p.firstBlood ? [{ label: "First blood", unscaled: FIRST_BLOOD_BONUS }] : [],
        flags,
        shift: (cls && SCORE_TUNING.aram.classShift[cls]) || 0,
      }),
    );
  }
  return out;
}

// ---- Summoner's Rift ------------------------------------------------------------------------------

// Mean of the five roles, for games where the client reported no position
function flexRole() {
  const roles = Object.keys(SR_ROLE_WEIGHTS);
  const weights = SR_KEYS.map(
    (_, i) => roles.reduce((s, r) => s + SR_ROLE_WEIGHTS[r][i], 0) / roles.length,
  );
  const mean = (f: (b: (typeof SR_BENCH)[string]) => number) =>
    roles.reduce((s, r) => s + f(SR_BENCH[r]), 0) / roles.length;
  return {
    weights,
    bench: { cs: mean((b) => b.cs), gold: mean((b) => b.gold), vision: mean((b) => b.vision) },
  };
}

function srWeights(role: string | undefined, cls: string | undefined) {
  const base = role && SR_ROLE_WEIGHTS[role] ? SR_ROLE_WEIGHTS[role] : flexRole().weights;
  const mod = (cls && SR_CLASS_MOD[cls]) || {};
  const adjusted = base.map((w, i) => w * (mod[SR_KEYS[i]] ?? 1));
  const total = adjusted.reduce((s, w) => s + w, 0);
  return adjusted.map((w) => (w * SR_SUM) / total);
}

// Roles are trusted only when each team has exactly one of each of the five. Games stored from the
// client's lane/role guess often fail that (two junglers, no support), and grading someone against
// the wrong role's weights is worse than grading everyone on the neutral blend.
function hasCleanRoles(participants: ScoreInput[]): boolean {
  const byTeam = new Map<number, Set<string>>();
  for (const p of participants) {
    const role = p.teamPosition ?? "";
    if (!SR_BENCH[role]) return false;
    const seen = byTeam.get(p.teamId) ?? new Set<string>();
    if (seen.has(role)) return false;
    seen.add(role);
    byTeam.set(p.teamId, seen);
  }
  return [...byTeam.values()].every((s) => s.size === 5);
}

function srBreakdowns(
  participants: ScoreInput[],
  classes: ChampionClassMap | undefined,
): Map<number, ScoreBreakdown> {
  const { curve, anchors } = SCORE_TUNING.sr;
  const support = supportStat(participants);
  const max = { dmg: 1, taken: 1, heal: 1, obj: 1 };
  const teamKills = new Map<number, number>();
  for (const p of participants) {
    max.dmg = Math.max(max.dmg, p.totalDamageDealtToChampions);
    max.taken = Math.max(max.taken, p.totalDamageTaken);
    max.heal = Math.max(max.heal, support(p));
    max.obj = Math.max(max.obj, n(p.damageToObjectives));
    teamKills.set(p.teamId, (teamKills.get(p.teamId) ?? 0) + p.kills);
  }
  const { second: runnerUp } = topTwo(participants.map((p) => p.totalDamageDealtToChampions));
  const flex = flexRole();
  const rolesClean = hasCleanRoles(participants);

  const out = new Map<number, ScoreBreakdown>();
  for (const p of participants) {
    const role =
      rolesClean && p.teamPosition && SR_BENCH[p.teamPosition] ? p.teamPosition : undefined;
    const bench = role ? SR_BENCH[role] : flex.bench;
    const cls = classes?.[p.championId];
    const weights = srWeights(role, cls);
    const min = minutesOf(p);
    const kda = (p.kills + p.assists) / Math.max(p.deaths, 1);
    const tk = teamKills.get(p.teamId) ?? 0;
    const kp = tk > 0 ? (p.kills + p.assists) / tk : 0;
    const values: Record<(typeof SR_KEYS)[number], [number, number]> = {
      kda: [kda, KDA_CAP],
      kp: [kp, KP_CAP],
      cs: [n(p.cs) / min, bench.cs],
      gold: [p.goldEarned / min, bench.gold],
      dmg: [p.totalDamageDealtToChampions, max.dmg],
      taken: [p.totalDamageTaken, max.taken],
      vision: [n(p.visionScore) / min, bench.vision],
      heal: [support(p), max.heal],
      obj: [n(p.damageToObjectives), max.obj],
    };
    const comps = SR_KEYS.map((key, i) => ({
      key,
      value: values[key][0],
      reference: values[key][1],
      weight: weights[i],
    }));
    const leads = p.totalDamageDealtToChampions >= max.dmg && runnerUp > 0;
    const lead = leads ? p.totalDamageDealtToChampions / runnerUp : 0;
    const flags: string[] = [];
    if (isAfk(p, AFK.sr)) flags.push("afk");
    if (n(p.gameDuration) > 0 && n(p.gameDuration) < LOW_SAMPLE_SECONDS.sr)
      flags.push("low-sample");
    const extras: Array<{ label: string; unscaled: number }> = [];
    if (p.firstBlood) extras.push({ label: "First blood", unscaled: FIRST_BLOOD_BONUS });
    if (n(p.objectivesStolen) > 0) {
      extras.push({ label: "Objective steal", unscaled: OBJECTIVE_STEAL_BONUS });
    }
    out.set(
      p.participantId,
      assemble({
        system: "sr",
        p,
        cls: role ? SR_ROLE_LABEL[role] : null,
        comps,
        curve,
        anchors,
        carry: leads ? { lead, unscaled: carryOf(lead, CARRY_MAX.sr) } : null,
        win: p.win ? WIN_BONUS : 0,
        extras,
        flags,
        shift: 0,
      }),
    );
  }
  return out;
}

// ---- Arena ----------------------------------------------------------------------------------------

// Lobby shape from who is actually in it: teams = distinct subteam ids, size = players per team.
// Null when the lobby has no usable placement data, which sends it to the generic formula.
function arenaShape(participants: ScoreInput[]): { teams: number; size: number } | null {
  const ids = new Set<number>();
  for (const p of participants) {
    if (!p.subteamId || !p.placement) return null;
    ids.add(p.subteamId);
  }
  if (ids.size < 2) return null;
  return { teams: ids.size, size: Math.round(participants.length / ids.size) };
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

function arenaBreakdowns(
  participants: ScoreInput[],
  classes: ChampionClassMap | undefined,
  shape: { teams: number; size: number },
): Map<number, ScoreBreakdown> {
  const { curve } = SCORE_TUNING.arena;
  const table = SCORE_TUNING.arena.anchors;
  const anchors = table[`${shape.teams}x${shape.size}`] ?? table.default;
  const support = supportStat(participants);
  const max = { dmg: 1, taken: 1, heal: 1, cc: 1, gold: 1 };
  const teamKills = new Map<number, number>();
  const teamDamage = new Map<number, number[]>();
  for (const p of participants) {
    max.dmg = Math.max(max.dmg, p.totalDamageDealtToChampions);
    max.taken = Math.max(max.taken, p.totalDamageTaken);
    max.heal = Math.max(max.heal, support(p));
    max.cc = Math.max(max.cc, n(p.timeCcingOthers));
    max.gold = Math.max(max.gold, p.goldEarned);
    const id = p.subteamId as number;
    teamKills.set(id, (teamKills.get(id) ?? 0) + p.kills);
    const list = teamDamage.get(id) ?? [];
    list.push(p.totalDamageDealtToChampions);
    teamDamage.set(id, list);
  }

  const out = new Map<number, ScoreBreakdown>();
  for (const p of participants) {
    const id = p.subteamId as number;
    const placement = p.placement as number;
    // 1st = 1.0 and last = 0.0, whatever the number of teams
    const place01 = 1 - (Math.min(placement, shape.teams) - 1) / (shape.teams - 1);
    const kda = (p.kills + p.assists) / Math.max(p.deaths, 1);
    const tk = teamKills.get(id) ?? 0;
    // Share of the player's own team's kills, so it holds for teams of 2, 3 or 4
    const contrib = tk > 0 ? (p.kills + p.assists) / tk : 0;
    const { cls, weights } = pickWeights(ARENA_WEIGHTS, classes?.[p.championId]);
    const values: Record<(typeof ARENA_KEYS)[number], [number, number]> = {
      kda: [kda, KDA_CAP],
      dmg: [p.totalDamageDealtToChampions, max.dmg],
      taken: [p.totalDamageTaken, max.taken],
      heal: [support(p), max.heal],
      cc: [n(p.timeCcingOthers), max.cc],
      gold: [p.goldEarned, max.gold],
      contrib: [contrib, KP_CAP],
    };
    const comps: Comp[] = [
      { key: "placement", value: place01, reference: 1, weight: ARENA_PLACEMENT_WEIGHT },
      ...ARENA_KEYS.map((key, i) => ({
        key,
        value: values[key][0],
        reference: values[key][1],
        weight: weights[i],
      })),
    ];
    // Carry is measured inside the team: its best damage against its second best
    const mates = topTwo(teamDamage.get(id) ?? []);
    const leads = shape.size >= 2 && p.totalDamageDealtToChampions >= mates.top && mates.second > 0;
    const lead = leads ? p.totalDamageDealtToChampions / mates.second : 0;
    const extras: Array<{ label: string; unscaled: number }> = [];
    if (placement === 1) extras.push({ label: "First place", unscaled: FIRST_PLACE_BONUS });
    if (p.firstBlood) extras.push({ label: "First blood", unscaled: FIRST_BLOOD_BONUS });
    out.set(
      p.participantId,
      assemble({
        system: "arena",
        p,
        cls,
        comps,
        curve,
        anchors,
        carry: leads ? { lead, unscaled: carryOf(lead, CARRY_MAX.arena) } : null,
        win: p.win ? ARENA_WIN_BONUS : 0,
        extras,
        flags: [],
        shift: (cls && SCORE_TUNING.arena.classShift[cls]) || 0,
      }),
    );
  }
  return out;
}

// ---- Generic fallback -------------------------------------------------------------------------------

// Class rows sum to 9.8; `scale` and the bonuses put the 1–10 original on a 10–100 scale.
const GENERIC_TUNING = { curve: 1.3, scale: 10.4, win: 6.24, multikill: 6.24, carry: 6.24 };

interface ClassWeights {
  kda: number;
  kp: number;
  dmg: number;
  taken: number;
  heal: number;
  gold: number;
}

const DEFAULT_WEIGHTS: ClassWeights = {
  kda: 2.2,
  kp: 2.2,
  dmg: 2.6,
  taken: 1.1,
  heal: 0.6,
  gold: 1.1,
};

const CLASS_WEIGHTS: Record<string, ClassWeights> = {
  Assassin: { kda: 2.6, kp: 2.4, dmg: 2.8, taken: 0.5, heal: 0.2, gold: 1.3 },
  Marksman: { kda: 2.2, kp: 2.2, dmg: 2.8, taken: 0.7, heal: 0.5, gold: 1.4 },
  Mage: { kda: 2.2, kp: 2.3, dmg: 2.8, taken: 0.7, heal: 0.4, gold: 1.4 },
  Fighter: { kda: 2.2, kp: 2.2, dmg: 2.4, taken: 1.4, heal: 0.5, gold: 1.1 },
  Tank: { kda: 2.0, kp: 2.5, dmg: 2.1, taken: 2.2, heal: 0.3, gold: 0.7 },
  Support: { kda: 2.2, kp: 2.7, dmg: 1.7, taken: 0.8, heal: 1.8, gold: 0.6 },
};

function genericBreakdown(
  p: ScoreInput,
  teamKills: number,
  max: { dmg: number; taken: number; heal: number; gold: number },
  runnerUpDmg: number,
  classes: ChampionClassMap | undefined,
  complete: boolean,
): ScoreBreakdown {
  const kda = (p.kills + p.assists) / Math.max(p.deaths, 1);
  const kp = teamKills > 0 ? (p.kills + p.assists) / teamKills : 0;
  const cls = classes?.[p.championId];
  const w = (cls && CLASS_WEIGHTS[cls]) || DEFAULT_WEIGHTS;

  const components: ScoreComponent[] = [];
  const component = (key: ScoreComponentKey, value: number, reference: number, weight: number) => {
    const ratio = clamp01(value / reference);
    const scaledWeight = weight * GENERIC_TUNING.scale;
    components.push({
      key,
      value,
      reference,
      ratio,
      weight: scaledWeight,
      points: scaledWeight * ratio ** GENERIC_TUNING.curve,
    });
  };
  component("kda", kda, KDA_CAP, w.kda);
  component("kp", kp, KP_CAP, w.kp);
  component("dmg", p.totalDamageDealtToChampions, max.dmg, w.dmg);
  component("taken", p.totalDamageTaken, max.taken, w.taken);
  component("heal", p.totalHeal, max.heal, w.heal);
  component("gold", p.goldEarned, max.gold, w.gold);

  const mk = multikillOf(p);
  const multikill = mk
    ? { label: mk.label, points: (mk.unscaled / MULTIKILL_BONUS.penta) * GENERIC_TUNING.multikill }
    : null;
  let carry: ScoreBreakdown["carry"] = null;
  if (p.totalDamageDealtToChampions >= max.dmg && runnerUpDmg > 0) {
    const lead = p.totalDamageDealtToChampions / runnerUpDmg;
    const points = carryOf(lead, GENERIC_TUNING.carry);
    if (points > 0) carry = { lead, points };
  }
  const win = p.win ? GENERIC_TUNING.win : 0;
  const raw =
    components.reduce((sum, term) => sum + term.points, 0) +
    win +
    (carry?.points ?? 0) +
    (multikill?.points ?? 0);
  const afk = complete && isAfk(p, AFK.sr);
  return {
    system: "generic",
    cls: cls && CLASS_WEIGHTS[cls] ? cls : null,
    components,
    multikill,
    carry,
    extras: [],
    win,
    adjust: 0,
    flags: { afk, lowSample: false, consistencyFallback: false },
    raw,
    score: Math.round(Math.min(afk ? 10 : 100, Math.max(10, raw))),
    badge: null,
  };
}

function genericBreakdowns(
  participants: ScoreInput[],
  classes: ChampionClassMap | undefined,
  complete: boolean,
): Map<number, ScoreBreakdown> {
  const max = { dmg: 1, taken: 1, heal: 1, gold: 1 };
  // Arena players share kills with their subteam, not with the whole teamId side.
  const team = (p: ScoreInput) => p.subteamId || p.teamId;
  const teamKills = new Map<number, number>();
  for (const p of participants) {
    max.dmg = Math.max(max.dmg, p.totalDamageDealtToChampions);
    max.taken = Math.max(max.taken, p.totalDamageTaken);
    max.heal = Math.max(max.heal, p.totalHeal);
    max.gold = Math.max(max.gold, p.goldEarned);
    teamKills.set(team(p), (teamKills.get(team(p)) ?? 0) + p.kills);
  }
  const { second } = topTwo(participants.map((p) => p.totalDamageDealtToChampions));
  const out = new Map<number, ScoreBreakdown>();
  for (const p of participants) {
    out.set(
      p.participantId,
      genericBreakdown(p, teamKills.get(team(p)) ?? 0, max, second, classes, complete),
    );
  }
  return out;
}

// ---- Contribution scoring -------------------------------------------------------------------------

export type ContributionMode = "mayhem" | "mayhemClassic" | "aram" | "sr" | "arena";

// Use the death event and its extra gold, excluding ordinary kill rewards.
export const SCORE_SHUTDOWN = { fromMs: 15 * 60_000, minGold: 450, penalty: 0.1 };

export function measuredAllyProtection(
  secondsDead: number | null | undefined,
  healing: number | null | undefined,
  shielding: number | null | undefined,
): number | null {
  // The summary that carries time dead also carries both ally protection counters.
  const total = n(healing) + n(shielding);
  return total > 0 || (secondsDead != null && healing != null && shielding != null) ? total : null;
}

export function contributionMode(queue: number | null | undefined): ContributionMode | null {
  if (queue === 2400) return "mayhem";
  if (queue === 2450) return "mayhemClassic";
  const system = scoreSystemFor(queue);
  return system === "generic" ? null : system;
}

export const CONTRIBUTION_PILLARS = {
  kda: "Combat",
  kp: "Combat",
  dmg: "Combat",
  gold: "Combat",
  cs: "Combat",
  laneLead: "Combat",
  contrib: "Combat",
  placement: "Placement",
  taken: "Survival & frontline",
  uptime: "Survival & frontline",
  heal: "Support & control",
  cc: "Support & control",
  vision: "Support & control",
  tower: "Objectives",
  obj: "Objectives",
} as const;

type ContributionKey = keyof typeof CONTRIBUTION_PILLARS;
type ContributionWeights = Partial<Record<ContributionKey, number>>;

export interface ContributionTuning {
  curve: number;
  kdaCap: number;
  runnerUp: boolean;
  towers: boolean;
  frontline: boolean;
  uptime: boolean;
}

export const CONTRIBUTION_CANDIDATE: ContributionTuning = {
  curve: 0.85,
  kdaCap: KDA_CAP,
  runnerUp: true,
  towers: true,
  frontline: true,
  uptime: false,
};

const CONTRIBUTION_LIVE: Partial<Record<ContributionMode, ContributionTuning>> = {
  mayhem: { ...CONTRIBUTION_CANDIDATE, curve: 1.05 },
  mayhemClassic: { ...CONTRIBUTION_CANDIDATE, curve: 1.05 },
  aram: { ...CONTRIBUTION_CANDIDATE, curve: 1.05 },
  sr: { ...CONTRIBUTION_CANDIDATE, curve: 1.05 },
  arena: { ...CONTRIBUTION_CANDIDATE, curve: SCORE_TUNING.arena.curve },
};
const CONTRIBUTION_BONUS = { win: 0.4, multikillScale: 0.75, firstBlood: 0.05, steal: 0.1 };
const CLUTCH = [
  ["soloKills", "Solo kills", 0.05, 0.15],
  ["outnumberedKills", "Outnumbered kills", 0.08, 0.16],
  ["saveAllyFromDeath", "Ally saves", 0.06, 0.18],
] as const;
const IMPACT = {
  minSeconds: 600,
  goldFloor: 0.12,
  highRoi: 1.35,
  lowRoi: 0.7,
  highBonus: 0.25,
  lowPenalty: 0.2,
  deadStart: 0.18,
  deadMax: 0.32,
  deadPenalty: 0.35,
  max: 0.45,
};
const ROI_CLASSES = new Set(["Marksman", "Mage", "Assassin", "Fighter"]);
const LANE_LEAD = { gold: 0.15, cs: 1.8 };
const EPIC_CREDIT = { dragon: 5000, baron: 8000, grub: 2000, steal: 6000 };
const RIFT_SUPPORT_WEIGHTS: ContributionWeights = {
  kda: 1.5,
  kp: 2.3,
  vision: 1.8,
  obj: 0.7,
  heal: 1.6,
  cc: 1.1,
};
const RIFT_JUNGLE_WEIGHTS: ContributionWeights = {
  kda: 1.4,
  dmg: 1.7,
  kp: 2.3,
  cs: 0.4,
  gold: 0.4,
  obj: 1.6,
  taken: 0.65,
  cc: 0.35,
  heal: 0.2,
};
const RIFT_LANE_WEIGHTS: ContributionWeights = {
  kda: 1.7,
  dmg: 2.1,
  kp: 1.9,
  cs: 0.325,
  gold: 0.325,
  laneLead: 0.65,
  tower: 0.6,
  obj: 0.4,
  taken: 0.6,
  cc: 0.25,
  heal: 0.15,
};

// shortcut: offline item groups from Dragon categories and known support items; refresh them
// when new core items need to influence Mayhem scores. Boots and minor components are neutral.
const MAYHEM_ITEM_GROUPS = {
  support: [2524, 2530, 3011, 3107, 3109, 3190, 3222, 3504, 4005, 6616, 6617, 6620, 6621],
  marksman: [
    3004, 3031, 3032, 3033, 3036, 3042, 3046, 3072, 3085, 3087, 3091, 3094, 3095, 3124, 3131, 3153,
    6672, 6673, 6675, 6676,
  ],
  lethality: [3142, 3179, 3814, 6691, 6693, 6694, 6695, 6696, 6697, 6698, 6699, 6701],
  ap: [
    2503, 3003, 3040, 3115, 3116, 3118, 3135, 3137, 3152, 3157, 3165, 4628, 4629, 4633, 4637, 6653,
    6656, 6657,
  ],
  apBurst: [3089, 3100, 4645, 4646, 6655],
  frontline: [
    2501, 2502, 2504, 3001, 3026, 3053, 3065, 3068, 3071, 3073, 3075, 3078, 3083, 3084, 3110, 3119,
    3143, 3156, 3161, 3748, 4401, 6333, 6610, 6631, 6632, 6662, 6665,
  ],
};
type MayhemItemGroup = keyof typeof MAYHEM_ITEM_GROUPS;
const MAYHEM_ITEM_GROUP = new Map<number, MayhemItemGroup>(
  (Object.keys(MAYHEM_ITEM_GROUPS) as MayhemItemGroup[]).flatMap((group) =>
    MAYHEM_ITEM_GROUPS[group].map((id) => [id, group] as const),
  ),
);

const MAYHEM_STYLE = {
  allyLeaderShare: 0.35,
  allyMinimumPerMinute: 100,
  allyStrongPerMinute: 350,
  allyStrongDamageShare: 0.25,
  allyLowDamageShare: 0.15,
  damageTypeShare: 0.55,
  damageRunnerUpShare: 0.55,
  frontlineRunnerUpShare: 0.8,
  killRunnerUpShare: 0.75,
  ccPerMinute: 0.15,
  ccRunnerUpShare: 0.05,
};

function mayhemProtection(p: ScoreInput): number {
  return p.allyProtection ?? n(p.healOnTeammates) + n(p.shieldedOnTeammates);
}

function resolveEffectiveMayhemClass(
  p: ScoreInput,
  baseClass: string | undefined,
  lobby: { protection: number; damage: number; taken: number; combined: number; kills: number },
): string | undefined {
  const build = { support: 0, marksman: 0, lethality: 0, ap: 0, apBurst: 0, frontline: 0 };
  for (const id of p.items ?? []) {
    // Alternate shop ids preserve the last four digits for the core items in these groups.
    const baseId = (id >= 220000 && id < 230000) || (id >= 320000 && id < 330000) ? id % 10000 : id;
    const group = MAYHEM_ITEM_GROUP.get(baseId);
    if (group) build[group]++;
  }

  const damage = p.totalDamageDealtToChampions;
  const physical = n(p.physicalDamageToChampions);
  const magic = n(p.magicDamageToChampions);
  const split = physical + magic + n(p.trueDamageToChampions);
  const reliableSplit = damage > 0 && split >= 0.75 * damage && split <= 1.25 * damage;
  const apItems = build.ap + build.apBurst;
  const adItems = build.marksman + build.lethality;
  const ap = apItems + Number(reliableSplit && magic >= MAYHEM_STYLE.damageTypeShare * damage);
  const ad = adItems + Number(reliableSplit && physical >= MAYHEM_STYLE.damageTypeShare * damage);
  const protection = mayhemProtection(p);
  const protectionRate = protection / minutesOf(p);
  const strongProtection =
    protection >= damage * MAYHEM_STYLE.allyStrongDamageShare &&
    (protectionRate >= MAYHEM_STYLE.allyStrongPerMinute ||
      (protectionRate >= MAYHEM_STYLE.allyMinimumPerMinute &&
        protectionRate >= lobby.protection * MAYHEM_STYLE.allyLeaderShare));

  if (
    strongProtection ||
    (build.support > 0 &&
      build.support >= Math.max(apItems, adItems) &&
      build.support > build.frontline)
  ) {
    return "Support";
  }

  const damageRate = damage / minutesOf(p);
  const strongDamage =
    damageRate >= 800 && damageRate >= lobby.damage * MAYHEM_STYLE.damageRunnerUpShare;
  if (baseClass === "Support" && build.support === 0 && strongDamage) {
    const damageItems = ap > ad ? apItems : adItems;
    const hasDamageBuild = damageItems >= 2 && damageItems > build.frontline;
    // Let a clear damage build outweigh incidental ally protection or missing telemetry.
    const lowProtection =
      protection <= damage * MAYHEM_STYLE.allyLowDamageShare &&
      (p.allyProtection != null || protection > 0);
    if (hasDamageBuild || lowProtection) {
      if (ap > ad) return "Mage";
      if (ad > ap) return "Marksman";
    }
  }

  if (baseClass === "Tank" || baseClass === "Fighter") {
    const mitigated = n(p.damageSelfMitigated);
    const hasCombined = mitigated > 0 && lobby.combined > 0;
    const frontline = (p.totalDamageTaken + (hasCombined ? mitigated : 0)) / minutesOf(p);
    const lowFrontline =
      frontline <
      (hasCombined ? lobby.combined : lobby.taken) * MAYHEM_STYLE.frontlineRunnerUpShare;
    const strongKills =
      p.kills >= Math.max(4, lobby.kills * MAYHEM_STYLE.killRunnerUpShare) &&
      p.kills >= p.assists * 0.65;
    if (lowFrontline && strongDamage && apItems > build.frontline && ap > ad) {
      return build.frontline === 0 && build.apBurst >= 2 && strongKills ? "Assassin" : "Mage";
    }
    if (
      lowFrontline &&
      strongDamage &&
      strongKills &&
      build.frontline === 0 &&
      ad > ap &&
      adItems >= 2
    ) {
      return "Assassin";
    }
  }
  return baseClass;
}

function completeTwoSidedLobby(players: ScoreInput[]): boolean {
  return (
    players.length === 10 &&
    new Set(players.map((p) => p.participantId)).size === 10 &&
    players.filter((p) => p.teamId === 100).length === 5 &&
    players.filter((p) => p.teamId === 200).length === 5
  );
}

function contributionImpact(
  p: ScoreInput,
  cls: string | undefined,
  teamDamage: number,
  teamGold: number,
): NonNullable<ScoreBreakdown["impact"]> {
  const impact: NonNullable<ScoreBreakdown["impact"]> = [];
  const seconds = n(p.gameDuration);
  if (
    seconds >= IMPACT.minSeconds &&
    cls &&
    ROI_CLASSES.has(cls) &&
    teamDamage > 0 &&
    teamGold > 0
  ) {
    const roi =
      p.totalDamageDealtToChampions /
      teamDamage /
      Math.max(IMPACT.goldFloor, p.goldEarned / teamGold);
    if (roi >= IMPACT.highRoi) impact.push({ label: "Gold ROI", points: IMPACT.highBonus });
    if (roi <= IMPACT.lowRoi) impact.push({ label: "Gold ROI", points: -IMPACT.lowPenalty });
  }
  const dead = n(p.secondsDead);
  if (seconds > 0 && dead <= seconds && dead / seconds > IMPACT.deadStart) {
    const share = (dead / seconds - IMPACT.deadStart) / (IMPACT.deadMax - IMPACT.deadStart);
    impact.push({ label: "Time spent dead", points: -IMPACT.deadPenalty * clamp01(share) });
  }
  if (n(p.largeShutdownsConceded) > 0) {
    impact.push({
      label: "Shutdowns conceded",
      points: -SCORE_SHUTDOWN.penalty * n(p.largeShutdownsConceded),
    });
  }
  const net = impact.reduce((sum, entry) => sum + entry.points, 0);
  if (Math.abs(net) > IMPACT.max) {
    impact.push({ label: "Impact limit", points: Math.sign(net) * IMPACT.max - net });
  }
  return impact;
}

function laneLead(p: ScoreInput, opponent: ScoreInput | undefined): number | undefined {
  if (!opponent) return undefined;
  const gold = p.goldEarned / minutesOf(p);
  const enemyGold = opponent.goldEarned / minutesOf(opponent);
  const cs =
    p.cs != null && opponent.cs != null
      ? (p.cs / minutesOf(p) - opponent.cs / minutesOf(opponent)) / LANE_LEAD.cs
      : undefined;
  if (enemyGold <= 0) return cs == null ? undefined : clamp01(cs);
  return clamp01(Math.max((gold / enemyGold - 1) / LANE_LEAD.gold, cs ?? 0));
}

function contributionBreakdowns(
  players: ScoreInput[],
  classes: ChampionClassMap | undefined,
  system: "aram" | "sr" | "arena",
  tuning: ContributionTuning,
  arena?: { teams: number; size: number },
): Map<number, ScoreBreakdown> {
  const rift = system === "sr";
  const rolesClean = rift && hasCleanRoles(players);
  const teamOf = (p: ScoreInput) => (arena ? (p.subteamId ?? p.teamId) : p.teamId);
  const towerWork = (p: ScoreInput) => n(p.turretTakedowns) + n(p.turretPlatesTaken) / 2;
  const teams = new Map<
    number,
    { kills: number; towers: number; gold: number; damage: number[] }
  >();
  for (const p of players) {
    const id = teamOf(p);
    const team = teams.get(id) ?? { kills: 0, towers: 0, gold: 0, damage: [] };
    team.kills += p.kills;
    team.towers += towerWork(p);
    team.gold += p.goldEarned;
    team.damage.push(p.totalDamageDealtToChampions);
    teams.set(id, team);
  }
  const measured = (value: number | null | undefined): value is number =>
    typeof value === "number" && Number.isFinite(value) && value >= 0;
  const have = (read: (p: ScoreInput) => number | null | undefined) =>
    players.every((p) => measured(read(p)));
  const rate = (read: (p: ScoreInput) => number) => (p: ScoreInput) => read(p) / minutesOf(p);
  const lobbyCap = (
    read: (p: ScoreInput) => number,
    fallback: number,
  ): {
    value: number;
    rank?: 1 | 2;
  } => {
    const { top, second } = topTwo(players.map(read));
    const value = tuning.runnerUp ? second : top;
    return {
      value: value || fallback,
      rank: value > 0 && players.length > 1 ? (tuning.runnerUp ? 2 : 1) : undefined,
    };
  };
  const damage = rate((p) => p.totalDamageDealtToChampions);
  const protectionValue = (p: ScoreInput) => {
    const recorded = mayhemProtection(p);
    return p.allyProtection ?? (recorded > 0 ? recorded : null);
  };
  const protection = rate((p) => n(protectionValue(p)));
  const control = rate((p) => n(p.timeCcingOthers));
  const objectiveDamage = (p: ScoreInput) =>
    n(p.damageToObjectives) +
    EPIC_CREDIT.dragon * n(p.dragonTakedowns) +
    EPIC_CREDIT.baron * n(p.baronTakedowns) +
    EPIC_CREDIT.grub * n(p.voidMonsterKill) +
    EPIC_CREDIT.steal * n(p.objectivesStolen);
  const objectives = rate(objectiveDamage);
  const hasVisionScores = rift && players.some((p) => measured(p.visionScore));
  const vision = (p: ScoreInput) =>
    p.visionScore ??
    (hasVisionScores && p.teamPosition === "UTILITY"
      ? 0
      : p.wardsPlaced != null && p.wardsKilled != null
        ? p.wardsPlaced + p.wardsKilled + n(p.controlWardsPlaced)
        : null);
  const frontline = rate((p) =>
    tuning.frontline
      ? p.totalDamageTaken * clamp01((p.kills + p.assists) / (3 * Math.max(1, p.deaths)))
      : p.totalDamageTaken,
  );
  const references = {
    dmg: lobbyCap(damage, rift ? 900 : 1800),
    taken: lobbyCap(frontline, rift ? 1100 : 2100),
    heal: lobbyCap(protection, 200),
    cc: lobbyCap(control, 3),
    obj: lobbyCap(objectives, 500),
  };
  const styleLobby = {
    protection: topTwo(players.map(rate(mayhemProtection))).top,
    damage: topTwo(players.map(damage)).second,
    taken: topTwo(players.map(rate((p) => p.totalDamageTaken))).second,
    combined: topTwo(
      players
        .filter((p) => n(p.damageSelfMitigated) > 0)
        .map(rate((p) => p.totalDamageTaken + n(p.damageSelfMitigated))),
    ).second,
    kills: topTwo(players.map((p) => p.kills)).second,
  };
  const minControl = Math.max(
    MAYHEM_STYLE.ccPerMinute,
    topTwo(players.map(control)).second * MAYHEM_STYLE.ccRunnerUpShare,
  );
  const csCap = lobbyCap(
    rate((p) => n(p.cs)),
    8,
  );
  const goldCap = lobbyCap(
    rate((p) => p.goldEarned),
    rift ? 540 : 820,
  );
  const out = new Map<number, ScoreBreakdown>();
  for (const p of players) {
    const baseClass = classes?.[p.championId];
    const cls = resolveEffectiveMayhemClass(p, baseClass, styleLobby);
    const role = rolesClean ? (p.teamPosition ?? undefined) : undefined;
    const roleLabel = role ? SR_ROLE_LABEL[role] : "Flexible role";
    const bench = (role ? SR_BENCH[role] : undefined) ?? { cs: 8, gold: 540, vision: 1.5 };
    const aram = pickWeights(ARAM_WEIGHTS, cls);
    const team = teams.get(teamOf(p));
    const opposingLaner =
      role && role !== "UTILITY" && role !== "JUNGLE"
        ? players.find((peer) => peer.teamId !== p.teamId && peer.teamPosition === role)
        : undefined;
    const lead = laneLead(p, opposingLaner);
    const health = protectionValue(p);
    const weights: ContributionWeights = arena
      ? {
          ...Object.fromEntries(
            pickWeights(ARENA_WEIGHTS, cls).weights.map((w, i) => [ARENA_KEYS[i], (w * 6) / 6.8]),
          ),
          placement: ARENA_PLACEMENT_WEIGHT,
        }
      : rift
        ? {
            ...(role === "UTILITY"
              ? RIFT_SUPPORT_WEIGHTS
              : role === "JUNGLE"
                ? RIFT_JUNGLE_WEIGHTS
                : RIFT_LANE_WEIGHTS),
          }
        : Object.fromEntries(aram.weights.map((w, i) => [ARAM_KEYS[i], w]));
    const transfers: NonNullable<ScoreBreakdown["transfers"]> = [];
    if (role === "UTILITY") transfers.push({ key: "cs", reason: "profile", weight: 0 });
    if (rift && role !== "UTILITY") {
      const [kda, , dmg] = aram.weights;
      const combat = n(weights.kda) + n(weights.dmg);
      weights.kda = (combat * kda) / (kda + dmg);
      weights.dmg = combat - weights.kda;
    }
    if (tuning.towers && !rift && !arena) {
      weights.tower = Math.min(0.9, n(weights.dmg) / 2);
      weights.dmg = n(weights.dmg) - weights.tower;
    }
    if (tuning.uptime && !arena) {
      weights.uptime = n(weights.kda) / 4;
      weights.kda = n(weights.kda) - weights.uptime;
    }
    const entries = Object.entries(weights) as [ContributionKey, number][];
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    const scale = arena ? 1 : 9 / total;
    const available: Partial<Record<ContributionKey, boolean>> = {
      heal: measured(health),
      cc: measured(p.timeCcingOthers),
      cs: measured(p.cs),
      vision: measured(vision(p)),
      obj: measured(p.damageToObjectives) || objectiveDamage(p) > 0,
      tower: measured(p.turretTakedowns) || measured(p.turretPlatesTaken),
      uptime: measured(p.secondsDead) && p.secondsDead <= n(p.gameDuration),
      laneLead: lead != null,
    };
    const controlRate = control(p);
    const frontlineClass = cls === "Tank" || cls === "Fighter" || !cls;
    const kept: Partial<Record<ContributionKey, number>> = {
      heal: Number(protection(p) > 0),
      cc:
        controlRate === 0
          ? 0
          : cls === "Tank" || cls === "Support"
            ? 1
            : controlRate <= minControl
              ? 0.3 * (controlRate / minControl)
              : clamp01(0.3 + 0.7 * (controlRate / minControl - 1)),
      taken: rift && !frontlineClass ? (role === "JUNGLE" ? 0.35 : 0) : 1,
    };
    const remaining = new Map(
      entries.map(
        ([key, weight]) => [key, available[key] === false ? 0 : weight * (kept[key] ?? 1)] as const,
      ),
    );
    const core = ["kda", "kp", "dmg", "taken", "contrib"] as const;
    for (const [key, weight] of entries) {
      const moved = weight - (remaining.get(key) ?? 0);
      if (moved <= 0 && weight > 0) continue;
      const reason =
        weight === 0 || (key === "taken" && available[key] !== false)
          ? "profile"
          : available[key] === false
            ? "measurement"
            : "low-impact";
      transfers.push({ key, reason, weight: moved * scale });
      if (moved <= 0) continue;
      const preferred: readonly ContributionKey[] =
        key === "laneLead"
          ? ["cs", "gold"]
          : role === "UTILITY" && (key === "cc" || key === "heal")
            ? ["cc", "heal", "vision"]
            : core;
      const active = entries.filter(
        ([candidate]) =>
          candidate !== key && candidate !== "placement" && n(remaining.get(candidate)) > 0,
      );
      const best = active.filter(([candidate]) => preferred.includes(candidate));
      const targets = best.length > 0 ? best : active;
      const pool = targets.reduce((sum, [target]) => sum + n(remaining.get(target)), 0);
      for (const [target] of targets) {
        weights[target] = n(weights[target]) + (moved * n(remaining.get(target))) / pool;
      }
      weights[key] = n(weights[key]) - moved;
    }

    const place = arena
      ? 1 - (Math.min(p.placement ?? arena.teams, arena.teams) - 1) / (arena.teams - 1)
      : 0;
    const takedowns = p.kills + p.assists;
    const values: Record<ContributionKey, [value: number, reference: number, unit: string]> = {
      kda: [takedowns / Math.max(p.deaths, 1), tuning.kdaCap, "×"],
      kp: [takedowns / (team?.kills || 1), KP_CAP, "%"],
      contrib: [takedowns / (team?.kills || 1), KP_CAP, "%"],
      placement: [place, 1, "%"],
      dmg: [damage(p), references.dmg.value, "/ min"],
      taken: [frontline(p), references.taken.value, "/ min"],
      heal: [protection(p), references.heal.value, "/ min"],
      cc: [control(p), references.cc.value, "s/min"],
      gold: [
        p.goldEarned / minutesOf(p),
        system === "aram" ? 820 : role === "JUNGLE" ? bench.gold : goldCap.value,
        "/ min",
      ],
      cs: [n(p.cs) / minutesOf(p), role === "JUNGLE" ? bench.cs : csCap.value, "/ min"],
      laneLead: [lead ?? 0, 1, "%"],
      vision: [n(vision(p)) / minutesOf(p), bench.vision, "/ min"],
      obj: [objectives(p), references.obj.value, "/ min"],
      tower: [towerWork(p) / (team?.towers || 1), 0.32, "%"],
      uptime: [1 - n(p.secondsDead) / n(p.gameDuration), 0.95, "%"],
    };
    const components = entries
      .filter(([key]) => available[key] !== false)
      .map(([key]): ScoreComponent => {
        const [value, reference, unit] = values[key];
        const weight = n(weights[key]) * scale;
        const ratio = clamp01(value / reference);
        const cap =
          key === "gold" && system !== "aram" && role !== "JUNGLE"
            ? goldCap
            : key === "cs" && role !== "JUNGLE" && have((peer) => peer.cs)
              ? csCap
              : key in references
                ? references[key as keyof typeof references]
                : undefined;
        return {
          key,
          value,
          reference,
          referenceRank: cap?.rank,
          unit,
          ratio,
          weight,
          points: weight * ratio ** tuning.curve,
        };
      });
    const win = p.win ? CONTRIBUTION_BONUS.win : 0;
    const extras: ScoreBreakdown["extras"] = [];
    let remainingBonus = 1 - win;
    const award = (points: number) => {
      const awarded = Math.min(remainingBonus, points);
      remainingBonus -= awarded;
      return awarded;
    };
    const mk = multikillOf(p);
    for (const [label, requested] of [
      ...CLUTCH.map(
        ([key, text, perAction, cap]) =>
          [text, Math.min(cap, Math.max(0, n(p[key])) * perAction)] as const,
      ),
      ["First place", arena && p.placement === 1 ? FIRST_PLACE_BONUS : 0],
      ["First blood", p.firstBlood ? CONTRIBUTION_BONUS.firstBlood : 0],
      ["Objective steal", rift && n(p.objectivesStolen) > 0 ? CONTRIBUTION_BONUS.steal : 0],
    ] as const) {
      const points = award(requested);
      if (points > 0) extras.push({ label, points });
    }
    const multikillPoints = mk ? award(mk.unscaled * CONTRIBUTION_BONUS.multikillScale) : 0;
    const multikill =
      mk && multikillPoints > 0 ? { label: mk.label, points: multikillPoints } : null;
    const mates = arena ? topTwo(team?.damage ?? []) : null;
    const damageLead =
      mates && p.totalDamageDealtToChampions >= mates.top && mates.second > 0
        ? p.totalDamageDealtToChampions / mates.second
        : 0;
    const carryPoints = award(carryOf(damageLead, CARRY_MAX.arena));
    const carry = carryPoints > 0 ? { lead: damageLead, points: carryPoints } : null;
    const completeTeam = team && team.damage.length === (arena?.size ?? 5);
    const impact = contributionImpact(
      p,
      cls,
      completeTeam ? team.damage.reduce((sum, value) => sum + value, 0) : 0,
      completeTeam ? team.gold : 0,
    );
    const raw =
      components.reduce((sum, c) => sum + c.points, 1 - remainingBonus) +
      impact.reduce((sum, e) => sum + e.points, 0);
    const afk = !arena && isAfk(p, rift ? AFK.sr : AFK.aram);
    const lowSample =
      !arena && n(p.gameDuration) < (rift ? LOW_SAMPLE_SECONDS.sr : LOW_SAMPLE_SECONDS.aram);
    out.set(p.participantId, {
      system,
      cls: rift ? (role ? roleLabel : null) : (cls ?? null),
      ...(cls &&
        (rift || cls !== baseClass) && {
          styleLabel: `${rift ? `${roleLabel} · ` : ""}${cls} weights${cls !== baseClass ? " · playstyle override" : ""}`,
        }),
      components,
      multikill,
      carry,
      extras,
      win,
      adjust: 0,
      impact,
      flags: { afk, lowSample, consistencyFallback: false },
      raw,
      score: afk ? 1 : Math.min(10, Math.max(1, Math.round(raw * 10) / 10)),
      badge: null,
      transfers,
    });
  }
  return out;
}

// ---- Entry points -----------------------------------------------------------------------------------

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
  if (!complete) return;
  for (const { b } of ranked) {
    for (const c of b.components) {
      if (c.key === "placement") continue;
      const peers = ranked.map(({ b: peer }) => peer.components.find((row) => row.key === c.key));
      if (peers.every((row) => row && row.unit === c.unit)) {
        c.rank = 1 + peers.filter((row) => row && row.value > c.value).length;
      }
    }
  }
}

export function computeTransitionalBreakdowns(
  participants: ScoreInput[],
  classes?: ChampionClassMap,
  contribution?: ContributionTuning | false,
): Map<number, ScoreBreakdown> {
  if (participants.length === 0) return new Map();

  const system = scoreSystemFor(participants[0].queueId);
  const mode = contributionMode(participants[0].queueId);
  const tuning = contribution ?? (mode ? CONTRIBUTION_LIVE[mode] : undefined);
  let complete = completeTwoSidedLobby(participants);
  let breakdowns: Map<number, ScoreBreakdown>;
  let perTeam = true;
  if (tuning && (system === "aram" || system === "sr")) {
    breakdowns = contributionBreakdowns(participants, classes, system, tuning);
  } else if (system === "aram") {
    breakdowns = aramBreakdowns(participants, classes);
  } else if (system === "sr") {
    breakdowns = srBreakdowns(participants, classes);
  } else if (system === "arena") {
    const shape = arenaShape(participants);
    if (shape) {
      breakdowns = tuning
        ? contributionBreakdowns(participants, classes, "arena", tuning, shape)
        : arenaBreakdowns(participants, classes, shape);
      perTeam = false;
      complete = completeArenaLobby(participants) != null;
    } else {
      breakdowns = genericBreakdowns(participants, classes, complete);
    }
  } else {
    breakdowns = genericBreakdowns(participants, classes, complete);
  }
  for (const b of breakdowns.values()) {
    b.version = SCORE_FORMULA_VERSION;
    b.variant = "transitional";
    if (b.system === "generic") continue;
    b.raw *= 10;
    b.score = Math.round(b.score * 10);
    b.win *= 10;
    b.adjust *= 10;
    if (b.multikill) b.multikill.points *= 10;
    if (b.carry) b.carry.points *= 10;
    for (const term of [...b.components, ...b.extras, ...(b.impact ?? [])]) term.points *= 10;
    for (const term of [...b.components, ...(b.transfers ?? [])]) term.weight *= 10;
  }
  assignBadges(participants, breakdowns, perTeam, complete);
  return breakdowns;
}

// ---- Active score -----------------------------------------------------------------------------
//
// Grades the player, not the result: winning adds nothing. The weights follow the way the player
// actually played, read from the match, with the champion's classes as the fallback.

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
  multikill: 6.24,
  carry: 6.24,
  // Multiple of the team average that earns a part in full
  full: { dmg: 1.6, gold: 1.6, taken: 1.7, heal: 3 },
  // Full crowd control marks: this multiple of what the champion usually applies
  ccFull: 1.5,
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
  meleeRange: 300,
};
// Guardian Angel, Maw of Malmortius and Death's Dance are bought for one enemy, not to tank
const SITUATIONAL_ITEMS = new Set([3026, 3156, 6333]);
const FRONT_ITEMS = new Set(
  MAYHEM_ITEM_GROUPS.frontline.filter((id) => !SITUATIONAL_ITEMS.has(id)),
);
// Gnar, Urgot and Jayce fight up close although their base range says otherwise
const MELEE_CHAMPIONS = new Set([150, 6, 126]);

const PROFILE_KEYS = [
  "kda",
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

// kda, kp, dmg, taken, heal, cc, gold, then what only Summoner's Rift adds: obj, vision, cs
const PROFILE_WEIGHTS: Record<string, number[]> = {
  Assassin: [2.6, 2.4, 3.2, 0, 0, 0.3, 1.3, 1, 0.4, 1],
  Marksman: [2.2, 2.2, 3.4, 0, 0, 0.3, 1.4, 1.2, 0.4, 1.4],
  Mage: [2.2, 2.3, 3.2, 0, 0, 0.7, 1.2, 0.8, 0.5, 1.2],
  Fighter: [2.2, 2.2, 2.4, 1.6, 0, 0.7, 1, 1.2, 0.4, 1],
  Tank: [2, 2.5, 1.6, 2.4, 0, 1.5, 0.5, 0.8, 0.8, 0.5],
  Support: [2.2, 2.7, 1.4, 0, 1.8, 1.2, 0.4, 0.5, 2.2, 0],
  Bruiser: [2.2, 2.2, 3, 2, 0, 0.7, 1, 1.2, 0.4, 1],
  Battlemage: [2.2, 2.3, 3, 1.4, 0, 0.9, 1, 0.8, 0.5, 1.2],
};
const DAMAGE_CLASSES = new Set(["Assassin", "Marksman", "Mage"]);

const frontOf = (p: ScoreInput) => p.totalDamageTaken + n(p.damageSelfMitigated);
const protectionOf = (p: ScoreInput) =>
  p.healOnTeammates == null && p.shieldedOnTeammates == null
    ? null
    : n(p.healOnTeammates) + n(p.shieldedOnTeammates);
const takedownsOf = (p: ScoreInput) =>
  p.dragonTakedowns == null && p.baronTakedowns == null
    ? null
    : n(p.dragonTakedowns) + n(p.baronTakedowns);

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

function playStyle(
  p: ScoreInput,
  mates: ScoreInput[],
  champion: ChampionProfile | undefined,
): { profile: string | null; reason: string } {
  const t = PROFILE_TUNING;
  const classes = [champion?.class, champion?.second].filter(
    (c): c is string => c != null && c in PROFILE_WEIGHTS,
  );
  const melee = MELEE_CHAMPIONS.has(p.championId) || (champion?.range ?? Infinity) <= t.meleeRange;
  // Two players cannot show who carried which role
  const readable = mates.length >= 3;
  const front = readable ? (teamShare(p, mates, frontOf) ?? 0) : 0;
  const isFront =
    front >= t.frontWithoutItems ||
    (front >= t.front &&
      (p.items ?? []).filter((id) => FRONT_ITEMS.has(id)).length >= t.frontItems);
  const isDamage =
    readable && (teamShare(p, mates, (m) => m.totalDamageDealtToChampions) ?? 0) >= t.damage;

  if (isFront && !isDamage) return { profile: "Tank", reason: "frontline" };
  if (isFront && champion?.class === "Mage")
    return { profile: "Battlemage", reason: "mage with high damage on the frontline" };
  if (isFront && melee) return { profile: "Bruiser", reason: "high damage and frontline" };
  const minutes = Math.max(1, n(p.gameDuration) / 60);
  if (
    readable &&
    !isDamage &&
    (teamShare(p, mates, protectionOf) ?? 0) >= t.support &&
    n(protectionOf(p)) / minutes >= t.supportPerMinute
  )
    return { profile: "Support", reason: "healing and shielding allies" };
  if (isDamage) {
    const profile = classes.find((c) => DAMAGE_CLASSES.has(c)) ?? (melee ? "Fighter" : "Marksman");
    return { profile, reason: "high damage" };
  }
  if (classes.length === 0) return { profile: null, reason: "unknown champion" };
  return {
    profile: classes.join("/"),
    reason: classes.length > 1 ? "no clear play style, both champion classes" : "champion class",
  };
}

function profileBreakdown(
  p: ScoreInput,
  mates: ScoreInput[],
  lobby: { vision: number; cs: number; dmg: number; runnerUpDmg: number },
  champion: ChampionProfile | undefined,
  system: ScoreSystem,
  complete: boolean,
) {
  const t = PROFILE_TUNING;
  const { profile, reason } = playStyle(p, mates, champion);
  // "A/B" averages the two classes; an unknown champion is weighed as a Fighter
  const rows = (profile ?? "Fighter").split("/").map((name) => PROFILE_WEIGHTS[name]);
  const weights = PROFILE_KEYS.map(
    (key, i) =>
      // Lane farm is the carry's job, and only Summoner's Rift has objectives, wards and lanes
      (i >= 7 && (system !== "sr" || (key === "cs" && p.teamPosition === "UTILITY"))
        ? 0
        : rows.reduce((sum, row) => sum + row[i], 0)) / rows.length,
  );
  // Champions with little crowd control in their kit are graded on it less, or not at all
  const typicalCc = CHAMPION_CC[p.championId] ?? TYPICAL_CC;
  weights[PROFILE_KEYS.indexOf("cc")] *= Math.min(1, typicalCc / TYPICAL_CC);
  const hybrid = profile === "Bruiser" || profile === "Battlemage" ? t.hybrid : 1;

  type Part = { value: number; reference: number; ratio: number } | null;
  const part = (value: number | null | undefined, reference: number): Part =>
    value == null || reference <= 0
      ? null
      : { value, reference, ratio: clamp01(value / reference) };
  const fromTeam = (pick: (m: ScoreInput) => number | null | undefined, full: number): Part => {
    const own = pick(p);
    const average = mates.reduce((sum, m) => sum + n(pick(m)), 0) / mates.length;
    return part(own, average * full);
  };
  const perMinute = (value: number | null | undefined, best: number): Part =>
    part(value == null ? null : value / minutesOf(p), best / minutesOf(p));
  const teamKills = mates.reduce((sum, m) => sum + m.kills, 0);
  const objectives = [
    fromTeam((m) => m.damageToObjectives, t.full.dmg),
    fromTeam(takedownsOf, t.full.dmg),
  ].flatMap((o) => (o ? [o.ratio] : []));
  const parts: Record<ProfileKey, Part> = {
    kda: part((p.kills + p.assists) / Math.max(p.deaths, 1), KDA_CAP),
    kp: part(teamKills > 0 ? (p.kills + p.assists) / teamKills : 0, KP_CAP),
    dmg: fromTeam((m) => m.totalDamageDealtToChampions, t.full.dmg * hybrid),
    taken: fromTeam(frontOf, t.full.taken * hybrid),
    heal: fromTeam(protectionOf, t.full.heal),
    cc: perMinute(
      p.timeCcingOthers,
      typicalCc * t.ccFull * (system === "sr" ? t.riftCc : 1) * minutesOf(p),
    ),
    gold: fromTeam((m) => m.goldEarned, t.full.gold),
    obj: objectives.length
      ? part(objectives.reduce((a, b) => a + b, 0) / objectives.length, 1)
      : null,
    vision: perMinute(p.visionScore, lobby.vision),
    cs: perMinute(p.cs, lobby.cs),
  };

  // A part without data drops out and the others share its weight
  const active = PROFILE_KEYS.flatMap((key, i) => {
    const measured = parts[key];
    return weights[i] > 0 && measured ? [{ key, weight: weights[i], ...measured }] : [];
  });
  const total = active.reduce((sum, a) => sum + a.weight, 0);
  const components: ScoreComponent[] = active.map((a) => {
    const weight = (a.weight / total) * t.base;
    const unit = a.key === "obj" ? { unit: "%" } : a.key === "cc" ? { unit: "s / min" } : {};
    return { ...a, ...unit, weight, points: weight * a.ratio ** t.curve };
  });

  const mk = multikillOf(p);
  const multikill = mk
    ? { label: mk.label, points: (mk.unscaled / MULTIKILL_BONUS.penta) * t.multikill }
    : null;
  let carry: ScoreBreakdown["carry"] = null;
  if (p.totalDamageDealtToChampions >= lobby.dmg && lobby.runnerUpDmg > 0) {
    const lead = p.totalDamageDealtToChampions / lobby.runnerUpDmg;
    const points = carryOf(lead, t.carry);
    if (points > 0) carry = { lead, points };
  }
  const raw =
    components.reduce((sum, term) => sum + term.points, 0) +
    (carry?.points ?? 0) +
    (multikill?.points ?? 0);
  const afk = complete && isAfk(p, AFK.sr);
  const breakdown: ScoreBreakdown = {
    system: "generic",
    queueId: p.queueId ?? undefined,
    cls: profile,
    roleLabel: profile ?? undefined,
    styleLabel: reason,
    components,
    multikill,
    carry,
    extras: [],
    win: 0,
    adjust: 0,
    flags: { afk, lowSample: false, consistencyFallback: false },
    raw,
    score: Math.round(Math.min(afk ? 10 : 100, Math.max(10, raw))),
    badge: null,
  };
  const measured: Partial<Record<ScoreComponentKey, Part>> = parts;
  return { breakdown, measured };
}

function profileBreakdowns(
  participants: ScoreInput[],
  champions: ChampionProfileMap | undefined,
  complete: boolean,
): Map<number, ScoreBreakdown> {
  // Arena players share kills with their subteam, not with the whole teamId side.
  const team = (p: ScoreInput) => p.subteamId || p.teamId;
  const playing = new Map<number, ScoreInput[]>();
  // An idle teammate would otherwise inflate everyone else's share
  for (const p of participants) {
    if (isAfk(p, AFK.sr)) continue;
    playing.set(team(p), [...(playing.get(team(p)) ?? []), p]);
  }
  const { top, second } = topTwo(participants.map((p) => p.totalDamageDealtToChampions));
  const lobby = {
    vision: Math.max(0, ...participants.map((p) => n(p.visionScore))),
    cs: Math.max(0, ...participants.map((p) => n(p.cs))),
    dmg: top,
    runnerUpDmg: second,
  };
  const system = scoreSystemFor(participants[0].queueId);
  const scored = participants.map((p) => ({
    id: p.participantId,
    ...profileBreakdown(
      p,
      playing.get(team(p)) ?? [p],
      lobby,
      champions?.[p.championId],
      system,
      complete,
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
): Map<number, ScoreBreakdown> {
  if (participants.length === 0) return new Map();
  if (participants[0].queueId === 0 || participants.every((p) => p.kills === 0)) return new Map();
  const arena = isArenaQueue(participants[0].queueId);
  const lobby = arena ? completeArenaLobby(participants) : null;
  const complete = !arena && completeTwoSidedLobby(participants);
  const breakdowns = profileBreakdowns(participants, champions, lobby != null || complete);
  for (const b of breakdowns.values()) {
    b.version = SCORE_FORMULA_VERSION;
    b.variant = "transitional";
  }
  if (lobby) {
    const won = (p: ScoreInput) => arenaVictory(lobby, p.placement) === true;
    assignBadges(participants, breakdowns, false, true, won);
  } else if (complete) {
    assignBadges(participants, breakdowns, true, true);
  }
  return breakdowns;
}

// The previous pillar-based Rift Rating. Not used by the app.
export function computePillarBreakdowns(
  participants: ScoreInput[],
  classes?: ChampionClassMap,
  contribution?: ContributionTuning | false,
): Map<number, ScoreBreakdown> {
  if (contribution === undefined && isArenaQueue(participants[0]?.queueId)) {
    const lobby = completeArenaLobby(participants);
    const breakdowns = arenaPillarBreakdowns(participants, classes, lobby);
    for (const breakdown of breakdowns.values()) breakdown.version = SCORE_FORMULA_VERSION;
    if (lobby) {
      assignBadges(
        participants,
        breakdowns,
        false,
        true,
        (p) => arenaVictory(lobby, p.placement) === true,
      );
    }
    return breakdowns;
  }

  const breakdowns = computeTransitionalBreakdowns(participants, classes, contribution);
  const mode = ratingMode(participants[0]?.queueId);
  if (contribution !== undefined) return breakdowns;
  const complete = completeTwoSidedLobby(participants);
  if (!mode) {
    if (!complete) for (const b of breakdowns.values()) b.badge = null;
    return breakdowns;
  }
  applyPillars(participants, classes, breakdowns, mode);
  for (const b of breakdowns.values()) {
    b.badge = null;
    // The pillar view uses its own accounting. Legacy terms are transient inputs, not stored results.
    b.components = [];
    b.extras = [];
    delete b.transfers;
    delete b.impact;
    b.multikill = null;
    b.carry = null;
    b.win = 0;
    b.adjust = 0;
  }
  // A subset of the lobby cannot establish who led either side.
  if (complete) assignBadges(participants, breakdowns, true, true);
  return breakdowns;
}

export function computeMatchScores(
  participants: ScoreInput[],
  champions?: ChampionProfileMap,
): Map<number, PlayerScore> {
  const scores = new Map<number, PlayerScore>();
  for (const [id, b] of computeMatchScoreBreakdowns(participants, champions)) {
    scores.set(id, { score: b.score, raw: b.raw, badge: b.badge, breakdown: b });
  }
  return scores;
}

// FNV-1a over every number that shapes a score. Part of the startup recompute key, so changing a
// weight, benchmark or scale rescoring stored games without anyone remembering to bump a version.
export function scoreConfigHash(): string {
  const text = JSON.stringify([
    traitConfig,
    ratingConfig,
    ratingStyleConfig,
    SCORE_TUNING,
    MULTIKILL_BONUS,
    [WIN_BONUS, ARENA_WIN_BONUS, FIRST_PLACE_BONUS, FIRST_BLOOD_BONUS, OBJECTIVE_STEAL_BONUS],
    [CARRY_KNEE, CARRY_SPAN, CARRY_MAX],
    [LOW_SAMPLE_SECONDS, AFK, KDA_CAP, KP_CAP],
    [ARAM_WEIGHTS, SR_ROLE_WEIGHTS, SR_BENCH, SR_CLASS_MOD, ARENA_WEIGHTS, ARENA_PLACEMENT_WEIGHT],
    [ARAM_QUEUES, SR_QUEUES, ARENA_QUEUE_IDS].map((s) => [...s]),
    arenaLobbyShapes,
    [GENERIC_TUNING, CLASS_WEIGHTS, DEFAULT_WEIGHTS],
    [CHAMPION_CC, TYPICAL_CC],
    [PROFILE_TUNING, PROFILE_WEIGHTS, [...SITUATIONAL_ITEMS], [...MELEE_CHAMPIONS]],
    [CONTRIBUTION_LIVE, CONTRIBUTION_BONUS, MAYHEM_STYLE, MAYHEM_ITEM_GROUPS],
    [
      CLUTCH,
      IMPACT,
      SCORE_SHUTDOWN,
      LANE_LEAD,
      EPIC_CREDIT,
      RIFT_SUPPORT_WEIGHTS,
      RIFT_JUNGLE_WEIGHTS,
      RIFT_LANE_WEIGHTS,
    ],
  ]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
