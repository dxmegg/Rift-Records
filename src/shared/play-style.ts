import {
  classOfRole,
  DRAIN_TANK_IDS,
  isOfficialSubclass,
  WIKI_ROLES,
  type AppClass,
} from "./champion-roles.ts";
import { ITEM_KINDS, itemKind, type ItemKind } from "./item-roles.ts";

// Tuning that decides the build subclass; hashed into the score key with the rest.
export const STYLE_TUNING = {
  // Finished items needed before the build speaks; fewer and the match statistics decide
  minItems: 2,
  // Multiple of the team's average self-healing that makes a tank a Drain Tank
  drainHeal: 2.5,
};

export type BuildStyle =
  | "Healer"
  | "Crit"
  | "Lethality"
  | "On-Hit"
  | "Bruiser"
  | "Battlemage"
  | "Caster"
  | "Burst Mage"
  | "Poke"
  | "Duelist"
  | "Engage"
  | "Tank"
  | "Battle Tank"
  | "Drain Tank"
  | "Standard";

export type DamageKind = "AD" | "AP" | "Hybrid";

export interface PlayStyle {
  cls: AppClass | null;
  // Official wiki subclass; null for Marksman, Specialist and champions outside the table
  official: string | null;
  // One build subclass, two when no kind has most of the items, or Standard
  build: BuildStyle[];
  // Share of magic damage: AP from 60%, Hybrid from 40%. Display only, never scored.
  damage: DamageKind | null;
  reason: string;
}

export interface StyleSignals {
  championId: number;
  // Class from the game data, for a champion the wiki table does not have
  fallbackClass?: string;
  items: readonly number[];
  // Multiples of the team average; null when the team cannot be read
  // Damage of an attacker (the profile's own threshold)
  highDamage: boolean;
  selfHealShare: number | null;
  // What the statistics alone say, used when the build does not speak: healing and shielding allies
  // without the damage of an attacker, or the frontline without it
  statHealer: boolean;
  statFront: boolean;
  magicDamage?: number | null;
  physicalDamage?: number | null;
  trueDamage?: number | null;
}

// Which official subclass the build points at, for a champion with two
const PREFERRED_ROLES: Partial<Record<ItemKind, readonly string[]>> = {
  Healer: ["Enchanter"],
  Caster: ["Burst", "Artillery", "Battlemage"],
  Battlemage: ["Battlemage"],
  Tank: ["Vanguard", "Warden"],
  Bruiser: ["Skirmisher"],
  Crit: ["Skirmisher"],
  "On-Hit": ["Skirmisher"],
  Lethality: ["Assassin"],
};

// Class a build moves a Specialist to
const SPECIALIST_BUILD_CLASS: Partial<Record<ItemKind, AppClass>> = {
  Healer: "Support",
  Caster: "Mage",
  Battlemage: "Mage",
  Crit: "Marksman",
  "On-Hit": "Marksman",
  Lethality: "Assassin",
  Bruiser: "Fighter",
  Tank: "Tank",
};

export function damageKindOf(
  magic?: number | null,
  physical?: number | null,
  truth?: number | null,
) {
  const total = (magic ?? 0) + (physical ?? 0) + (truth ?? 0);
  if (!(total > 0)) return null;
  const share = (magic ?? 0) / total;
  return share >= 0.6 ? "AP" : share >= 0.4 ? "Hybrid" : "AD";
}

const KIND_ORDER: ItemKind[] = [...(Object.keys(ITEM_KINDS) as ItemKind[]), "Tank"];

// The kinds with most of the recognized items, or the two largest when none has most
function dominantKinds(items: readonly number[]): { kinds: ItemKind[]; reason: string } | null {
  const counts = new Map<ItemKind, number>();
  for (const id of items) {
    const kind = id ? itemKind(id) : undefined;
    if (kind) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const recognized = [...counts.values()].reduce((a, b) => a + b, 0);
  if (recognized < STYLE_TUNING.minItems) return null;
  // Ties go by the fixed order of the kinds, so equal builds always get the same pair
  const order = (k: ItemKind) => KIND_ORDER.indexOf(k);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || order(a[0]) - order(b[0]));
  if (ranked[0][1] * 2 > recognized) return { kinds: [ranked[0][0]], reason: "most of the items" };
  return { kinds: ranked.slice(0, 2).map(([k]) => k), reason: "items split between two kinds" };
}

export function classifyPlayStyle(s: StyleSignals): PlayStyle {
  const damage = damageKindOf(s.magicDamage, s.physicalDamage, s.trueDamage);
  const roles = WIKI_ROLES[s.championId] ?? [];
  const found = dominantKinds(s.items);
  const kinds: ItemKind[] = found?.kinds ?? [];
  let reason = found?.reason ?? "";
  if (!found) {
    // Fewer than two recognized items: the statistics, then Standard
    if (s.statHealer) {
      kinds.push("Healer");
      reason = "healing and shielding allies";
    } else if (s.statFront) {
      kinds.push("Tank");
      reason = "frontline";
    } else reason = "no clear build";
  }

  // The official subclass: the role the build points at, else the first one
  const preferred = kinds.flatMap((k) => PREFERRED_ROLES[k] ?? []);
  let role: string | null = roles.find((r) => preferred.includes(r)) ?? roles[0] ?? null;

  const lead = kinds[0];
  const build = kinds.map((k): BuildStyle => {
    if (k === "Caster")
      return role === "Burst" ? "Burst Mage" : role === "Artillery" ? "Poke" : "Caster";
    if ((k === "Bruiser" || k === "Crit" || k === "On-Hit") && role === "Skirmisher")
      return "Duelist";
    if (k === "Tank") {
      if (DRAIN_TANK_IDS.has(s.championId) || (s.selfHealShare ?? 0) >= STYLE_TUNING.drainHeal)
        return "Drain Tank";
      if (s.highDamage) return "Battle Tank";
      return role === "Vanguard" ? "Engage" : "Tank";
    }
    return k;
  });
  const specialistClass =
    roles[0] === "Specialist" && lead ? SPECIALIST_BUILD_CLASS[lead] : undefined;
  let cls: AppClass | null =
    specialistClass ??
    (role ? classOfRole(role, s.championId) : ((s.fallbackClass as AppClass | undefined) ?? null));
  // A tank build makes a tank of any champion, except a Battle Tank, which fights like a Fighter
  if (kinds.length === 1 && lead === "Tank") cls = build[0] === "Battle Tank" ? "Fighter" : "Tank";
  if (role && classOfRole(role, s.championId) !== cls) role = null;
  const official = role && isOfficialSubclass(role) ? role : null;

  // Two kinds can map to one subclass (Crit and On-Hit on a Skirmisher are both Duelist)
  const distinct = [...new Set(build)];
  if (distinct.length === 0) distinct.push("Standard");
  return { cls, official, build: distinct, damage, reason };
}
