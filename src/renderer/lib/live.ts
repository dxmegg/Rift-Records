import type { LiveEvent, LiveFull, LivePlayer, SummonerSpellData } from "../../shared/api";
import { riotIdKey, uniqueMatch } from "../../shared/live-identity";
import { playerTotal } from "./liveSession";
import {
  ARENA_QUEUE_IDS,
  MAYHEM_QUEUE_IDS,
  QUEUE_ID_ARAM,
  QUEUE_SCOPE_ARAM,
  QUEUE_SCOPE_ARENA,
  QUEUE_SCOPE_MAYHEM,
} from "../../shared/queues";
import { formatCompact, formatPlain } from "./format";
import { liveAccents } from "./gamePalettes";
import { ratioToPercent } from "./liveStats";

export const MODE_LABELS: Record<string, string> = {
  CLASSIC: "Summoner's Rift",
  ARAM: "ARAM",
  KIWI: "ARAM Mayhem",
  CHERRY: "Arena",
  URF: "URF",
  ARURF: "ARURF",
  ONEFORALL: "One for All",
  NEXUSBLITZ: "Nexus Blitz",
  ULTBOOK: "Ultimate Spellbook",
  TUTORIAL: "Tutorial",
  PRACTICETOOL: "Practice Tool",
  STRAWBERRY: "Swarm",
};

export const MAP_LABELS: Record<number, string> = {
  11: "Summoner's Rift",
  12: "Howling Abyss",
  21: "Nexus Blitz",
  22: "Convergence",
  30: "Rings of Wrath",
};

// The queues that count as the same mode as this one
export function modeScope(queue: number): number {
  if (MAYHEM_QUEUE_IDS.includes(queue)) return QUEUE_SCOPE_MAYHEM;
  if (ARENA_QUEUE_IDS.includes(queue)) return QUEUE_SCOPE_ARENA;
  return queue === QUEUE_ID_ARAM ? QUEUE_SCOPE_ARAM : queue;
}

export const modeLabel = (mode: string): string => MODE_LABELS[mode] ?? (mode || "Unknown mode");
export const mapLabel = (num: number, name: string): string =>
  MAP_LABELS[num] ?? (name || (num ? `Map ${num}` : "Unknown map"));

export function fmtClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, "0");
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

export const compact = formatCompact;

export const kdaRatio = (k: number, d: number, a: number): number => (k + a) / Math.max(1, d);

// ---- Stat formatting ----------------------------------------------------------------------------
const penFromMultiplier = (v: number): number => (v >= 0 && v <= 1 ? (1 - v) * 100 : NaN);

// `icon` is a key of STAT_ICON_FILES; rows without one get a lettered badge instead
export type StatRow = {
  label: string;
  value: string;
  hint?: string;
  accent?: string;
  icon?: string;
  // Highest value this game, only set when it is above the current one
  peak?: string;
};

// Stat icons from CommunityDragon's rune stat-mod art; the game has no icons for the rest of the stats
const STAT_ICON_FILES: Record<string, string> = {
  attackDamage: "statmodsattackdamageicon",
  abilityPower: "statmodsabilitypowericon",
  attackSpeed: "statmodsattackspeedicon",
  abilityHaste: "statmodscdrscalingicon",
  armor: "statmodsarmoricon",
  magicResist: "statmodsmagicresicon",
  maxHealth: "statmodshealthplusicon",
  moveSpeed: "statmodsmovementspeedicon",
  tenacity: "statmodstenacityicon",
};

// The match-history client art covers gold and minions
const CLIENT_ICON_URL =
  "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-match-history/global/default";
const STAT_EXTRA_ICON_URLS: Record<string, string> = {
  gold: `${CLIENT_ICON_URL}/icon_gold.png`,
  itemValue: `${CLIENT_ICON_URL}/icon_gold.png`,
  creepScore: `${CLIENT_ICON_URL}/icon_minions.png`,
  kills: `${CLIENT_ICON_URL}/kills.png`,
  deaths: `${CLIENT_ICON_URL}/dead_red.png`,
};

export const statIconUrl = (key: string | undefined): string | null => {
  if (!key) return null;
  if (STAT_ICON_FILES[key])
    return `https://raw.communitydragon.org/latest/game/assets/perks/statmods/${STAT_ICON_FILES[key]}.png`;
  return STAT_EXTRA_ICON_URLS[key] ?? null;
};

