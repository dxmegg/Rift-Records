// Ids the database uses that a static data set does not know: no name or icon in the views
export function unknownIds(used: number[], known: Record<number, unknown>): number[] {
  return [...new Set(used)].filter((id) => !(id in known)).sort((a, b) => a - b);
}

// Special modes (Jade, queue 4310) give each champion the id 60000 + its own id; CommunityDragon
// lists those under the champion's name. Data Dragon has only the own ids.
export const MODE_CHAMPION_OFFSET = 60_000;

// The champion data with each champion also under its mode id, sharing name, key and class
export function withModeChampions<T>(champions: Record<number, T>): Record<number, T> {
  const all: Record<number, T> = { ...champions };
  for (const [id, champion] of Object.entries(champions)) {
    if (Number(id) < MODE_CHAMPION_OFFSET) all[MODE_CHAMPION_OFFSET + Number(id)] = champion;
  }
  return all;
}

export const STATIC_SETS = ["champions", "items", "augments", "runes", "spells", "queues"] as const;
export type StaticSet = (typeof STATIC_SETS)[number];
