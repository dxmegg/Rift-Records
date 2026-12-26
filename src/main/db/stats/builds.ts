import { db } from "../../db";
import type { ChampionBuilds, EnemyTeamType } from "../../../shared/api";
import {
  buildOrder,
  itemsByEnemyType,
  teamTypes,
  type BuildEvent,
} from "../../../shared/build-order";
import { qualityMode } from "../../../shared/queues";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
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
