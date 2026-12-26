import { db } from "../../db";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
import type { ChampionMeta, ChampionMetaRow } from "../../../shared/api";
import { QUEUE_ID_MAYHEM_CLASSIC } from "../../../shared/queues";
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
export function everyoneFilter(queue: number, patch?: string, alias = "mp") {
  const where = [`${alias}.is_remake = 0`, `${alias}.queue_id NOT IN (${EXCLUDED_STATS_SQL})`];
  const params: (string | number)[] = [];
  applyQueueFilter(where, params, queue, alias);
  if (patch) {
    where.push(`${alias}.game_version = ?`);
    params.push(patch);
  }
  return { sql: where.join(" AND "), params };
}

// Mayhem Classic has its own items and augments, so its games stay out of every tier list
export function getTierList(queue: number, patch?: string): ChampionMetaRow[] {
  return cachedQuery("getTierList", [queue, patch], DEFAULT_TTL_MS, () => {
    const { sql, params } = everyoneFilter(queue, patch);
    return db
      .prepare(
        `SELECT mp.champion_id AS id, COUNT(*) AS games, SUM(mp.win) AS wins
         FROM match_participants mp
         WHERE ${sql} AND mp.queue_id <> ${QUEUE_ID_MAYHEM_CLASSIC} AND mp.champion_id > 0
         GROUP BY mp.champion_id
         LIMIT 2000`,
      )
      .all(...params) as ChampionMetaRow[];
  });
}

export function getAugmentTierList(queue: number, patch?: string): ChampionMetaRow[] {
  return cachedQuery("getAugmentTierList", [queue, patch], DEFAULT_TTL_MS, () => {
    const { sql, params } = everyoneFilter(queue, patch, "a");
    return db
      .prepare(
        `SELECT a.augment_id AS id, COUNT(*) AS games, SUM(a.win) AS wins
         FROM match_participant_augments a
         WHERE ${sql} AND a.queue_id <> ${QUEUE_ID_MAYHEM_CLASSIC} AND a.augment_id > 0
           AND ${firstAugmentSlot("match_participant_augments", "a", ["game_id", "participant_id"])}
         GROUP BY a.augment_id
         LIMIT 2000`,
      )
      .all(...params) as ChampionMetaRow[];
  });
}

// Games and wins per id found in the given slot columns, over every participant of the mode
function countSlots(
  columns: string[],
  queue: number,
  patch: string | undefined,
  idOf: (slot: number) => number | undefined,
): ChampionMetaRow[] {
  const { sql, params } = everyoneFilter(queue, patch);
  // Read row by row and without a LIMIT: a cut-off would silently skew the win rates
  const rows = db
    .prepare(
      `SELECT mp.win, ${columns.map((column) => `mp.${column}`).join(", ")}
       FROM match_participants mp
       WHERE ${sql} AND mp.queue_id <> ${QUEUE_ID_MAYHEM_CLASSIC}`,
    )
    .raw()
    .iterate(...params) as IterableIterator<(number | null)[]>;
  const counted = new Map<number, ChampionMetaRow>();
  for (const [win, ...slots] of rows) {
    // A set: two copies of an item are one game with it
    for (const id of new Set(slots.map((slot) => (slot ? idOf(slot) : undefined)))) {
      if (!id) continue;
      const row = counted.get(id) ?? { id, games: 0, wins: 0 };
      row.games++;
      row.wins += win ?? 0;
      counted.set(id, row);
    }
  }
  return [...counted.values()];
}

// `ranked` comes from the main thread (tierItemIds), like `completed` below
export function getItemTierList(
  queue: number,
  ranked: Record<number, number>,
  patch?: string,
): ChampionMetaRow[] {
  return cachedQuery(
    "getItemTierList",
    [queue, patch, Object.keys(ranked).length],
    DEFAULT_TTL_MS,
    () =>
      countSlots(
        ["item0", "item1", "item2", "item3", "item4", "item5", "item6"],
        queue,
        patch,
        (id) => ranked[id],
      ),
  );
}

