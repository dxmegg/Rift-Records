// The Last Game tab compares one game with other games on the same champion

// Below this many games in the game's own mode, the mode where the champion has most games is used
export const MIN_BASELINE_GAMES = 20;
// Whose games the comparison draws on: every player's in the database, or only this account's
export type Versus = "everyone" | "mine";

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
  baseline:
    | (GameMetrics & {
        versus: Versus;
        games: number;
        // The mode the games come from: a queue id, or QUEUE_SCOPE_MAYHEM for all Mayhem queues
        queue: number;
        // Of the games above with a score, how many scored under this game
        scores: number;
        scoresBelow: number;
      })
    | null;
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
