import type { ArenaLobby, ChampionClassMap, ScoreBreakdown, ScoreInput } from "./opScore";
import { championTraits } from "./champion-traits.ts";
import { applyMatchTags } from "./rating-tags.ts";

export type RatingMode = "mayhem" | "rift" | "aram" | "swiftplay";
export type PillarId = "combat" | "survival" | "support" | "objectives" | "consistency";
export interface PillarScore {
  id: PillarId;
  score: number | null;
  weight: number;
  estimated?: boolean;
  note?: string;
}
export interface MatchTag {
  id: string;
  label: string;
  category: "flow" | "macro" | "combat" | "tank" | "objective";
  priority: number;
  description: string;
}
export interface TempoEvidence {
  score: number;
  source: "timeline" | "live";
  checkpoints: number;
  momentum?: number;
  laneLead?: boolean;
}
const ARAM_450 = {
  curve: 1.6,
  referenceScale: 1,
  combatWeight: 4,
  kpReference: 0.9,
  kdaReference: 8,
  tankWeight: 1.75,
  survivalWeight: 1,
  deathRateCap: 1.15,
  deadShareCap: 0.45,
  kpBaseline: 0.66,
  supportWeight: 1,
  enchanterWeight: 2.5,
  supportReferenceScale: 1.15,
  objectivesWeight: 1.2,
  goldPerMinute: 720,
  goldCeilingRatio: 1.4,
  towerDamageShare: 0.45,
  consistencyWeight: 1,
  base: 95,
};
const SWIFTPLAY_480 = {
  curve: 1.15,
  referenceScale: 1,
  combatWeight: 3.5,
  kpReference: 0.75,
  kdaReference: 8,
  goldPerMinute: 780,
  goldCeilingRatio: 1.4,
  objectivesWeight: 1.5,
  deathRateCap: 0.65,
  deadShareCap: 0.33,
  kpBaseline: 0.4,
  consistencyWeight: 1.25,
  lastCheckpoint: 3,
  base: 92,
};
// shortcut: duo references are provisional, fit when both duo formats have representative samples.
const ARENA = {
  curve: 1.15,
  trioCurve: 0.85,
  referenceScale: 1,
  placementPoints: 20,
  afkMinimumSeconds: 300,
  weights: { combat: 25, survival: 15, support: 15, consistency: 15 },
  damage: { standard: 4200, frontline: 3200, support: 2400 },
  kda: 5,
  taken: 9000,
  mitigated: 11000,
  frontlineParticipation: 0.55,
  deadShareCap: 0.5,
  protection: 1500,
  control: 12,
  minProtection: 300,
  minControl: 4,
  participation: 0.9,
};
export const ratingConfig = {
  arena: ARENA,
  swiftplay: SWIFTPLAY_480,
  aram: ARAM_450,
  mayhem: { curve: 8, referenceScale: 0.78 },
  rift: { curve: 2, referenceScale: 0.9 },
  base: 90,
  bonusCap: 10,
  impactCap: 4,
  minimumBuildSeconds: 600,
  minimumSpend: 2500,
  economyMayhem: 0.5,
};
const bounded = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x));
type Metric = { ratio: number; weight: number } | null;
function metric(value: number | null | undefined, target: number, weight: number): Metric {
  if (value == null || !Number.isFinite(value) || target <= 0) return null;
  return { ratio: bounded(value / target), weight };
}
function gradePillar(
  tuning: { curve: number; referenceScale: number },
  id: PillarId,
  weight: number,
  metrics: Metric[],
  round = Math.round,
): PillarScore {
  let total = 0,
    weights = 0;
  for (const m of metrics)
    if (m && m.weight > 0) {
      total += m.weight * Math.min(1, m.ratio / tuning.referenceScale) ** tuning.curve;
      weights += m.weight;
    }
  return {
    id,
    weight: weights ? weight : 0,
    score: weights ? round((total * 100) / weights) : null,
  };
}
const roleNames: Record<string, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MIDDLE: "Mid",
  BOTTOM: "Bottom",
  UTILITY: "Support",
};
const front = new Set(["Vanguard", "Warden", "Juggernaut", "Diver", "Skirmisher"]);
const sustainItems = new Set([1053, 3072, 3153, 3074, 6673]);
const keystones = new Set([8010, 8021, 8437]);
const dps = new Set([
  "AP Assassin",
  "AD Assassin",
  "DPS Marksman",
  "Caster / Poke Marksman",
  "Skirmisher",
]);
const apItems = new Set([3089, 3100, 4645, 4646, 6655, 3116, 3157, 3118, 3137]);
const adItems = new Set([3031, 3036, 3072, 3085, 6672, 6676, 3142, 3814, 6691, 6692, 3153]);
const tankItems = new Set([3083, 3084, 3075, 3143, 6665, 3110, 3065, 2502, 6662]);
const supportItems = new Set([3504, 6617, 6620, 6616, 3222, 3107]);
const augments = {
  tank: new Map([
    [41, 1.5],
    [1041, 1.5],
    [313, 1.5],
    [1353, 1.5],
    [181, 0.5],
    [1181, 0.5],
  ]),
  ap: new Map([
    [97, 0.5],
    [1097, 0.5],
    [129, 0.5],
    [1129, 0.5],
    [205, 0.5],
    [1205, 0.5],
  ]),
  ad: new Map([
    [84, 0.5],
    [1084, 0.5],
    [134, 1.5],
    [1134, 1.5],
    [206, 0.5],
    [1206, 0.5],
  ]),
};
export const ratingStyleConfig = {
  front: [...front],
  sustainItems: [...sustainItems],
  keystones: [...keystones],
  dps: [...dps],
  apItems: [...apItems],
  adItems: [...adItems],
  tankItems: [...tankItems],
  supportItems: [...supportItems],
  augments: Object.values(augments).map((m) => [...m]),
};
function buildProfile(
  p: ScoreInput,
  base: string | undefined,
  useAugments: boolean,
  arena = false,
) {
  const traits = championTraits(p.championId, base);
  const items = (p.items ?? []).map((id) =>
    (id >= 220000 && id < 230000) || (id >= 320000 && id < 330000) ? id % 10000 : id,
  );
  const selectedAugments = useAugments ? (p.augments ?? []) : [];
  const buildAugments = arena ? [...new Set(selectedAugments)] : selectedAugments;
  const signal = (group: Set<number>, augment?: Map<number, number>) => {
    const itemCount = items.filter((id) => group.has(id)).length;
    const matchingAugments = buildAugments.filter((id) => augment?.has(id));
    const augmentSignal =
      arena && itemCount === 0 && matchingAugments.length < 2
        ? 0
        : matchingAugments.reduce((sum, id) => sum + (augment?.get(id) ?? 0), 0);
    return itemCount * 2 + augmentSignal;
  };
  let subclass: string = traits.subclass ?? base ?? "Flexible";
  const reliable =
    arena ||
    ((p.gameDuration ?? 0) >= ratingConfig.minimumBuildSeconds &&
      (p.goldSpent == null || p.goldSpent >= ratingConfig.minimumSpend));
  if (reliable) {
    const ap = signal(apItems, augments.ap),
      ad = signal(adItems, augments.ad),
      tank = signal(tankItems, augments.tank),
      support = signal(supportItems);
    if (support >= 4 && support > Math.max(ap, ad, tank)) subclass = "Enchanter";
    else if (tank >= 4 && tank > Math.max(ap, ad, support)) subclass = "Vanguard";
    else if (
      ap >= 4 &&
      ap > Math.max(ad, tank, support) &&
      (front.has(subclass) || traits.hybridDamage || subclass === "Enchanter")
    )
      subclass = traits.hybridDamage ? "AP Assassin" : "Burst Mage";
    else if (
      ad >= 4 &&
      ad > Math.max(ap, tank, support) &&
      (front.has(subclass) ||
        traits.hybridDamage ||
        subclass === "Enchanter" ||
        p.championId === 555)
    )
      subclass =
        traits.hybridDamage || p.championId === 555
          ? "AD Assassin"
          : base === "Fighter"
            ? "Diver"
            : "DPS Marksman";
  }
  const tanky =
    front.has(subclass) ||
    (subclass === "Catcher" && (traits.tankyCatcher || [8439, 8465].includes(p.runes?.[0] ?? 0)));
  const selfSustain =
    traits.selfSustain ||
    (traits.sustainCombat &&
      (keystones.has(p.runes?.[0] ?? 0) || items.some((id) => sustainItems.has(id))));
  return { traits, subclass, tanky, selfSustain };
}
function endgameConsistency(
  p: ScoreInput,
  kp: number | null,
  benchmarks?: { deathRateCap: number; deadShareCap: number; kpBaseline: number },
): number {
  const duration = p.gameDuration;
  const hasDuration = duration != null && duration > 0;
  const ratios = [
    hasDuration ? 1 - p.deaths / (duration / 60) / (benchmarks?.deathRateCap ?? 1) : null,
    hasDuration && p.secondsDead != null
      ? 1 - p.secondsDead / duration / (benchmarks?.deadShareCap ?? 1)
      : null,
    benchmarks && kp != null ? 0.5 + kp - benchmarks.kpBaseline : kp,
  ].filter((ratio): ratio is number => ratio != null && Number.isFinite(ratio));
  return ratios.length
    ? Math.round((100 * ratios.reduce((sum, ratio) => sum + bounded(ratio), 0)) / ratios.length)
    : 50;
}

