import { db } from "../../db";
import type {
  ChampionBuilds,
  EnemyTeamType,
  OwnedBuildComparison,
  OwnedBuildComparisonFilter,
} from "../../../shared/api";
import {
  buildOrder,
  itemsByEnemyType,
  teamTypes,
  type BuildEvent,
} from "../../../shared/build-order";
import { qualityMode } from "../../../shared/queues";
import { isStoredPatch } from "../../../shared/version";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
import { EXCLUDED_ITEM_IDS, ownerFilter, participantFilter, pushPositionFilter } from "../filters";
import { everyoneFilter } from "./tiers";

const teamKey = (gameId: number, teamId: number) => `${gameId}:${teamId}`;

function orderOf(
  championId: number,
  queue: number,
  finished: Record<number, number>,
  patch?: string,
): ChampionBuilds["order"] {
  const { sql, params } = everyoneFilter(queue, patch);
  const rows = db
    .prepare(
      // CROSS JOIN: the champion's games first, then each game's events through the primary key
      `SELECT e.game_id, mp.win, e.event_type, e.timestamp_ms, e.participant_id, e.item_id,
              e.skill_slot, e.level_up_type
       FROM match_participants mp
       CROSS JOIN match_timeline_events e
         ON e.game_id = mp.game_id AND e.participant_id = mp.participant_id
       WHERE mp.champion_id = ? AND ${sql}
         AND e.event_type IN ('ITEM_PURCHASED', 'ITEM_SOLD', 'ITEM_UNDO', 'SKILL_LEVEL_UP')
       ORDER BY e.game_id, e.participant_id, e.event_index
       LIMIT 2000000`,
    )
    .iterate(championId, ...params) as IterableIterator<
    BuildEvent & { game_id: number; win: number; participant_id: number }
  >;
  const picks: Parameters<typeof buildOrder>[0] = [];
  let last = "";
  for (const row of rows) {
    const key = `${row.game_id}:${row.participant_id}`;
    if (key !== last) picks.push({ win: row.win, participantId: row.participant_id, events: [] });
    last = key;
    picks[picks.length - 1].events.push(row);
  }
  return buildOrder(picks, finished);
}

// The kinds every team of the mode falls under, keyed by game and team
function allTeamTypes(queue: number, patch?: string): Map<string, EnemyTeamType[]> {
  return cachedQuery("teamTypes", [queue, patch], DEFAULT_TTL_MS, () => {
    const { sql, params } = everyoneFilter(queue, patch);
    const dealt =
      "SUM(mp.physical_damage_dealt + mp.magic_damage_dealt + mp.true_damage_dealt) * 1.0";
    const teams = db
      .prepare(
        `SELECT mp.game_id || ':' || mp.team_id AS key,
                SUM(mp.total_damage_taken + mp.damage_self_mitigated) * 1.0
                  / MAX(SUM(mp.deaths), 1) AS tanky,
                SUM(mp.magic_damage_dealt) / NULLIF(${dealt}, 0) AS magic,
                SUM(mp.physical_damage_dealt) / NULLIF(${dealt}, 0) AS physical,
                SUM(mp.total_heal) * 1.0 / NULLIF(MAX(g.game_duration), 0) AS healing,
                SUM(mp.time_cc_others) * 1.0 / NULLIF(MAX(g.game_duration), 0) AS crowdControl
         FROM match_participants mp
         JOIN games g ON g.game_id = mp.game_id
         WHERE ${sql}
         GROUP BY mp.game_id, mp.team_id
         LIMIT 500000`,
      )
      .all(...params) as (Record<EnemyTeamType, number | null> & { key: string })[];
    return teamTypes(teams);
  });
}

function againstTypes(
  championId: number,
  queue: number,
  completed: Record<number, number>,
  patch?: string,
): ChampionBuilds["enemyTypes"] {
  // Arena has many small teams, not one enemy team
  if (qualityMode(queue) === "arena") return [];
  const types = allTeamTypes(queue, patch);
  const { sql, params } = everyoneFilter(queue, patch);
  const rows = db
    .prepare(
      `SELECT mp.game_id, mp.team_id, mp.item0, mp.item1, mp.item2, mp.item3, mp.item4, mp.item5,
              mp.item6
       FROM match_participants mp
       WHERE mp.champion_id = ? AND ${sql}
       LIMIT 100000`,
    )
    .raw()
    .all(championId, ...params) as (number | null)[][];
  return itemsByEnemyType(
    rows.map(([gameId, teamId, ...slots]) => ({
      types: types.get(teamKey(gameId ?? 0, teamId === 100 ? 200 : 100)) ?? [],
      items: [...new Set(slots.flatMap((id) => (id && completed[id] ? [completed[id]] : [])))],
    })),
  );
}

