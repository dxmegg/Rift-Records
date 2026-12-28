export type RuneSlots = [
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
];

export interface RuneHistorySetup {
  primaryStyle: number | null;
  secondaryStyle: number | null;
  runes: RuneSlots;
  shards: [number | null, number | null, number | null];
}

export interface RuneHistoryGame {
  gameId: number;
  playedAt: number | null;
  queue: number;
  patch: string | null;
  account: string;
  championId: number | null;
  win: boolean | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  setup: RuneHistorySetup;
}

export interface RuneSelection {
  primaryTree?: number;
  secondaryTree?: number;
  keystone?: number;
  primaryPerks: number[];
  secondaryPerks: number[];
}

export function selectRuneSlots(
  slots: readonly (number | null)[],
  primaryStyle?: number | null,
  secondaryStyle?: number | null,
): RuneSelection {
  const primaryTree = primaryStyle ?? undefined;
  const secondaryTree = secondaryStyle ?? undefined;
  const keystone = slots[0] ?? null;
  const isPerk = (id: number | null): id is number =>
    id !== null && id !== primaryTree && id !== secondaryTree;
  return {
    primaryTree,
    secondaryTree,
    keystone: isPerk(keystone) ? keystone : undefined,
    primaryPerks: slots.slice(1, 4).filter(isPerk),
    secondaryPerks: slots.slice(4, 6).filter(isPerk),
  };
}

export function storedRuneSelection(setup: RuneHistorySetup) {
  const selection = selectRuneSlots(setup.runes, setup.primaryStyle, setup.secondaryStyle);
  const seen = new Set([selection.keystone]);
  const unique = (ids: number[]) =>
    ids.filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  return {
    ...selection,
    primaryPerks: unique(selection.primaryPerks),
    secondaryPerks: unique(selection.secondaryPerks),
    statShardIds: setup.shards.filter((id) => id !== null),
  };
}

type RuneKind = "Keystone" | "Perk" | "Shard";

export function percent(numerator: number, denominator: number): number | null {
  return denominator ? (numerator / denominator) * 100 : null;
}

export function runePicks(setup: RuneHistorySetup): Map<number, RuneKind> {
  const { keystone, primaryPerks, secondaryPerks, statShardIds } = storedRuneSelection(setup);
  const picks = new Map<number, RuneKind>();
  if (keystone !== undefined) picks.set(keystone, "Keystone");
  for (const id of [...primaryPerks, ...secondaryPerks]) {
    if (!picks.has(id)) picks.set(id, "Perk");
  }
  for (const id of statShardIds) {
    if (!picks.has(id)) picks.set(id, "Shard");
  }
  return picks;
}

export function runeSetupKey(setup: RuneHistorySetup): string {
  const [keystone, p1, p2, p3, s1, s2] = setup.runes;
  const secondary = s1 !== null && s2 !== null && s1 > s2 ? [s2, s1] : [s1, s2];
  return [
    setup.primaryStyle,
    setup.secondaryStyle,
    keystone,
    p1,
    p2,
    p3,
    ...secondary,
    ...setup.shards,
  ].join(",");
}

export function runePerformance(games: RuneHistoryGame[]) {
  let wins = 0;
  let results = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let kdaGames = 0;
  for (const game of games) {
    if (game.win !== null) {
      results++;
      if (game.win) wins++;
    }
    if (game.kills !== null && game.deaths !== null && game.assists !== null) {
      kdaGames++;
      kills += game.kills;
      deaths += game.deaths;
      assists += game.assists;
    }
  }
  return {
    games: games.length,
    wins,
    results,
    winRate: percent(wins, results),
    kdaGames,
    kda: kdaGames === 0 ? null : deaths === 0 ? "Perfect" : (kills + assists) / deaths,
  };
}

export function analyzeRuneHistory(games: RuneHistoryGame[]) {
  const runes = new Map<number, { id: number; kind: RuneKind; games: RuneHistoryGame[] }>();
  const setups = new Map<
    string,
    { key: string; setup: RuneHistorySetup; games: RuneHistoryGame[] }
  >();
  let recorded = 0;
  for (const game of games) {
    const picks = runePicks(game.setup);
    if (picks.size === 0) continue;
    recorded++;
    for (const [id, kind] of picks) {
      const rune = runes.get(id) ?? { id, kind, games: [] };
      rune.games.push(game);
      runes.set(id, rune);
    }
    const key = runeSetupKey(game.setup);
    const setup = setups.get(key) ?? { key, setup: game.setup, games: [] };
    setup.games.push(game);
    setups.set(key, setup);
  }
  return {
    recorded,
    coverage: percent(recorded, games.length),
    baseline: runePerformance(games),
    runes: [...runes.values()].sort((a, b) => b.games.length - a.games.length || a.id - b.id),
    setups: [...setups.values()].sort((a, b) => b.games.length - a.games.length),
  };
}
