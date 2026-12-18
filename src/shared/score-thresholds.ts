// Per-champion score thresholds learned from stored games: the 95th percentile of what each
// champion reaches with each build subclass. Pure data and arithmetic; the games come from the
// caller (the release script today), so this file never touches the database.

export type ThresholdGroup = "aram" | "rift";

// One entry per (group, champion, build subclass); values follow THRESHOLD_FIELDS.
export const THRESHOLD_FIELDS = [
  "games",
  "dmg",
  "taken",
  "heal",
  "gold",
  "takedowns",
  "kp",
  "cc",
  // Healing at the 90th percentile, for the Healer row (the others use the 95th)
  "heal90",
] as const;

export type ThresholdField = (typeof THRESHOLD_FIELDS)[number];

export interface ThresholdTable {
  // Hash of the item and champion lists the build subclasses came from; a stale table is a bug
  lists: string;
  entries: Record<string, number[] | undefined>;
}

// One game of one player: team-average multiples (dmg, taken, heal, gold, takedowns), the share of
// team kills (kp) and crowd control seconds per minute (cc); null when the match lacks the data
export interface ThresholdSample {
  championId: number;
  group: ThresholdGroup;
  builds: readonly string[];
  values: readonly (number | null)[];
}

export const MIN_THRESHOLD_GAMES = 20;

export const thresholdKey = (group: ThresholdGroup, championId: number, build: string) =>
  `${group}|${championId}|${build}`;

const PERCENTILE = 0.95;

// Nearest rank on the sorted values
function percentile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
}

// Where each field after "games" reads its values in a sample, and at which percentile
const SOURCE: [number, number][] = [
  [0, PERCENTILE],
  [1, PERCENTILE],
  [2, PERCENTILE],
  [3, PERCENTILE],
  [4, PERCENTILE],
  [5, PERCENTILE],
  [6, PERCENTILE],
  [2, 0.9],
];

export function buildThresholds(samples: ThresholdSample[], lists: string): ThresholdTable {
  const groups = new Map<string, ThresholdSample[]>();
  for (const s of samples) {
    for (const build of s.builds) {
      const key = thresholdKey(s.group, s.championId, build);
      const list = groups.get(key);
      if (list) list.push(s);
      else groups.set(key, [s]);
    }
  }
  const entries: Record<string, number[]> = {};
  for (const [key, list] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (list.length < MIN_THRESHOLD_GAMES) continue;
    const row = [list.length];
    for (const [i, q] of SOURCE) {
      const values = list.flatMap((s) => (s.values[i] == null ? [] : [s.values[i] as number]));
      // A field most games lack stays at 0 and so reads as "usually nothing"
      values.sort((a, b) => a - b);
      row.push(
        values.length >= MIN_THRESHOLD_GAMES ? Math.round(percentile(values, q) * 1000) / 1000 : 0,
      );
    }
    entries[key] = row;
  }
  return { lists, entries };
}