// Stats with no official art get the icon of an item that stands for them; shown without the item tooltip
export const STAT_ITEM_ICONS: Record<string, number> = {
  critChance: 3031, // Infinity Edge
  lifeSteal: 3072, // Bloodthirster
  omnivamp: 3146, // Hextech Gunblade
  effectiveHpPhysical: 3075, // Thornmail
  effectiveHpMagic: 3156, // Maw of Malmortius
  physicalLethality: 3142, // Youmuu's Ghostblade
  magicPenetrationFlat: 3135, // Void Staff
  healthRegenRate: 3083, // Warmog's Armor
  attackRange: 3085, // Runaan's Hurricane
  level: 3041, // Mejai's Soulstealer
  armorPenetrationPercent: 3036, // Lord Dominik's Regards
  bonusArmorPenetrationPercent: 3071, // Black Cleaver
  magicPenetrationPercent: 3020, // Sorcerer's Shoes
  assists: 3222, // Mikael's Blessing
  magicLethality: 4645, // Shadowflame
  physicalVamp: 3153, // Blade of the Ruined King
  spellVamp: 3165, // Morellonomicon
  healShieldPower: 3504, // Ardent Censer
  wardScore: 3340, // Stealth Ward
  critDamage: 3508, // Essence Reaver
  resourceMax: 3070, // Tear of the Goddess
  resourceRegenRate: 3004, // Manamune
};

// Keys statGroups already shows (or the meters on the champion panel use); anything else goes to "Other"
const SHOWN_STATS = new Set([
  "attackDamage",
  "abilityPower",
  "attackSpeed",
  "critChance",
  "critDamage",
  "abilityHaste",
  "physicalLethality",
  "magicLethality",
  "armorPenetrationFlat",
  "armorPenetrationPercent",
  "bonusArmorPenetrationPercent",
  "magicPenetrationFlat",
  "magicPenetrationPercent",
  "bonusMagicPenetrationPercent",
  "lifeSteal",
  "physicalVamp",
  "spellVamp",
  "omnivamp",
  "armor",
  "magicResist",
  "maxHealth",
  "healthRegenRate",
  "tenacity",
  "healShieldPower",
  "moveSpeed",
  "attackRange",
  "resourceRegenRate",
  "currentHealth",
  "resourceValue",
  "resourceMax",
  "resourceType",
]);