// `completed` and `core` come from the main thread, as in getChampionMeta
export function getChampionBuilds(
  championId: number,
  queue: number,
  completed: Record<number, number>,
  core: Record<number, number>,
  patch?: string,
): ChampionBuilds {
  return cachedQuery(
    "getChampionBuilds",
    [championId, queue, patch, Object.keys(completed).length],
    DEFAULT_TTL_MS,
    () => ({
      order: orderOf(championId, queue, core, patch),
      enemyTypes: againstTypes(championId, queue, completed, patch),
    }),
  );
}

export function getOwnedBuildComparison(
  filter: OwnedBuildComparisonFilter,
  catalog: Record<number, { name: string; completedId?: number }>,
): OwnedBuildComparison {
  const { championId, patch, queue, account, timePeriod, role, cores } = filter ?? {};
  if (
    !Number.isSafeInteger(championId) ||
    championId <= 0 ||
    !isStoredPatch(patch) ||
    !Number.isSafeInteger(queue) ||
    typeof account !== "string" ||
    !account ||
    (timePeriod !== undefined && !["24h", "7d", "30d", "full"].includes(timePeriod)) ||
    (role !== undefined && !["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"].includes(role))
  ) {
    throw new Error("Invalid build comparison scope.");
  }
  if (
    cores !== undefined &&
    (!Array.isArray(cores) ||
      cores.length !== 2 ||
      cores.some(
        (core) =>
          !Array.isArray(core) ||
          core.length !== 2 ||
          core[0] === core[1] ||
          core.some((id) => !Number.isSafeInteger(id) || catalog[id]?.completedId !== id),
      ) ||
      cores[0].every((id) => cores[1].includes(id)))
  ) {
    throw new Error("Choose two different build cores.");
  }

  const rows = cachedQuery(
    "ownedBuildInventories",
    [championId, patch, queue, account, timePeriod, role],
    DEFAULT_TTL_MS,
    () => {
      const { where, params } = participantFilter(
        patch,
        queue,
        "mp",
        timePeriod,
        undefined,
        account,
      );
      where.push("mp.champion_id = ?", "mp.puuid IN (SELECT puuid FROM visible_summoner)");
      params.push(championId);
      where.push(ownerFilter("mp", account, true, role !== undefined));
      if (account !== "all") params.push(account);
      pushPositionFilter(where, role, "mp");
      const inventories = db
        .prepare(`
          SELECT mp.win, mp.item0, mp.item1, mp.item2, mp.item3, mp.item4, mp.item5
          FROM match_participants mp
          WHERE ${where.join(" AND ")}
          LIMIT 100001
        `)
        .raw()
        .all(...params) as [number, ...(number | null)[]][];
      // shortcut: the per-champion patch read is bounded, use SQL aggregation if it reaches this cap.
      if (inventories.length > 100000) throw new Error("Build comparison sample is too large.");
      return inventories;
    },
  );
  const itemIds = new Set<number>();
  const groups = {
    onlyA: { games: 0, wins: 0 },
    onlyB: { games: 0, wins: 0 },
    both: { games: 0, wins: 0 },
  };
  let eligibleGames = 0;
  for (const [win, ...slots] of rows) {
    // Zero is a saved empty slot. Null and unknown item IDs cannot establish a full inventory.
    const equipment = slots.filter(
      (id) => id !== 0 && (id === null || !EXCLUDED_ITEM_IDS.includes(id)),
    );
    if (!equipment.length || equipment.some((id) => id === null || !catalog[id])) continue;
    eligibleGames++;
    const finished = new Set(
      equipment.flatMap((id) => {
        const completedId = id ? catalog[id]?.completedId : undefined;
        return completedId === undefined ? [] : [completedId];
      }),
    );
    for (const id of finished) itemIds.add(id);
    if (!cores) continue;
    const a = cores[0].every((id) => finished.has(id));
    const b = cores[1].every((id) => finished.has(id));
    if (!a && !b) continue;
    const group = a && b ? groups.both : a ? groups.onlyA : groups.onlyB;
    group.games++;
    if (win === 1) group.wins++;
  }
  return {
    items: [...itemIds]
      .map((id) => ({ id, name: catalog[id].name }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id),
    eligibleGames,
    scopedGames: rows.length,
    groups,
  };
}
