// Static profiles keep historical matches readable offline, including retired builds.
const subclasses = {
  Enchanter: [16, 37, 40, 43, 117, 147, 267, 350, 427, 902],
  Catcher: [25, 53, 143, 412, 432, 497, 555, 888],
  "Burst Mage": [1, 4, 7, 45, 61, 99, 103, 127, 134, 142, 518, 711, 893],
  "Artillery / Poke": [101, 115, 161, 800, 910],
  Battlemage: [8, 13, 30, 34, 50, 63, 68, 69, 90, 112, 136, 163, 876],
  "AP Assassin": [28, 38, 55, 60, 84, 105, 131, 245],
  "AD Assassin": [35, 91, 107, 121, 141, 238, 246, 950],
  Skirmisher: [11, 23, 24, 39, 92, 114, 157, 200, 234, 517, 777, 887, 895],
  Juggernaut: [2, 6, 36, 48, 75, 77, 82, 83, 86, 102, 106, 122, 266, 420, 875],
  Diver: [5, 19, 56, 58, 59, 62, 64, 80, 120, 164, 233, 240, 254, 421, 799, 904],
  "DPS Marksman": [
    15, 18, 22, 29, 51, 67, 96, 119, 145, 166, 203, 221, 222, 360, 429, 498, 523, 804,
  ],
  "Caster / Poke Marksman": [21, 42, 81, 110, 126, 202, 235, 236, 901],
  Vanguard: [12, 14, 20, 32, 33, 54, 57, 72, 79, 89, 111, 113, 154, 516, 526],
  Warden: [3, 44, 78, 98, 201, 223, 897],
} as const;

const specialists = {
  268: ["Azir", "DPS Marksman"],
  31: ["Cho'Gath", "Vanguard"],
  9: ["Fiddlesticks", "Battlemage"],
  41: ["Gangplank", "Caster / Poke Marksman"],
  150: ["Gnar", "Diver"],
  104: ["Graves", "Caster / Poke Marksman"],
  74: ["Heimerdinger", "Artillery / Poke"],
  10: ["Kayle", "DPS Marksman"],
  85: ["Kennen", "Burst Mage"],
  76: ["Nidalee", "AP Assassin"],
  133: ["Quinn", "DPS Marksman"],
  27: ["Singed", "Juggernaut"],
  17: ["Teemo", "Caster / Poke Marksman"],
  26: ["Zilean", "Enchanter"],
} as const;

type Subclass = keyof typeof subclasses;
const byId = new Map<number, Subclass>();
for (const name of Object.keys(subclasses) as Subclass[]) {
  for (const id of subclasses[name]) byId.set(id, name);
}
// Specialists keep their own emphasis when their effective subclass changes with a build.
const specialistFocus: Record<
  number,
  readonly ["combat" | "survival" | "support" | "objectives", number]
> = {
  268: ["combat", 1.25],
  31: ["survival", 1.35],
  9: ["support", 1.2],
  41: ["objectives", 1.2],
  150: ["survival", 1.15],
  104: ["combat", 1.15],
  74: ["objectives", 1.35],
  10: ["combat", 1.3],
  85: ["support", 1.25],
  76: ["combat", 1.1],
  133: ["objectives", 1.15],
  27: ["survival", 1.25],
  17: ["objectives", 1.25],
  26: ["support", 1.4],
};
const specialistById = new Map(
  Object.entries(specialists).map(([id, value]) => [Number(id), value]),
);
const fallback: Record<string, Subclass> = {
  Tank: "Vanguard",
  Fighter: "Diver",
  Support: "Enchanter",
  Mage: "Burst Mage",
  Assassin: "AD Assassin",
  Marksman: "DPS Marksman",
};
const sustainCombat = [11, 23, 24, 39, 55, 84, 104, 114, 157, 200, 234, 777, 887];
const innateSustain = [2, 8, 19, 31, 36, 48, 50, 75, 82, 106, 122, 266, 420];
const tankyCatchers = [53, 412, 497];
const lightControl = [16, 37, 350, 902];
const hybridDamage = [10, 42, 55, 76, 84, 96, 110, 145];
export const traitConfig = {
  subclasses,
  specialists,
  specialistFocus,
  fallback,
  sustainCombat,
  innateSustain,
  tankyCatchers,
  lightControl,
  hybridDamage,
};

export function championTraits(id: number, baseClass?: string) {
  const special = specialistById.get(id);
  const subclass = special?.[1] ?? byId.get(id) ?? fallback[baseClass ?? ""];
  return {
    subclass,
    focus: specialistFocus[id],
    specialist: special?.[0],
    selfSustain: innateSustain.includes(id),
    sustainCombat: sustainCombat.includes(id),
    hybridDamage: hybridDamage.includes(id),
    tankyCatcher: tankyCatchers.includes(id),
    lightControl: lightControl.includes(id),
  };
}