const prettyKey = (key: string): string => {
  const spaced = key.replace(/([A-Z])/g, " $1").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

const n = (stats: Record<string, number | string>, key: string): number => {
  const v = stats[key];
  return typeof v === "number" ? v : NaN;
};

const f0 = (v: number) => formatPlain(v, 0);
const f1 = (v: number) => formatPlain(v, 1);
const f2 = (v: number) => formatPlain(v, 2);
const pct = (v: number) => (Number.isFinite(v) ? `${f1(v)}%` : "—");

// A zero with no earlier peak to show; stats without a tracked peak fold away even if once above zero
export const isZeroRow = (row: StatRow): boolean => /^0%?$/.test(row.value) && !row.peak;

// The stats worth announcing; health, level or gold would beat a record in half the games
const RECORD_STATS = new Set(["attackDamage", "abilityPower", "armor", "magicResist", "maxHealth"]);

// Stats that are above the best of every earlier game on this champion
export function newBests(
  stats: Record<string, number | string>,
  peaks: Record<string, number>,
  earlier: Array<{ stat: string; peak: number }>,
): Set<string> {
  return new Set(
    earlier
      .filter(
        ({ stat, peak }) =>
          RECORD_STATS.has(stat) && Math.max(n(stats, stat) || 0, peaks[stat] ?? 0) > peak,
      )
      .map(({ stat }) => stat),
  );
}

export function statGroups(
  stats: Record<string, number | string>,
  peaks: Record<string, number> = {},
): Array<{ title: string; rows: StatRow[] }> {
  // The highest value this game, shown only once it is above what the champion has now
  const pk = (key: string, fmt: (v: number) => string): string | undefined => {
    const p = peaks[key];
    return p !== undefined && (!Number.isFinite(n(stats, key)) || p > n(stats, key) * 1.001 + 0.001)
      ? fmt(p)
      : undefined;
  };
  const crit = ratioToPercent(n(stats, "critChance"));
  const critDmg = n(stats, "critDamage");
  const as = n(stats, "attackSpeed");
  const ad = n(stats, "attackDamage");
  const armor = n(stats, "armor");
  const mr = n(stats, "magicResist");
  const hp = n(stats, "maxHealth");
  // Damage reduction 100/(100+x): effective health is health divided by what gets through
  const ehpPhys = hp * (1 + armor / 100);
  const ehpMagic = hp * (1 + mr / 100);
  const critMult = critDmg > 5 ? critDmg / 100 : critDmg;

  const offense: StatRow[] = [
    {
      label: "Attack damage",
      value: f0(ad),
      accent: liveAccents.attackDamage,
      icon: "attackDamage",
      peak: pk("attackDamage", f0),
    },
    {
      label: "Ability power",
      value: f0(n(stats, "abilityPower")),
      accent: liveAccents.abilityPower,
      icon: "abilityPower",
      peak: pk("abilityPower", f0),
    },
    { label: "Attack speed", value: f2(as), icon: "attackSpeed", peak: pk("attackSpeed", f2) },
    {
      label: "Crit chance",
      value: pct(crit),
      icon: "critChance",
      peak: pk("critChance", (v) => pct(ratioToPercent(v))),
    },
    { label: "Crit damage", value: pct(critMult * 100), icon: "critDamage" },
    {
      label: "Ability haste",
      value: f0(n(stats, "abilityHaste")),
      accent: liveAccents.abilityHaste,
      icon: "abilityHaste",
      peak: pk("abilityHaste", f0),
    },
  ];
  const flatPen: Array<[string, string]> = [
    ["Lethality", "physicalLethality"],
    ["Magic lethality", "magicLethality"],
    ["Armor pen (flat)", "armorPenetrationFlat"],
    ["Magic pen (flat)", "magicPenetrationFlat"],
  ];
  for (const [label, icon] of flatPen)
    if (Number.isFinite(n(stats, icon))) offense.push({ label, value: f0(n(stats, icon)), icon });
  const percentPen: Array<[string, string]> = [
    ["Armor pen", "armorPenetrationPercent"],
    ["Bonus armor pen", "bonusArmorPenetrationPercent"],
    ["Magic pen", "magicPenetrationPercent"],
    ["Bonus magic pen", "bonusMagicPenetrationPercent"],
  ];
  for (const [label, icon] of percentPen) {
    const v = penFromMultiplier(n(stats, icon));
    if (Number.isFinite(v)) offense.push({ label, value: pct(v), icon });
  }
  const sustain: Array<[string, string]> = [
    ["Life steal", "lifeSteal"],
    ["Physical vamp", "physicalVamp"],
    ["Spell vamp", "spellVamp"],
    ["Omnivamp", "omnivamp"],
  ];
  for (const [label, icon] of sustain) {
    const v = ratioToPercent(n(stats, icon));
    if (Number.isFinite(v)) offense.push({ label, value: pct(v), accent: "text-lol-win", icon });
  }

  const defense: StatRow[] = [
    {
      label: "Max health",
      value: f0(hp),
      accent: "text-lol-win",
      icon: "maxHealth",
      peak: pk("maxHealth", f0),
    },
    {
      label: "Armor",
      value: f0(armor),
      accent: liveAccents.armor,
      icon: "armor",
      peak: pk("armor", f0),
    },
    {
      label: "Magic resist",
      value: f0(mr),
      accent: liveAccents.magicResist,
      icon: "magicResist",
      peak: pk("magicResist", f0),
    },
    {
      label: "Health regen / 5s",
      value: f1(n(stats, "healthRegenRate") * 5),
      icon: "healthRegenRate",
    },
    {
      label: "Effective HP (physical)",
      value: f0(ehpPhys),
      hint: "Max health against physical damage",
      icon: "effectiveHpPhysical",
    },
    {
      label: "Effective HP (magic)",
      value: f0(ehpMagic),
      hint: "Max health against magic damage",
      icon: "effectiveHpMagic",
    },
  ];
  const tenacity = n(stats, "tenacity");
  if (Number.isFinite(tenacity))
    defense.push({ label: "Tenacity", value: pct(tenacity), icon: "tenacity" });
  const hsp = ratioToPercent(n(stats, "healShieldPower"));
  if (Number.isFinite(hsp))
    defense.push({
      label: "Heal & shield power",
      value: pct(hsp),
      accent: "text-lol-win",
      icon: "healShieldPower",
    });

  const utility: StatRow[] = [
    {
      label: "Move speed",
      value: f0(n(stats, "moveSpeed")),
      accent: liveAccents.moveSpeed,
      icon: "moveSpeed",
      peak: pk("moveSpeed", f0),
    },
    { label: "Attack range", value: f0(n(stats, "attackRange")), icon: "attackRange" },
    {
      label: "Resource regen / 5s",
      value: f1(n(stats, "resourceRegenRate") * 5),
      icon: "resourceRegenRate",
    },
  ];
  // Whatever else the game reports for your champion, so nothing it sends is left out
  const other: StatRow[] = Object.entries(stats)
    .filter(([key, v]) => typeof v === "number" && !SHOWN_STATS.has(key))
    .map(([key, v]) => ({ label: prettyKey(key), value: f2(v as number), icon: key }));

  const derived: StatRow[] = [
    {
      label: "Damage taken for 100 HP lost (phys)",
      value: f0(100 * (1 + armor / 100)),
      hint: "How much raw damage it takes to lose 100 health",
    },
  ];

  return [
    { title: "Offense", rows: offense },
    { title: "Defense", rows: defense },
    { title: "Utility", rows: utility },
    { title: "Derived", rows: derived },
    ...(other.length ? [{ title: "Other", rows: other }] : []),
  ];
}

// ---- Teams and objectives -----------------------------------------------------------------------

export type TeamSummary = {
  team: string;
  players: LivePlayer[];
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  cs: number | null;
  wards: number | null;
  itemValue: number | null;
  avgLevel: number | null;
  alive: number | null;
  turrets: number;
  inhibitors: number;
  dragons: number;
  barons: number;
  heralds: number;
  grubs: number;
};

// "Turret_T1_..." and "Turret_TOrder_..." belong to ORDER, "_T2_" and "_TChaos_" to CHAOS
export const teamOfBuilding = (name: string | null): "ORDER" | "CHAOS" | null => {
  const m = name?.match(/_T(1|2|Order|Chaos)_/);
  return m ? (m[1] === "1" || m[1] === "Order" ? "ORDER" : "CHAOS") : null;
};

// Lane digit of the newer names
const LANE_BY_DIGIT = ["Bot", "Mid", "Top"];

export const sideName = (team: string): string =>
  team === "ORDER" ? "Blue side" : team === "CHAOS" ? "Red side" : team || "Unassigned players";

export function findPlayer(players: LivePlayer[], name: string | null): LivePlayer | undefined {
  if (!name) return undefined;
  const id = riotIdKey(name);
  if (id)
    return uniqueMatch(
      players,
      (p) => id === (riotIdKey(p.riotId) || riotIdKey(`${p.gameName}#${p.tagLine}`)),
    );
  const key = name.trim().toLowerCase();
  return uniqueMatch(
    players,
    (p) => p.summonerName.toLowerCase() === key || p.gameName.toLowerCase() === key,
  );
}

export function summarizeTeams(snap: LiveFull): TeamSummary[] {
  const make = (team: string): TeamSummary => {
    const players = snap.players.filter((p) => p.team === team);
    const levels = playerTotal(players, "level");
    return {
      team,
      players,
      kills: playerTotal(players, "kills"),
      deaths: playerTotal(players, "deaths"),
      assists: playerTotal(players, "assists"),
      cs: playerTotal(players, "creepScore"),
      wards: playerTotal(players, "wardScore"),
      itemValue: playerTotal(players, "itemValue"),
      avgLevel: levels === null ? null : levels / players.length,
      alive:
        players.length && players.every((p) => !p.missing?.includes("isDead"))
          ? players.filter((p) => !p.isDead).length
          : null,
      turrets: 0,
      inhibitors: 0,
      dragons: 0,
      barons: 0,
      heralds: 0,
      grubs: 0,
    };
  };
  const teams = [...new Set(snap.players.map((p) => p.team))].map(make);
  const byTeam = (t: string | null) => teams.find((x) => x.team === t);
  for (const e of snap.events) {
    // Buildings count for the team that destroyed them: the owner of the building lost it
    if (e.name === "TurretKilled") {
      const owner = teamOfBuilding(e.turret);
      const killerTeam = owner === "ORDER" ? "CHAOS" : owner === "CHAOS" ? "ORDER" : null;
      const t = byTeam(killerTeam);
      if (t) t.turrets++;
    } else if (e.name === "InhibKilled") {
      const owner = teamOfBuilding(e.inhib);
      const t = byTeam(owner === "ORDER" ? "CHAOS" : owner === "CHAOS" ? "ORDER" : null);
      if (t) t.inhibitors++;
    } else {
      const t = byTeam(findPlayer(snap.players, e.killer)?.team ?? null);
      if (!t) continue;
      if (e.name === "DragonKill") t.dragons++;
      else if (e.name === "BaronKill") t.barons++;
      else if (e.name === "HeraldKill") t.heralds++;
      else if (e.name === "HordeKill") t.grubs++;
    }
  }
  return teams;
}

// ---- Event feed ---------------------------------------------------------------------------------

export type EventCategory = "kills" | "objectives" | "structures" | "other";

export const EVENT_CATEGORY: Record<string, EventCategory> = {
  ChampionKill: "kills",
  FirstBlood: "kills",
  Multikill: "kills",
  Ace: "kills",
  DragonKill: "objectives",
  HeraldKill: "objectives",
  BaronKill: "objectives",
  HordeKill: "objectives",
  AtakhanKill: "objectives",
  TurretKilled: "structures",
  InhibKilled: "structures",
  InhibRespawningSoon: "structures",
  InhibRespawned: "structures",
  FirstBrick: "structures",
};

export const categoryOf = (e: LiveEvent): EventCategory => EVENT_CATEGORY[e.name] ?? "other";

const STREAK = ["", "", "Double Kill", "Triple Kill", "Quadra Kill", "Penta Kill"];
export const streakLabel = (k: number | null): string =>
  k ? (STREAK[k] ?? `${k}x Kill`) : "Multikill";

export function turretLabel(raw: string | null): string {
  if (!raw) return "Turret";
  const modern = raw.match(/_L([012])_P([1-5])(?:_|$)/);
  if (modern) {
    const tierName = ["Inhibitor", "Inner", "Outer"][Number(modern[2]) - 1];
    const laneName = LANE_BY_DIGIT[Number(modern[1])];
    return tierName ? `${laneName} ${tierName} Turret` : "Nexus Turret";
  }
  if (!/_T[12]_/.test(raw)) return "Turret";
  const lane = raw.match(/_([LCR])_/)?.[1];
  const digits = Number(raw.match(/_(\d{2})_/)?.[1]);
  // Mid has two nexus turrets in front of its numbering: 05 is outer there, 03 on the side lanes
  const tier = lane === "C" ? digits - 2 : digits;
  const laneName = lane === "L" ? "Top" : lane === "C" ? "Mid" : lane === "R" ? "Bot" : "";
  const tierName = ["Inhibitor", "Inner", "Outer"][tier - 1];
  if (!tierName) return "Nexus Turret";
  return [laneName, tierName, "Turret"].filter(Boolean).join(" ");
}

export function inhibLabel(raw: string | null): string {
  const digit = raw?.match(/_L([012])_P\d/)?.[1];
  if (digit) return `${LANE_BY_DIGIT[Number(digit)]} Inhibitor`;
  const lane = raw?.match(/_([LCR])\d?$/)?.[1] ?? raw?.match(/_(L|C|R)/)?.[1];
  const laneName = lane === "L" ? "Top" : lane === "C" ? "Mid" : lane === "R" ? "Bot" : "";
  return [laneName, "Inhibitor"].filter(Boolean).join(" ");
}

export const DRAGON_LABELS: Record<string, string> = {
  Fire: "Infernal Drake",
  Water: "Ocean Drake",
  Earth: "Mountain Drake",
  Air: "Cloud Drake",
  Hextech: "Hextech Drake",
  Chemtech: "Chemtech Drake",
  Elder: "Elder Dragon",
};

export function spellIdByName(spells: SummonerSpellData, name: string): number | null {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  for (const [id, spell] of Object.entries(spells)) {
    if (spell.name.toLowerCase() === key) return Number(id);
  }
  return null;
}

// Which basic ability was maxed first, from full level-up orders ("1,3,2,1,...", slot 1 = Q)
export function skillPriority(orders: Array<{ order: string; picks: number }>) {
  const byPriority = new Map<string, number>();
  for (const { order, picks } of orders) {
    const slots = order.split(",").map(Number);
    // An ultimate stops at 3 points; more in slot 4 means it is a basic ability (Udyr)
    const basics = slots.filter((s) => s === 4).length > 3 ? [1, 2, 3, 4] : [1, 2, 3];
    const rank = basics.map((slot) => {
      const at = slots.flatMap((s, i) => (s === slot ? [i] : []));
      return {
        key: "QWER"[slot - 1],
        maxed: at[4] ?? Number.MAX_SAFE_INTEGER,
        points: at.length,
        first: at[0] ?? 0,
      };
    });
    rank.sort((a, b) => a.maxed - b.maxed || b.points - a.points || a.first - b.first);
    const name = rank.map((r) => r.key).join(" > ");
    byPriority.set(name, (byPriority.get(name) ?? 0) + picks);
  }
  return [...byPriority]
    .map(([order, picks]) => ({ order, picks }))
    .sort((a, b) => b.picks - a.picks || a.order.localeCompare(b.order));
}
