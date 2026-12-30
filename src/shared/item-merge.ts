// One item has a separate id per game mode (3095 and 223095 are both Stormrazor)

type Counted = {
  item_id: number;
  picks: number;
  wins: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  avgBuyTimeMs?: number | null;
  timedPicks?: number;
};

// Keeps the most picked id of each name and adds the others to it.
// shortcut: a player holding two ids of one item counts twice; they come from different modes,
// count distinct players in the query if one mode ever gives both
export function mergeItemsByName<T extends Counted>(
  rows: T[],
  nameOf: (id: number) => string,
): T[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const name = nameOf(row.item_id);
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return [...groups.values()]
    .map((group) => {
      const timed = group.filter((r) => r.avgBuyTimeMs != null);
      const timedPicks = timed.reduce((n, r) => n + (r.timedPicks ?? r.picks), 0);
      const combat = group.every((r) => r.kills != null && r.deaths != null && r.assists != null)
        ? group.reduce(
            (s, r) => ({
              kills: s.kills + Number(r.kills),
              deaths: s.deaths + Number(r.deaths),
              assists: s.assists + Number(r.assists),
            }),
            { kills: 0, deaths: 0, assists: 0 },
          )
        : {};
      return {
        ...group.reduce((a, b) => (b.picks > a.picks ? b : a)),
        ...combat,
        picks: group.reduce((n, r) => n + r.picks, 0),
        wins: group.reduce((n, r) => n + r.wins, 0),
        timedPicks,
        avgBuyTimeMs: timedPicks
          ? timed.reduce((n, r) => n + (r.avgBuyTimeMs ?? 0) * (r.timedPicks ?? r.picks), 0) /
            timedPicks
          : null,
      };
    })
    .sort((a, b) => b.picks - a.picks);
}
