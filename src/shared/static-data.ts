// Ids the database uses that a static data set does not know: no name or icon in the views
export function unknownIds(used: number[], known: Record<number, unknown>): number[] {
  return [...new Set(used)].filter((id) => !(id in known)).sort((a, b) => a - b);
}

export const STATIC_SETS = ["champions", "items", "augments", "runes", "spells", "queues"] as const;
export type StaticSet = (typeof STATIC_SETS)[number];
