// Colours the game itself defines (see DESIGN.md "Game palettes"). Values are kept exactly as
// the game writes them, one section per feature. Tailwind classes are stored as full literals
// (full class names, not a prefix plus a hex) so the scanner sees them.
// scripts/check-colors.mjs guards that no other file adds a raw hex.

// A game colour used as text or a text-like mark: the light theme darkens it for contrast.
// Classes below spell the same mix out in full, for the Tailwind scanner.
export const onTheme = (color: string) =>
  `color-mix(in srgb, ${color} var(--theme-game-mix), black)`;

export const achievementTiers = {
  iron: "#8a807c",
  bronze: "#b07a4f",
  silver: "#a9bac6",
  gold: "#e0b65c",
  platinum: "#4fc3b8",
  emerald: "#38c172",
  diamond: "#6f8cff",
  master: "#b86bff",
  grandmaster: "#ef5262",
  challenger: "#f6d77a",
  // Emblem before the first tier is reached; not the same shade as slate
  none: "#3a4152",
} as const;
// The online ranking's rank ladder, the same colours as on its website
export const rankTiers = {
  scrap: "#8f7361",
  copper: "#f5822a",
  pewter: "#dfe5ec",
  brass: "#ffe03d",
  cobalt: "#3d74ff",
  jade: "#35d46a",
  obsidian: "#9d5cff",
  mythic: "#ff5cc8",
  sovereign: "#ff3d47",
  ascendant: "#3ff0f5",
} as const;
export const augmentRarities = {
  gold: "#E0B65C",
  prismatic: "#B07CFF",
} as const;
export const AUGMENT_RARITIES = [
  { key: "kSilver", label: "Silver", color: "var(--theme-rank-silver)" },
  { key: "kGold", label: "Gold", color: onTheme(augmentRarities.gold) },
  { key: "kPrismatic", label: "Prismatic", color: onTheme(augmentRarities.prismatic) },
] as const;

export function rarityOf(rarity: string | undefined) {
  return AUGMENT_RARITIES.find(
    (entry) => entry.key === rarity || entry.label.toLowerCase() === rarity?.toLowerCase(),
  );
}

export const runeTrees = {
  colors: {
    Precision: "#D6A84F",
    Domination: "#E04F5F",
    Sorcery: "#4AA3F5",
    Resolve: "#52A675",
    Inspiration: "#A783E8",
  },
  // Card accents; tint is a fixed rgba, not derived from color
  accents: [
    { color: "#E5483F", tint: "rgba(229,72,63,0.08)" },
    { color: "#C9A45C", tint: "rgba(201,164,92,0.08)" },
    { color: "#22C55E", tint: "rgba(34,197,94,0.08)" },
    { color: "#3B82F6", tint: "rgba(59,130,246,0.08)" },
  ],
  fallback: "#94A3B8",
} as const;
export const abilityText = {
  magicdamage: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#4ab3f5)]",
  magic: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#4ab3f5)]",
  scaleap: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#4ab3f5)]",
  magicpen: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#4ab3f5)]",
  physicaldamage:
    "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#ff8c66)]",
  physical: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#ff8c66)]",
  scalead: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#ff8c66)]",
  armorpen: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#ff8c66)]",
  scalelethality:
    "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#ff8c66)]",
  truedamage: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#f0e6d2)]",
  shield: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#a0c4e0)]",
  speed: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#78d6b0)]",
  ms: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#78d6b0)]",
  scalemana: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#5b8dd6)]",
  scalearmor: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#f5d76e)]",
  scalemr: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#b0a0f0)]",
  scaleabilityhaste:
    "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#7fd4c1)]",
  scalecrit: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#ff6b6b)]",
  scaleaf: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#4ab3f5)]",
  crit: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#ff6b6b)]",
  attackspeed: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#f5a623)]",
  onhit: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#f5a623)]",
  status: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#d4a0ff)]",
  keywordstealth:
    "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#b39ddb)]",
  stealth: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#b39ddb)]",
  prismatic: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#e879f9)]",
  raritylegendary:
    "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#ff9b52)]",
  raritymythic: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#ff6b9d)]",
} as const;
export const liveAccents = {
  attackDamage: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#ff8c66)]",
  abilityPower: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#4ab3f5)]",
  abilityHaste: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#7fd4c1)]",
  armor: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#f5d76e)]",
  magicResist: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#b0a0f0)]",
  moveSpeed: "text-[color:color-mix(in_srgb,black_calc(100%_-_var(--theme-game-mix)),#78d6b0)]",
} as const;
export const recordCategories = {
  combat: "#ff6b57",
  damage: "#b07cff",
  economy: "#e0b65c",
  objectives: "#4db8ff",
  time: "#3ddc97",
  raw: "#ff7ac3",
} as const;
