import { ARENA_QUEUE_IDS, hasSavedStats, isArenaQueue } from "./queues.ts";
import { CHAMPION_CC, TYPICAL_CC } from "./champion-cc.ts";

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
  describeStyle?: boolean;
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
  // The player's stat: KDA ratio for "kda", a 0–1 fraction for "kp" and "obj", per-minute rates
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
  components: ScoreComponent[];
  multikill: { label: string; points: number } | null;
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
      !value.components.every(
        (c: ScoreComponent) =>
          c &&
          typeof c.key === "string" &&
          [c.value, c.reference, c.weight, c.points].every(Number.isFinite),
      ) ||
      (value.multikill != null && !Number.isFinite(value.multikill.points)) ||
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

// Relative sizes of the multikill bonus; a penta earns PROFILE_TUNING.multikill
const MULTIKILL_BONUS = { penta: 0.6, quadra: 0.45, triple: 0.3, double: 0.15 };

// The damage leader is compared against the runner-up: a 20% lead is the floor and a 70% lead
// earns the whole bonus.
const CARRY_KNEE = 1.2;

const CARRY_SPAN = 0.5;

// A player with almost no damage and gold per minute was not playing
const AFK = { dmg: 40, gold: 110, minSeconds: 360 };

const KDA_CAP = 8;

const KP_CAP = 0.9;

