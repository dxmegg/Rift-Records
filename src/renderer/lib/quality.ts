// DESIGN.md quality ladder: a value + its stat + the game mode -> a step from poor to prestige.
// No imports, so the Node tests can load this file directly.

export type QualityTier = "poor" | "fair" | "good" | "great" | "elite" | "prestige";
export type QualityStat = "kda" | "dpm" | "score" | "winRate";
// Modes with their own thresholds; qualityMode() in shared/queues.ts maps a queue to one
export type QualityMode = "mayhem" | "aram" | "arena" | "sr";

const TIERS: QualityTier[] = ["poor", "fair", "good", "great", "elite", "prestige"];

// Lower bound of fair, good, great, elite and prestige. KDA and damage per minute: the owner's
// p20 / p50 / p75 / p90 / p97 per mode, measured 2026-12-05 without remakes.
const BY_MODE: Record<"kda" | "dpm", Record<QualityMode, number[]>> = {
  kda: {
    mayhem: [2.4, 3.3, 4.2, 5.6, 7.9],
    aram: [2.8, 4.0, 5.2, 8.3, 13.3],
    arena: [1.2, 2.4, 3.6, 5.3, 8.0],
    sr: [1.7, 2.9, 4.9, 8.5, 14.0],
  },
  dpm: {
    mayhem: [2070, 3040, 4040, 5270, 6520],
    aram: [2080, 2750, 3300, 3830, 4920],
    arena: [810, 1500, 2370, 3380, 4810],
    sr: [870, 1350, 1720, 2370, 2860],
  },
};

// Rift Rating is already 0–100 against the lobby: same steps in every mode
const FIXED_SCORE = [50, 70, 85, 95, 100];

// Win rate: Mayhem from the owner's champion win rates (10+ games) p20 / p50 / p75 / p90 / p97,
// measured 2026-12-05 (average 60 %); ARAM, Arena and SR had too few such champions and keep plain steps
const WIN_RATE: Partial<Record<QualityMode, number[]>> = { mayhem: [48, 60, 64, 69, 73] };
const PLAIN_WIN_RATE = [45, 50, 55, 60, 70];

// A win rate over fewer games says little
const MIN_WIN_RATE_GAMES = 10;
// Graded as if this many more games sat at the mode's middle step, so a short lucky run is not elite
const WIN_RATE_PRIOR_GAMES = 10;

// null = no colour: missing value, a mode without thresholds, or too few games
export function qualityTier(
  stat: QualityStat,
  value: number | null | undefined,
  mode: QualityMode | null,
  games = Infinity,
): QualityTier | null {
  if (value == null || !Number.isFinite(value)) return null;
  if (stat === "winRate") {
    // No mode = an average over several modes (the ALL view): no colour
    if (!mode || games < MIN_WIN_RATE_GAMES) return null;
    const bounds = WIN_RATE[mode] ?? PLAIN_WIN_RATE;
    const graded = Number.isFinite(games)
      ? (value * games + bounds[1] * WIN_RATE_PRIOR_GAMES) / (games + WIN_RATE_PRIOR_GAMES)
      : value;
    return stepOf(bounds, graded);
  }
  const bounds = stat === "score" ? FIXED_SCORE : mode && BY_MODE[stat][mode];
  return bounds ? stepOf(bounds, value) : null;
}

function stepOf(bounds: number[], value: number): QualityTier {
  return TIERS[bounds.filter((bound) => value >= bound).length];
}

// Text colour per step; fair stays plain ink, prestige is the animated gold in global.css
export const QUALITY_TEXT: Record<QualityTier, string> = {
  poor: "text-quality-poor",
  fair: "",
  good: "text-quality-good",
  great: "text-quality-great",
  elite: "text-quality-elite",
  prestige: "prestige-value",
};

export function qualityClass(tier: QualityTier | null): string {
  return tier ? QUALITY_TEXT[tier] : "";
}

// The same steps as a CSS colour, for bars, rings and chart points; fair and no step are plain ink
const QUALITY_COLOR: Record<QualityTier, string> = {
  poor: "var(--theme-quality-poor)",
  fair: "var(--theme-text)",
  good: "var(--theme-quality-good)",
  great: "var(--theme-quality-great)",
  elite: "var(--theme-quality-elite)",
  prestige: "var(--theme-gold)",
};

export function qualityColor(tier: QualityTier | null): string {
  return QUALITY_COLOR[tier ?? "fair"];
}

// KDA as the thresholds were measured: a deathless game counts as one death
export function kdaValue(kills: number, deaths: number, assists: number): number {
  return (kills + assists) / Math.max(deaths, 1);
}

// Rift Rating text: the fixed score steps, plain bright ink when fair
export function scoreClass(score: number): string {
  return qualityClass(qualityTier("score", score, null)) || "text-lol-text-bright";
}

// The Rift Rating pill in Match History and on the match page
export function scorePillClass(score: number): string {
  return `bg-white/[0.06] ${scoreClass(score)}`;
}
