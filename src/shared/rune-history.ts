import type { HomeTimePeriod } from "./api";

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

export const SHARD_SLOTS = ["Offense", "Flex", "Defense"] as const;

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

const RUNE_PERIOD_DAYS = { "24h": 1, "7d": 7, "30d": 30 } as const;

export function filterRuneHistoryPeriod(
  games: RuneHistoryGame[],
  period: HomeTimePeriod,
  now: number,
): RuneHistoryGame[] {
  if (period === "full") return games;
  const start = now - RUNE_PERIOD_DAYS[period] * 86_400_000;
  return games.filter((game) => game.playedAt !== null && game.playedAt >= start);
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

export function isCompleteRuneSetup(setup: RuneHistorySetup): boolean {
  const selection = storedRuneSelection(setup);
  return (
    selection.primaryTree !== undefined &&
    selection.secondaryTree !== undefined &&
    selection.keystone !== undefined &&
    selection.primaryPerks.length === 3 &&
    selection.secondaryPerks.length === 2 &&
    selection.statShardIds.length === SHARD_SLOTS.length
  );
}

export function runeSetupKey(setup: RuneHistorySetup): string {
  const [keystone, p1, p2, p3, s1, s2] = setup.runes;
  const secondary = s1 === null || (s2 !== null && s1 > s2) ? [s2, s1] : [s1, s2];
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
  const runes = new Map<
    number,
    { id: number; kind: RuneKind; games: RuneHistoryGame[]; slots: number }
  >();
  const recordedSlots = new Map<number, number>();
  const shardsBySlot = SHARD_SLOTS.map((slot, index) => ({
    slot,
    index,
    recorded: 0,
    picks: new Map<number, RuneHistoryGame[]>(),
  }));
  const setups = new Map<
    string,
    { key: string; setup: RuneHistorySetup; games: RuneHistoryGame[] }
  >();
  let recorded = 0;
  for (const game of games) {
    const picks = runePicks(game.setup);
    if (picks.size === 0) continue;
    recorded++;
    let slots = 0;
    const slotsByRune = new Map<number, number>();
    game.setup.runes.forEach((id, index) => {
      if (id === null || id === game.setup.primaryStyle || id === game.setup.secondaryStyle) return;
      // The secondary pair has no stable order in stored payloads.
      const slot = 1 << Math.min(index, 4);
      if (slotsByRune.has(id)) return;
      slots |= slot;
      slotsByRune.set(id, slot);
    });
    recordedSlots.set(slots, (recordedSlots.get(slots) ?? 0) + 1);
    for (const [id, kind] of picks) {
      if (kind === "Shard") continue;
      const rune = runes.get(id) ?? { id, kind, games: [], slots: 0 };
      rune.slots |= slotsByRune.get(id) ?? 0;
      rune.games.push(game);
      runes.set(id, rune);
    }
    for (const slot of shardsBySlot) {
      const id = game.setup.shards[slot.index];
      if (id == null) continue;
      slot.recorded++;
      const picked = slot.picks.get(id) ?? [];
      picked.push(game);
      slot.picks.set(id, picked);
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
    runes: [...runes.values()]
      .map(({ slots, ...rune }) => ({
        ...rune,
        eligibleGames: [...recordedSlots].reduce(
          (total, [recorded, count]) => total + ((recorded & slots) !== 0 ? count : 0),
          0,
        ),
      }))
      .sort((a, b) => b.games.length - a.games.length || a.id - b.id),
    shards: shardsBySlot.flatMap(({ slot, recorded, picks }) =>
      [...picks].map(([id, games]) => ({
        key: `${slot}:${id}`,
        kind: "Shard" as const,
        slot,
        id,
        games,
        eligibleGames: recorded,
      })),
    ),
    setups: [...setups.values()].sort((a, b) => b.games.length - a.games.length),
  };
}