// ---- Shared pieces --------------------------------------------------------------------------------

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
  // Calibrated on 20,780 ARAM Mayhem scores: median 62, 90+ 4.4%, exactly 100 0.9%
  base: 107.5,
  curve: 1.3,
  multikill: 7,
  carry: 7,
  // Multiple of the team average that earns a part in full
  full: { dmg: 1.6, gold: 1.6, taken: 1.7, heal: 3, vision: 2.3, cs: 1.5 },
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
  [
    2501, 2502, 2504, 3001, 3026, 3053, 3065, 3068, 3071, 3073, 3075, 3078, 3083, 3084, 3110, 3119,
    3143, 3156, 3161, 3748, 4401, 6333, 6610, 6631, 6632, 6662, 6665,
  ].filter((id) => !SITUATIONAL_ITEMS.has(id)),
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
  lobby: { dmg: number; runnerUpDmg: number },
  champion: ChampionProfile | undefined,
  rift: boolean,
  complete: boolean,
) {
  const t = PROFILE_TUNING;
  const { profile, reason } = playStyle(p, mates, champion);
  // "A/B" averages the two classes; an unknown champion is weighed as a Fighter
  const rows = (profile ?? "Fighter").split("/").map((name) => PROFILE_WEIGHTS[name]);
  const weights = PROFILE_KEYS.map(
    (key, i) =>
      // Lane farm is the carry's job, and only Summoner's Rift has objectives, wards and lanes
      (i >= 7 && (!rift || (key === "cs" && p.teamPosition === "UTILITY"))
        ? 0
        : rows.reduce((sum, row) => sum + row[i], 0)) / rows.length,
  );
  // Champions with little crowd control in their kit are graded on it less, or not at all
  const typicalCc = CHAMPION_CC[p.championId] ?? TYPICAL_CC;
  weights[PROFILE_KEYS.indexOf("cc")] *= Math.min(1, typicalCc / TYPICAL_CC);
  const hybrid = profile === "Bruiser" || profile === "Battlemage" ? t.hybrid : 1;

  type Part = { value: number; reference: number; ratio: number } | null;
  const part = (value: number | null | undefined, reference: number): Part =>
    value == null || !Number.isFinite(value)
      ? null
      : { value, reference, ratio: reference > 0 ? clamp01(value / reference) : 0 };
  const teamAverage = (pick: (m: ScoreInput) => number | null | undefined) =>
    mates.reduce((sum, m) => sum + n(pick(m)), 0) / mates.length;
  const fromTeam = (pick: (m: ScoreInput) => number | null | undefined, full: number): Part =>
    part(pick(p), teamAverage(pick) * full);
  const perMinute = (value: number | null | undefined, best: number): Part =>
    part(value == null ? null : value / minutesOf(p), best / minutesOf(p));
  const teamKills = mates.reduce((sum, m) => sum + m.kills, 0);
  const objectives = [
    fromTeam((m) => m.damageToObjectives, t.full.dmg),
    fromTeam(takedownsOf, t.full.dmg),
  ].flatMap((o) => (o && o.reference > 0 ? [o.ratio] : []));
  const parts: Record<ProfileKey, Part> = {
    kda: part((p.kills + p.assists) / Math.max(p.deaths, 1), KDA_CAP),
    kp: part(teamKills > 0 ? (p.kills + p.assists) / teamKills : 0, KP_CAP),
    dmg: fromTeam((m) => m.totalDamageDealtToChampions, t.full.dmg * hybrid),
    taken: fromTeam(frontOf, t.full.taken * hybrid),
    heal: fromTeam(protectionOf, t.full.heal),
    cc: perMinute(p.timeCcingOthers, typicalCc * t.ccFull * (rift ? t.riftCc : 1) * minutesOf(p)),
    gold: fromTeam((m) => m.goldEarned, t.full.gold),
    obj: objectives.length
      ? part(objectives.reduce((a, b) => a + b, 0) / objectives.length, 1)
      : null,
    vision: perMinute(p.visionScore, teamAverage((m) => m.visionScore) * t.full.vision),
    cs: perMinute(p.cs, teamAverage((m) => m.cs) * t.full.cs),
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
  const afk = complete && isAfk(p);
  const breakdown: ScoreBreakdown = {
    version: SCORE_FORMULA_VERSION,
    queueId: p.queueId ?? undefined,
    cls: p.describeStyle ? profile : null,
    styleLabel: p.describeStyle ? reason : "",
    components,
    multikill,
    carry,
    flags: { afk },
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
    if (isAfk(p)) continue;
    playing.set(team(p), [...(playing.get(team(p)) ?? []), p]);
  }
  const { top, second } = topTwo(participants.map((p) => p.totalDamageDealtToChampions));
  const lobby = {
    dmg: top,
    runnerUpDmg: second,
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
  const queueId = participants[0].queueId;
  if ((queueId != null && !hasSavedStats(queueId)) || participants.every((p) => p.kills === 0)) {
    return new Map();
  }
  if (
    participants.some(
      (p) =>
        ![
          p.kills,
          p.deaths,
          p.assists,
          p.totalDamageDealtToChampions,
          p.totalDamageTaken,
          p.goldEarned,
        ].every((value) => Number.isFinite(value) && value >= 0),
    )
  )
    return new Map();
  const arena = isArenaQueue(queueId);
  const lobby = arena ? completeArenaLobby(participants) : null;
  const complete = !arena && completeTwoSidedLobby(participants);
  const breakdowns = profileBreakdowns(participants, champions, lobby != null || complete);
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
): Map<number, PlayerScore> {
  const scores = new Map<number, PlayerScore>();
  for (const [id, b] of computeMatchScoreBreakdowns(participants, champions)) {
    scores.set(id, { score: b.score, raw: b.raw, badge: b.badge, breakdown: b });
  }
  return scores;
}

// A what-if for the score calculator: the same breakdown with some numbers swapped. What counts as
// full credit stays as it was in the game, since the team averages behind it came from the real
// stats. Bonuses follow the counts and the damage lead you give, or stay as scored.
export function rescoreBreakdown(
  b: ScoreBreakdown,
  edit: {
    values?: Partial<Record<ScoreComponentKey, number>>;
    multikills?: { double: number; triple: number; quadra: number; penta: number };
    // Multiple of the runner-up's damage; below the knee it earns nothing
    lead?: number;
  },
): {
  components: ScoreComponent[];
  multikill: number;
  carry: number;
  raw: number;
  score: number;
} {
  const t = PROFILE_TUNING;
  const components = b.components.map((c) => {
    const value = edit.values?.[c.key] ?? c.value;
    const ratio = c.reference > 0 ? clamp01(value / c.reference) : 0;
    return { ...c, value, ratio, points: c.weight * ratio ** t.curve };
  });
  const m = edit.multikills;
  const mk = m
    ? multikillOf({
        doubleKills: m.double,
        tripleKills: m.triple,
        quadraKills: m.quadra,
        pentaKills: m.penta,
      } as ScoreInput)
    : null;
  const multikill = m
    ? mk
      ? (mk.unscaled / MULTIKILL_BONUS.penta) * t.multikill
      : 0
    : (b.multikill?.points ?? 0);
  const carry = edit.lead != null ? carryOf(edit.lead, t.carry) : (b.carry?.points ?? 0);
  const raw = components.reduce((sum, c) => sum + c.points, 0) + multikill + carry;
  return {
    components,
    multikill,
    carry,
    raw,
    score: Math.round(Math.min(b.flags.afk ? 10 : 100, Math.max(10, raw))),
  };
}

// FNV-1a over every number that shapes a score. Part of the startup recompute key, so changing a
// weight, benchmark or scale rescoring stored games without anyone remembering to bump a version.
export function scoreConfigHash(): string {
  const text = JSON.stringify([
    MULTIKILL_BONUS,
    [CARRY_KNEE, CARRY_SPAN, AFK, KDA_CAP, KP_CAP],
    [[...SR_QUEUES], [...ARENA_QUEUE_IDS], arenaLobbyShapes],
    [CHAMPION_CC, TYPICAL_CC],
    [PROFILE_TUNING, PROFILE_WEIGHTS, [...FRONT_ITEMS], [...MELEE_CHAMPIONS]],
  ]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
