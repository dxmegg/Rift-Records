export type Tier = "S" | "A" | "B" | "C" | "D";
export const TIERS: Tier[] = ["S", "A", "B", "C", "D"];
export const TIER_MIN_GAMES = 5;

// Win rate pulled toward 50% by 20 phantom games, as points above or below 50%.
// Multiplied before dividing so a value that lands on a threshold stays exact.
export function tierPoints(wins: number, games: number): number {
  return ((wins + 10) * 100) / (games + 20) - 50;
}

// null: not enough games
export function tierOf(wins: number, games: number): Tier | null {
  if (games < TIER_MIN_GAMES) return null;
  const points = tierPoints(wins, games);
  if (points >= 4) return "S";
  if (points >= 1.5) return "A";
  if (points >= -1.5) return "B";
  if (points >= -4) return "C";
  return "D";
}

// Finished items (no trinkets, consumables or components; boots count), each id mapped to the
// first id with the same name so mode copies of one item add up.
export function completedItemIds(
  items: Record<number, { name: string; categories?: string[]; from?: number[]; price?: number }>,
): Record<number, number> {
  const components = new Set(Object.values(items).flatMap((item) => item.from ?? []));
  const byName = new Map<string, number>();
  const completed: Record<number, number> = {};
  for (const [key, item] of Object.entries(items)) {
    const id = Number(key);
    if (item.categories?.some((c) => c === "Trinket" || c === "Consumable")) continue;
    // An upgraded boot or a finished item that an upgrade is built from is not a component:
    // only cheap items (and basic boots, which are built from nothing) are
    const finishedBoots = item.categories?.includes("Boots") && (item.from?.length ?? 0) > 0;
    if (components.has(id) && !finishedBoots && (item.price ?? 0) < 2000) continue;
    const first = byName.get(item.name) ?? id;
    byName.set(item.name, first);
    completed[id] = first;
  }
  return completed;
}

// What the item tier list ranks: finished items without starters, jungle pets, quest rewards
// and other items that are handed out or bought whole for little gold
export function tierItemIds(items: Parameters<typeof completedItemIds>[0]): Record<number, number> {
  return Object.fromEntries(
    Object.entries(completedItemIds(items)).filter(([id]) => {
      const { from, price = 0 } = items[Number(id)];
      return price >= (from?.length ? 900 : 2000);
    }),
  );
}

// Items that make a build order: the ranked ones without boots, which are bought at any point
export function coreItemIds(items: Parameters<typeof completedItemIds>[0]): Record<number, number> {
  return Object.fromEntries(
    Object.entries(tierItemIds(items)).filter(
      ([id]) => !items[Number(id)].categories?.includes("Boots"),
    ),
  );
}