export function arenaPillarBreakdowns(
  players: ScoreInput[],
  classes: ChampionClassMap | undefined,
  lobby: ArenaLobby | null,
): Map<number, ScoreBreakdown> {
  const teamKills = new Map<number, number>();
  for (const p of players) {
    if (lobby && p.subteamId != null) {
      teamKills.set(p.subteamId, (teamKills.get(p.subteamId) ?? 0) + p.kills);
    }
  }

  const tuning =
    lobby?.size === 3 ? { curve: ARENA.trioCurve, referenceScale: ARENA.referenceScale } : ARENA;
  const pillar = (id: PillarId, weight: number, metrics: Metric[]) =>
    gradePillar(tuning, id, weight, metrics, (score) => score);
  const breakdowns = new Map<number, ScoreBreakdown>();
  for (const p of players) {
    const base = classes?.[p.championId];
    const { traits, subclass, tanky } = buildProfile(p, base, true, true);
    const supportProfile =
      base === "Support" || ["Enchanter", "Catcher", "Warden"].includes(subclass);
    const duration = p.gameDuration != null && p.gameDuration > 0 ? p.gameDuration : null;
    const rate = (value: number | null | undefined) =>
      value != null && duration != null ? value / Math.max(1, duration / 60) : null;
    const kills = p.subteamId == null ? 0 : (teamKills.get(p.subteamId) ?? 0);
    const takedowns = p.kills + p.assists;
    // An observed zero in time spent dead distinguishes a recorded idle player from missing data.
    const afk =
      lobby != null &&
      duration != null &&
      duration >= ARENA.afkMinimumSeconds &&
      p.secondsDead === 0 &&
      takedowns === 0 &&
      p.deaths === 0 &&
      p.totalDamageDealtToChampions === 0 &&
      p.totalDamageTaken === 0 &&
      p.totalHeal === 0 &&
      (p.allyProtection ?? 0) === 0 &&
      (p.timeCcingOthers ?? 0) === 0 &&
      players.some(
        (other) => other.subteamId === p.subteamId && other.totalDamageDealtToChampions > 0,
      );
    const participation = kills > 0 ? bounded(takedowns / kills) : null;
    const frontline =
      participation == null ? 1 : bounded(participation / ARENA.frontlineParticipation);
    const damageTarget = tanky
      ? ARENA.damage.frontline
      : supportProfile
        ? ARENA.damage.support
        : ARENA.damage.standard;
    const protection = rate(p.allyProtection);
    const control = rate(p.timeCcingOthers);
    const supportActive =
      supportProfile ||
      (protection != null && protection >= ARENA.minProtection) ||
      (control != null && control >= ARENA.minControl);
    const uptime =
      duration != null && p.secondsDead != null && p.secondsDead >= 0 && p.secondsDead <= duration
        ? bounded(1 - p.secondsDead / duration / ARENA.deadShareCap)
        : null;

    const combat = pillar("combat", ARENA.weights.combat, [
      metric(rate(p.totalDamageDealtToChampions), damageTarget, 0.6),
      metric(takedowns / Math.max(1, p.deaths), ARENA.kda, 0.4),
    ]);
    const survival = pillar(
      "survival",
      ARENA.weights.survival,
      tanky
        ? [
            metric(rate(p.totalDamageTaken * frontline), ARENA.taken, 1),
            metric(
              rate(p.damageSelfMitigated == null ? null : p.damageSelfMitigated * frontline),
              ARENA.mitigated,
              1,
            ),
          ]
        : [metric(uptime, 1, 1)],
    );
    const support = pillar(
      "support",
      ARENA.weights.support,
      supportActive
        ? [metric(protection, ARENA.protection, 2), metric(control, ARENA.control, 1)]
        : [],
    );
    const consistency = pillar("consistency", ARENA.weights.consistency, [
      metric(participation, ARENA.participation, 1),
    ]);
    if (consistency.score != null) {
      consistency.estimated = true;
      consistency.note = "Estimated from subteam kill participation (no round data)";
    }

    const individual = [combat, survival, support, consistency];
    const totalWeight = individual.reduce((sum, part) => sum + part.weight, 0);
    const placement =
      lobby && p.placement != null ? (100 * (lobby.teams - p.placement)) / (lobby.teams - 1) : null;
    const placementWeight = placement == null ? 0 : ARENA.placementPoints;
    const pointScale = totalWeight > 0 ? (100 - placementWeight) / totalWeight : 0;
    let raw = ((placement ?? 0) / 100) * placementWeight;
    for (const part of individual) {
      part.weight *= pointScale;
      if (part.score != null) {
        raw += (part.score / 100) * part.weight;
        part.score = Math.round(part.score);
      }
    }
    const objectives: PillarScore = {
      id: "objectives",
      score: placement == null ? null : Math.round(placement),
      weight: placementWeight,
      note: placement == null ? "Placement unavailable for incomplete Arena lobby" : undefined,
    };
    breakdowns.set(p.participantId, {
      system: "arena",
      variant: "pillars",
      cls: base ?? null,
      roleLabel: [traits.specialist ?? base, subclass].filter(Boolean).join(" \u00b7 "),
      subclass,
      pillars: [combat, survival, support, objectives, consistency],
      components: [],
      extras: [],
      multikill: null,
      carry: null,
      win: 0,
      adjust: 0,
      bonusesTotal: 0,
      impactTotal: 0,
      flags: { afk, lowSample: !lobby, consistencyFallback: consistency.estimated === true },
      raw: afk ? Math.min(raw, 10) : raw,
      score: Math.round(bounded(raw, 0, afk ? 10 : 100)),
      badge: null,
      tags: [],
    });
  }
  return breakdowns;
}

