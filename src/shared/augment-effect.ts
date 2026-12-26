type Line = { champion_id: number };

// Games with an augment on champions that were also played without it: only those can be compared
export function comparableGames<T extends Line>(withIt: T[], without: Line[]): T[] {
  const played = new Set(without.map((line) => line.champion_id));
  return withIt.filter((line) => played.has(line.champion_id));
}

// What the same champions usually reach without the augment: each champion's average without it,
// weighted by its games with it, so the choice of champion does not pass for the augment's effect
export function sameChampionAverage<T extends Line>(
  withIt: T[],
  without: T[],
  pick: (line: T) => number | null,
): number | null {
  const usual = new Map<number, { total: number; games: number }>();
  for (const line of without) {
    const value = pick(line);
    if (value == null) continue;
    const entry = usual.get(line.champion_id) ?? { total: 0, games: 0 };
    entry.total += value;
    entry.games++;
    usual.set(line.champion_id, entry);
  }
  let total = 0;
  let games = 0;
  for (const line of withIt) {
    const entry = usual.get(line.champion_id);
    // A game without the value is not in the other average either, so it must not add weight here
    if (!entry || pick(line) == null) continue;
    total += entry.total / entry.games;
    games++;
  }
  return games ? total / games : null;
}