export function getRuneTierList(queue: number, patch?: string): ChampionMetaRow[] {
  return cachedQuery("getRuneTierList", [queue, patch], DEFAULT_TTL_MS, () =>
    countSlots(["rune0", "rune1", "rune2", "rune3", "rune4", "rune5"], queue, patch, (id) => id),
  );
}

// Best win rate first, among rows with enough games to mean something
function bestByWinRate<T extends { games: number; wins: number }>(rows: T[]): T[] {
  return rows
    .filter((row) => row.games >= TIER_MIN_GAMES)
    .sort((a, b) => tierPoints(b.wins, b.games) - tierPoints(a.wins, a.games) || b.games - a.games)
    .slice(0, SHOWN);
}

// The champion's per-minute numbers against every participant of the same games
function championProfile(
  championId: number,
  sql: string,
  params: (string | number)[],
): ChampionMeta["profile"] {
  const columns = {
    damage: "total_damage_dealt",
    taken: "total_damage_taken",
    healing: "total_heal",
    crowdControl: "time_cc_others",
    deaths: "deaths",
  };
  const sums = Object.entries(columns).map(
    ([key, column]) =>
      `SUM(CASE WHEN mp.champion_id = ? THEN mp.${column} END) AS ${key}, SUM(mp.${column}) AS ${key}All`,
  );
  const row = db
    .prepare(
      `SELECT ${sums.join(", ")},
              SUM(CASE WHEN mp.champion_id = ? THEN g.game_duration END) AS seconds,
              SUM(g.game_duration) AS secondsAll
       FROM match_participants mp
       JOIN games g ON g.game_id = mp.game_id
       WHERE ${sql}
       LIMIT 1`,
    )
    .get(...Array(sums.length + 1).fill(championId), ...params) as Record<string, number | null>;
  return Object.keys(columns).flatMap((key) => {
    const own = row[key];
    const all = row[`${key}All`];
    if (own == null || !all || !row.seconds || !row.secondsAll) return [];
    const ratio = own / row.seconds / (all / row.secondsAll);
    return [{ key: key as keyof typeof columns, percent: Math.round((ratio - 1) * 100) }];
  });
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
      const enemies = db
        .prepare(
          `SELECT enemy.champion_id AS id, COUNT(*) AS games, SUM(mp.win) AS wins
           FROM match_participants mp
           JOIN match_participants enemy
             ON enemy.game_id = mp.game_id AND enemy.team_id <> mp.team_id
           WHERE mp.champion_id = ? AND enemy.champion_id > 0 AND ${sql}
           GROUP BY enemy.champion_id
           LIMIT 2000`,
        )
        .all(championId, ...params) as ChampionMetaRow[];
      const allies = db
        .prepare(
          `SELECT ally.champion_id AS id, COUNT(*) AS games, SUM(mp.win) AS wins
           FROM match_participants mp
           JOIN match_participants ally
             ON ally.game_id = mp.game_id AND ally.team_id = mp.team_id
               AND ally.participant_id <> mp.participant_id
               -- Arena: only the partners of the same small team
               AND ally.player_subteam_id IS mp.player_subteam_id
           WHERE mp.champion_id = ? AND ally.champion_id > 0 AND ${sql}
           GROUP BY ally.champion_id
           LIMIT 2000`,
        )
        .all(championId, ...params) as ChampionMetaRow[];
      const enough = enemies.filter((row) => row.games >= TIER_MIN_GAMES);
      const points = (row: ChampionMetaRow) => tierPoints(row.wins, row.games);

      return {
        games: rows.length,
        wins,
        strongAgainst: bestByWinRate(enough.filter((row) => points(row) > 0)),
        weakAgainst: enough
          .filter((row) => points(row) < 0)
          .sort((a, b) => points(a) - points(b) || b.games - a.games)
          .slice(0, SHOWN),
        strongWith: bestByWinRate(allies.filter((row) => points(row) > 0)),
        profile: championProfile(championId, sql, params),
        build: top && { items: top.items, games: top.games, wins: top.wins },
        items: bestByWinRate([...items.values()]),
        // By games: Riot forbids showing win rates of augments
        augments: augments.sort((a, b) => b.games - a.games || a.id - b.id).slice(0, SHOWN),
      };
    },
  );
}
