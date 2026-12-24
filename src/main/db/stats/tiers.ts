import { db } from "../../db";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
import type { ChampionMeta, ChampionMetaRow, TierListRow } from "../../../shared/api";
import { TIER_MIN_GAMES, tierPoints } from "../../../shared/tiers";
import {
  applyQueueFilter,
  EXCLUDED_ITEM_IDS,
  EXCLUDED_STATS_SQL,
  firstAugmentSlot,
} from "../filters";
import { TRINKET_ITEM_IDS } from "./items";

const SHOWN = 6;

// Every participant of every saved game of the mode, searched-player imports included.
// Deliberately not participantFilter, which keeps only the tracked accounts' own games.
function everyoneFilter(queue: number, patch?: string) {
  const where = ["mp.is_remake = 0", `mp.queue_id NOT IN (${EXCLUDED_STATS_SQL})`];
  const params: (string | number)[] = [];
  applyQueueFilter(where, params, queue, "mp");
  if (patch) {
    where.push("mp.game_version = ?");
    params.push(patch);
  }
  return { sql: where.join(" AND "), params };
}

export function getTierList(queue: number, patch?: string): TierListRow[] {
  return cachedQuery("getTierList", [queue, patch], DEFAULT_TTL_MS, () => {
    const { sql, params } = everyoneFilter(queue, patch);
    return db
      .prepare(
        `SELECT mp.champion_id AS championId, COUNT(*) AS games, SUM(mp.win) AS wins
         FROM match_participants mp
         WHERE ${sql} AND mp.champion_id > 0
         GROUP BY mp.champion_id
         LIMIT 2000`,
      )
      .all(...params) as TierListRow[];
  });
}

// Best win rate first, among rows with enough games to mean something
function bestByWinRate<T extends { games: number; wins: number }>(rows: T[]): T[] {
  return rows
    .filter((row) => row.games >= TIER_MIN_GAMES)
    .sort((a, b) => tierPoints(b.wins, b.games) - tierPoints(a.wins, a.games) || b.games - a.games)
    .slice(0, SHOWN);
}

// `completed` comes from the main thread (completedItemIds): item data is not available here
export function getChampionMeta(
  championId: number,
  queue: number,
  completed: Record<number, number>,
  patch?: string,
): ChampionMeta {
  return cachedQuery(
    "getChampionMeta",
    [championId, queue, patch, Object.keys(completed).length],
    DEFAULT_TTL_MS,
    () => {
      const { sql, params } = everyoneFilter(queue, patch);
      const rows = db
        .prepare(
          `SELECT mp.win, mp.item0, mp.item1, mp.item2, mp.item3, mp.item4, mp.item5, mp.item6
           FROM match_participants mp
           WHERE mp.champion_id = ? AND ${sql}
           LIMIT 100000`,
        )
        .raw()
        .all(championId, ...params) as (number | null)[][];

      const skipped = new Set<number>([...TRINKET_ITEM_IDS, ...EXCLUDED_ITEM_IDS]);
      const items = new Map<number, ChampionMetaRow>();
      const builds = new Map<string, ChampionMetaRow & { items: number[] }>();
      let wins = 0;
      for (const [win, ...slots] of rows) {
        const won = win ?? 0;
        wins += won;
        // A set: two copies of an item are one game with it
        const owned = [
          ...new Set(
            slots.flatMap((id) => (id && !skipped.has(id) && completed[id] ? [completed[id]] : [])),
          ),
        ].sort((a, b) => a - b);
        owned.forEach((a, i) => {
          const item = items.get(a) ?? { id: a, games: 0, wins: 0 };
          item.games++;
          item.wins += won;
          items.set(a, item);
          for (let j = i + 1; j < owned.length; j++) {
            for (let k = j + 1; k < owned.length; k++) {
              const trio = [a, owned[j], owned[k]];
              const key = trio.join();
              const build = builds.get(key) ?? { id: 0, items: trio, games: 0, wins: 0 };
              build.games++;
              build.wins += won;
              builds.set(key, build);
            }
          }
        });
      }

      const augments = db
        .prepare(
          `SELECT a.augment_id AS id, COUNT(*) AS games, SUM(mp.win) AS wins
           FROM match_participants mp
           JOIN match_participant_augments a
             ON a.game_id = mp.game_id AND a.participant_id = mp.participant_id
           WHERE mp.champion_id = ? AND ${sql}
             AND ${firstAugmentSlot("match_participant_augments", "a", ["game_id", "participant_id"])}
           GROUP BY a.augment_id
           LIMIT 2000`,
        )
        .all(championId, ...params) as ChampionMetaRow[];

      let top: (ChampionMetaRow & { items: number[] }) | null = null;
      for (const build of builds.values()) {
        if (!top || build.games > top.games || (build.games === top.games && build.wins > top.wins))
          top = build;
      }
      return {
        games: rows.length,
        wins,
        build: top && { items: top.items, games: top.games, wins: top.wins },
        items: bestByWinRate([...items.values()]),
        augments: bestByWinRate(augments),
      };
    },
  );
}