export function applyPillars(
  players: ScoreInput[],
  classes: ChampionClassMap | undefined,
  breakdowns: Map<number, ScoreBreakdown>,
  mode: RatingMode,
  complete: boolean,
) {
  const neutralScores = new Map<number, number>();
  const swiftplay = mode === "swiftplay";
  const rift = mode === "rift" || swiftplay;
  const aram = mode === "aram";
  const tuning = ratingConfig[mode];
  const benchmarks = aram ? ARAM_450 : swiftplay ? SWIFTPLAY_480 : undefined;
  const pillar = (id: PillarId, weight: number, metrics: Metric[]) =>
    gradePillar(tuning, id, weight, metrics);
  const runner = (pick: (p: ScoreInput) => number | null | undefined) => {
    const a = players
      .map(pick)
      .filter((x): x is number => x != null && Number.isFinite(x))
      .sort((a, b) => b - a);
    return a[1] ?? a[0] ?? 0;
  };
  const minutes = (p: ScoreInput) => Math.max(1, (p.gameDuration ?? 0) / 60);
  const damageRef = runner((p) => p.totalDamageDealtToChampions / minutes(p)),
    takenRef = runner((p) => p.totalDamageTaken / minutes(p));
  const supportReferenceScale = aram ? ARAM_450.supportReferenceScale : 1;
  const shieldRef = runner((p) => p.allyProtection) * supportReferenceScale,
    ccRef = runner((p) => p.timeCcingOthers) * supportReferenceScale;
  const hasVisionScores =
    rift &&
    players.some(
      (p) => p.visionScore != null && Number.isFinite(p.visionScore) && p.visionScore >= 0,
    );
  const sustain = (p: ScoreInput) =>
    p.healOnTeammates != null && p.damageSelfMitigated != null
      ? Math.max(0, p.totalHeal - p.healOnTeammates) + p.damageSelfMitigated
      : null;
  const sustainRef = runner(sustain);
  const mitigationRef = runner((x) => x.damageSelfMitigated),
    towerRef = runner((x) => x.turretTakedowns),
    objectiveRef = runner((x) => x.damageToObjectives);
  for (const p of players) {
    const b = breakdowns.get(p.participantId);
    if (!b) continue;
    const { traits, subclass, tanky, selfSustain } = buildProfile(
      p,
      classes?.[p.championId],
      !benchmarks,
    );
    const allies = players.filter((x) => x.teamId === p.teamId),
      kills = allies.reduce((n, x) => n + x.kills, 0);
    const kp = kills ? (p.kills + p.assists) / kills : null;
    const rate = p.deaths / minutes(p),
      kda = (p.kills + p.assists * 0.7) / Math.max(1, 1 + rate * 10);
    const role = p.teamPosition ?? "",
      utility = rift && role === "UTILITY";
    const caster = ["Burst Mage", "Artillery / Poke", "Battlemage"].includes(subclass);
    const roleSubclass = rift && role === "BOTTOM" && caster ? "APC" : subclass;
    const combat = pillar("combat", benchmarks?.combatWeight ?? 3, [
      metric(p.totalDamageDealtToChampions / minutes(p), damageRef, 2),
      metric(kp, benchmarks?.kpReference ?? 0.9, 1),
      metric(kda, benchmarks?.kdaReference ?? 8, 1),
      rift ? metric(b.components.find((c) => c.key === "laneLead")?.ratio, 1, 0.65) : null,
    ]);
    const survival = pillar(
      "survival",
      tanky ? (aram ? ARAM_450.tankWeight : 2) : aram ? ARAM_450.survivalWeight : 1,
      tanky
        ? [
            metric(
              kp == null ? null : (p.totalDamageTaken / minutes(p)) * bounded(kp / 0.65),
              takenRef,
              2,
            ),
            metric(p.damageSelfMitigated, mitigationRef, 1),
            selfSustain ? metric(sustain(p), sustainRef, 1) : null,
          ]
        : [
            metric(
              p.secondsDead != null && p.gameDuration
                ? 1 - p.secondsDead / p.gameDuration / (benchmarks?.deadShareCap ?? 1)
                : null,
              1,
              1,
            ),
          ],
    );
    const vision = p.visionScore ?? (utility && hasVisionScores ? 0 : null);
    const control =
      dps.has(subclass) && !utility
        ? []
        : [
            subclass === "Enchanter" || subclass === "Catcher"
              ? metric(p.allyProtection, shieldRef, 2)
              : null,
            traits.lightControl || dps.has(subclass) ? null : metric(p.timeCcingOthers, ccRef, 1),
            rift
              ? metric(
                  vision == null ? null : vision / minutes(p),
                  utility ? 1.8 : 1,
                  utility ? 2 : 1,
                )
              : null,
          ];
    const primarySupport = utility || subclass === "Enchanter";
    const support = pillar(
      "support",
      aram
        ? primarySupport
          ? ARAM_450.enchanterWeight
          : ARAM_450.supportWeight
        : primarySupport
          ? 2.5
          : 1,
      control,
    );
    const gold = benchmarks
      ? metric(
          p.goldEarned / minutes(p),
          benchmarks.goldPerMinute * benchmarks.goldCeilingRatio,
          aram ? 2 : 1,
        )
      : metric(p.goldEarned / minutes(p), rift ? 540 : 820, rift ? 1 : 7);
    const tower = metric(p.turretTakedowns, towerRef, rift || aram ? 1 : 3);
    // The scoring weight uses its historical rule independently of the display tag.
    const splitWeight =
      rift &&
      role !== "UTILITY" &&
      role !== "JUNGLE" &&
      p.cs != null &&
      p.cs / minutes(p) >= 7 &&
      kp != null &&
      kp < 0.55 &&
      ((p.turretTakedowns ?? 0) >= 3 ||
        (p.damageDealtToTurrets ?? 0) >= 4000 ||
        (p.damageDealtToTurrets != null &&
          p.damageDealtToTurrets > 0 &&
          allies.every((ally) => ally.damageDealtToTurrets != null) &&
          p.damageDealtToTurrets >=
            0.25 * allies.reduce((sum, ally) => sum + (ally.damageDealtToTurrets ?? 0), 0)));
    const teamTowerDamage =
      aram && allies.length === 5 && allies.every((ally) => ally.damageDealtToTurrets != null)
        ? allies.reduce((sum, ally) => sum + (ally.damageDealtToTurrets ?? 0), 0)
        : 0;
    const towerDamage =
      p.damageDealtToTurrets != null && teamTowerDamage > 0
        ? metric(p.damageDealtToTurrets / teamTowerDamage, ARAM_450.towerDamageShare, 1)
        : null;
    const objectives = pillar(
      "objectives",
      splitWeight
        ? 2.5
        : (benchmarks?.objectivesWeight ?? (rift ? 1.5 : ratingConfig.economyMayhem)),
      aram
        ? [gold, towerDamage, tower]
        : [
            gold,
            tower,
            rift && !utility ? metric(p.cs == null ? null : p.cs / minutes(p), 8, 1) : null,
            rift ? metric(p.damageToObjectives, objectiveRef, 1) : null,
          ],
    );
    const tempo = p.tempo;
    const consistencyWeight = benchmarks?.consistencyWeight ?? 1;
    const consistency: PillarScore = tempo
      ? {
          id: "consistency",
          score: Math.round(tempo.score),
          weight: consistencyWeight,
          note: tempo.checkpoints + " checkpoints · " + tempo.source,
        }
      : {
          id: "consistency",
          score: endgameConsistency(p, kp, benchmarks),
          weight: consistencyWeight,
          estimated: true,
          note: "Estimated from end-of-game stats (no timeline data)",
        };
    const pillars = [combat, survival, support, objectives, consistency];
    if (traits.focus) {
      const [id, factor] = traits.focus;
      const focused = pillars.find((pillar) => pillar.id === id);
      if (focused) focused.weight *= factor;
    }
    const weights = pillars.reduce((sum, x) => sum + x.weight, 0);
    const avg = weights
      ? pillars.reduce((sum, x) => sum + (x.score ?? 0) * x.weight, 0) / weights
      : 0;
    const second = allies
      .filter((x) => x.participantId !== p.participantId)
      .reduce((n, x) => Math.max(n, x.totalDamageDealtToChampions), 0);
    const lead = second ? p.totalDamageDealtToChampions / second : 0;
    const carry = mode === "mayhem" && allies.length === 5 ? 4 * bounded((lead - 1.2) / 0.5) : 0;
    const multikill = p.pentaKills
      ? 4.5
      : p.quadraKills
        ? 3.375
        : p.tripleKills
          ? 2.25
          : p.doubleKills
            ? 1.125
            : 0;
    const victoryBonus = p.win ? 4 : 0;
    const uncappedBonus =
      victoryBonus +
      carry +
      multikill +
      Math.min(1.5, (p.soloKills ?? 0) * 0.5) +
      Math.min(1.6, (p.outnumberedKills ?? 0) * 0.8) +
      Math.min(1.8, (p.saveAllyFromDeath ?? 0) * 0.6) +
      (p.firstBlood ? 0.5 : 0) +
      (rift && p.objectivesStolen ? 1 : 0);
    const bonus = Math.min(ratingConfig.bonusCap, uncappedBonus);
    const damage = allies.reduce((n, x) => n + x.totalDamageDealtToChampions, 0),
      teamGold = allies.reduce((n, x) => n + x.goldEarned, 0);
    const share = teamGold ? p.goldEarned / teamGold : 0,
      roi = damage && share ? p.totalDamageDealtToChampions / damage / share : 1;
    const roiImpact =
      allies.length === 5 &&
      minutes(p) >= 10 &&
      share >= 0.12 &&
      !["Vanguard", "Warden", "Catcher", "Enchanter"].includes(subclass)
        ? roi >= 1
          ? 2.5 * bounded((roi - 1) / 0.35)
          : -2 * bounded((1 - roi) / 0.3)
        : 0;
    const impact = bounded(
      roiImpact + (tempo?.momentum ?? 0) - (p.largeShutdownsConceded ?? 0),
      -ratingConfig.impactCap,
      ratingConfig.impactCap,
    );
    b.variant = "pillars";
    b.pillars = pillars;
    b.subclass = roleSubclass;
    b.roleLabel = [
      rift ? (roleNames[role] ?? "Flexible role") : null,
      [traits.specialist ?? classes?.[p.championId], roleSubclass].filter(Boolean).join(" · "),
    ]
      .filter(Boolean)
      .join(" | ");
    b.bonusesTotal = bonus;
    b.impactTotal = impact;
    b.raw = ((benchmarks?.base ?? ratingConfig.base) / 100) * avg + bonus + impact;
    b.flags.consistencyFallback = tempo == null;
    b.score = Math.round(bounded(b.raw, 0, b.flags.afk ? 10 : 100));
    b.tags = [];
    if (complete) {
      const withoutVictory =
        b.raw - bonus + Math.min(ratingConfig.bonusCap, uncappedBonus - victoryBonus);
      neutralScores.set(p.participantId, bounded(withoutVictory, 0, b.flags.afk ? 10 : 100));
    }
  }
  if (complete) applyMatchTags(players, breakdowns, mode, neutralScores);
}
