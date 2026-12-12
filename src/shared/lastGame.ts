// The Last Game tab compares one game with the player's earlier ones

// Below this many earlier games on the champion, the whole mode is the baseline
export const MIN_CHAMPION_GAMES = 5;

// One game, or the average of several. null: not measured in any of them
export interface GameMetrics {
  score: number | null;
  damagePerMin: number | null;
  deathsPerMin: number | null;
  killShare: number | null;
  healPerMin: number | null;
  takenPerMin: number | null;
  damage: number | null;
}

export interface LastGame {
  gameId: number;
  // The account that played it
  puuid: string;
  championId: number;
  current: GameMetrics;
  baseline: (GameMetrics & { scope: "champion" | "mode"; games: number }) | null;
}

// Healing or damage taken under this a minute is too small for its percentage to mean anything
const MIN_PER_MIN = 500;
const STANDOUT = 1.2;

// The fifth header tile: healing or damage taken, whichever stands furthest above the player's
// average, if either does
export function standoutStat(
  current: GameMetrics,
  baseline: GameMetrics | null,
): "healPerMin" | "takenPerMin" | null {
  if (!baseline) return null;
  let best: "healPerMin" | "takenPerMin" | null = null;
  let bestRatio = STANDOUT;
  for (const key of ["healPerMin", "takenPerMin"] as const) {
    const value = current[key];
    const average = baseline[key];
    if (value === null || !average || value < MIN_PER_MIN) continue;
    if (value / average >= bestRatio) {
      best = key;
      bestRatio = value / average;
    }
  }
  return best;
}
