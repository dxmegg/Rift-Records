// Colours the game itself defines (see DESIGN.md "Game palettes"). Values are kept exactly as
// the game writes them, one section per feature. Tailwind classes are stored as full literals
// (full class names, not a prefix plus a hex) so the scanner sees them. Sections are filled in step by step;
// scripts/check-colors.mjs guards that no other file adds a raw hex.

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
export const augmentRarities = {
  gold: "#E0B65C",
  prismatic: "#B07CFF",
} as const;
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
  magicdamage: "text-[#4ab3f5]",
  magic: "text-[#4ab3f5]",
  scaleap: "text-[#4ab3f5]",
  magicpen: "text-[#4ab3f5]",
  physicaldamage: "text-[#ff8c66]",
  physical: "text-[#ff8c66]",
  scalead: "text-[#ff8c66]",
  armorpen: "text-[#ff8c66]",
  scalelethality: "text-[#ff8c66]",
  truedamage: "text-[#f0e6d2]",
  shield: "text-[#a0c4e0]",
  speed: "text-[#78d6b0]",
  ms: "text-[#78d6b0]",
  scalemana: "text-[#5b8dd6]",
  scalearmor: "text-[#f5d76e]",
  scalemr: "text-[#b0a0f0]",
  scaleabilityhaste: "text-[#7fd4c1]",
  scalecrit: "text-[#ff6b6b]",
  scaleaf: "text-[#4ab3f5]",
  crit: "text-[#ff6b6b]",
  attackspeed: "text-[#f5a623]",
  onhit: "text-[#f5a623]",
  status: "text-[#d4a0ff]",
  keywordstealth: "text-[#b39ddb]",
  stealth: "text-[#b39ddb]",
  prismatic: "text-[#e879f9]",
  raritylegendary: "text-[#ff9b52]",
  raritymythic: "text-[#ff6b9d]",
} as const;
export const liveAccents = {
  attackDamage: "text-[#ff8c66]",
  abilityPower: "text-[#4ab3f5]",
  abilityHaste: "text-[#7fd4c1]",
  armor: "text-[#f5d76e]",
  magicResist: "text-[#b0a0f0]",
  moveSpeed: "text-[#78d6b0]",
} as const;
export const recordCategories = {
  combat: "#ff6b57",
  damage: "#b07cff",
  economy: "#e0b65c",
  objectives: "#4db8ff",
  time: "#3ddc97",
  raw: "#ff7ac3",
} as const;
