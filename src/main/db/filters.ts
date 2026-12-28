import { db } from "../db";
import { getSetting } from "./settings";
import {
  ARENA_QUEUE_IDS,
  MAYHEM_QUEUE_IDS,
  NO_CS_QUEUE_IDS,
  NO_STATS_QUEUE_IDS,
  QUEUE_GROUP_ARENA,
  QUEUE_SCOPE_IDS,
  QUEUE_SCOPE_REST,
} from "../../shared/queues";

// Poro-Snax (base and upgraded) is handed out for free, so it skews item stats
export const EXCLUDED_ITEM_IDS = [2052, 220013];

// Queues switched off on the Settings page, as stored in hidden_queues. An
// absent key means the setting was never written; an empty one means the user
// has everything switched on.
export function getHiddenQueues(): number[] {
  const raw = getSetting("hidden_queues");
  if (!raw) return [];
  return raw
    .split(",")
    .map(Number)
    .filter((id) => Number.isFinite(id));
}

// Appends queue conditions to a query's WHERE list. An explicit queue filter
// wins; otherwise the queues switched off in Settings are excluded everywhere.
export function applyQueueFilter(
  where: string[],
  params: any[],
  queue?: number | number[],
  alias = "g",
): void {
  if (Array.isArray(queue)) {
    if (queue.length === 0) return;
    if (queue.length === 1) {
      where.push(`${alias}.queue_id = ?`);
      params.push(queue[0]);
      return;
    }
    where.push(`${alias}.queue_id IN (${queue.map(() => "?").join(", ")})`);
    params.push(...queue);
    return;
  }
  if (queue == null) {
    const hidden = getHiddenQueues();
    if (hidden.length > 0) {
      where.push(`${alias}.queue_id NOT IN (${hidden.map(() => "?").join(", ")})`);
      params.push(...hidden);
    }
    return;
  }
  if (queue === QUEUE_GROUP_ARENA) {
    where.push(`${alias}.queue_id IN (${ARENA_QUEUE_IDS.map(() => "?").join(", ")})`);
    params.push(...ARENA_QUEUE_IDS);
    return;
  }
  if (queue === QUEUE_SCOPE_REST) {
    where.push(`${alias}.queue_id NOT IN (${MAYHEM_QUEUE_IDS.map(() => "?").join(", ")})`);
    params.push(...MAYHEM_QUEUE_IDS);
    return;
  }
  const scope = QUEUE_SCOPE_IDS[queue];
  if (scope) {
    where.push(`${alias}.queue_id IN (${scope.map(() => "?").join(", ")})`);
    params.push(...scope);
    return;
  }
  if (queue != null) {
    where.push(`${alias}.queue_id = ?`);
    params.push(queue);
    return;
  }
}

export function applyTimeFilter(timePeriod?: "24h" | "7d" | "30d" | "full"): {
  sql: string;
  params: unknown[];
} {
  if (timePeriod === "24h") {
    return {
      sql: "AND g.game_creation >= ?",
      params: [Date.now() - 24 * 60 * 60 * 1000],
    };
  }
  if (timePeriod === "7d") {
    return {
      sql: "AND g.game_creation >= ?",
      params: [Date.now() - 7 * 24 * 60 * 60 * 1000],
    };
  }
  if (timePeriod === "30d") {
    return {
      sql: "AND g.game_creation >= ?",
      params: [Date.now() - 30 * 24 * 60 * 60 * 1000],
    };
  }
  if (timePeriod === "full") return { sql: "", params: [] };
  return { sql: "", params: [] };
}

// A locally-owned game came from the client or a Riot sync and its owner puuid
// still has a summoner row. A deleted owner leaves an orphaned game that must
// not appear in any local view.
export function localGamesFilter(alias: string): string {
  return `${alias}.source != 'search-import' AND ${alias}.puuid IN (SELECT puuid FROM visible_summoner)`;
}

// For views that then pick a visible account's own row: a game recorded for a hidden account still
// counts for another one that played in it
export function sharedGamesFilter(alias: string): string {
  return `${alias}.source != 'search-import' AND (${alias}.puuid IN (SELECT puuid FROM visible_summoner)
    OR EXISTS (SELECT 1 FROM tracked_game_stats t
      WHERE t.game_id = ${alias}.game_id AND t.puuid IN (SELECT puuid FROM visible_summoner)))`;
}

// Remakes are already left out of every stat; this setting takes them out of
// the match list as well. An absent key means they stay visible.
export function hideRemakes(): boolean {
  return getSetting("hide_remakes") === "true";
}

// The one row of a game that stands for all visible accounts: the owner's, else the first visible one.
// `perChampion` keeps one such row for each champion, so views by champion lose nobody's pick.
export function oneRowPerGame(alias: string, perChampion = false): string {
  return `${alias}.puuid = (SELECT t.puuid FROM tracked_game_stats t
    WHERE t.game_id = ${alias}.game_id AND t.puuid IN (SELECT puuid FROM visible_summoner)
      ${perChampion ? `AND t.champion_id = ${alias}.champion_id` : ""}
    ORDER BY t.puuid IS NOT (SELECT puuid FROM games WHERE game_id = t.game_id), t.puuid
    LIMIT 1)`;
}

// The same choice among a game's participants
export function oneParticipantPerGame(
  alias: string,
  perChampion = false,
  samePosition = false,
): string {
  return `${alias}.participant_id = (SELECT m.participant_id FROM match_participants m
    WHERE m.game_id = ${alias}.game_id AND m.puuid IN (SELECT puuid FROM visible_summoner)
      ${perChampion ? `AND m.champion_id = ${alias}.champion_id` : ""}
      ${samePosition ? `AND m.team_position = ${alias}.team_position` : ""}
    ORDER BY m.puuid IS NOT (SELECT puuid FROM games WHERE game_id = m.game_id), m.puuid
    LIMIT 1)`;
}

// "all" counts a game once, though two saved accounts may have
// played it. "champion" counts it once for each champion, "account" keeps each account's row (streaks).
export function statsSource(
  account?: string,
  per: "game" | "champion" | "account" = "game",
): {
  table: "player_stats" | "tracked_game_stats";
  alias: "ps";
  accountFilter: string;
} {
  if (account === "all") {
    return {
      table: "tracked_game_stats",
      alias: "ps",
      accountFilter:
        per === "account"
          ? "ps.puuid IN (SELECT puuid FROM visible_summoner)"
          : oneRowPerGame("ps", per === "champion"),
    };
  }
  if (account) return { table: "tracked_game_stats", alias: "ps", accountFilter: "ps.puuid = ?" };
  return { table: "player_stats", alias: "ps", accountFilter: localGamesFilter("g") };
}

export const EXCLUDED_STATS_SQL = NO_STATS_QUEUE_IDS.join(", ");
export const EXCLUDED_CS_SQL = [...NO_CS_QUEUE_IDS, ...NO_STATS_QUEUE_IDS].join(", ");

// The per-game maxima the match list scales its stat bars against. Selected
// alongside the row rather than derived in JS: three correlated MAX()es over a
// page of 25 games cost a fraction of a millisecond, where the old version
// parsed 25 raw payloads to find them.
export const GAME_MAX_STATS_SQL = `
           MAX(IFNULL((SELECT MAX(mp.total_damage_dealt) FROM match_participants mp
                        WHERE mp.game_id = g.game_id), 0), 1) as game_max_dmg,
           MAX(IFNULL((SELECT MAX(mp.total_damage_taken) FROM match_participants mp
                        WHERE mp.game_id = g.game_id), 0), 1) as game_max_taken,
           MAX(IFNULL((SELECT MAX(mp.total_heal) FROM match_participants mp
                        WHERE mp.game_id = g.game_id), 0), 1) as game_max_heal`;

// Filters for a query over match_participants. is_remake, queue_id and
// game_version are carried on the participant rows themselves, so nothing here
// has to join back to games.
// Lower bound (epoch ms) of a time period, or null for "full"/unset
function periodStart(timePeriod?: "24h" | "7d" | "30d" | "full"): number | null {
  const days = timePeriod === "24h" ? 1 : timePeriod === "7d" ? 7 : timePeriod === "30d" ? 30 : 0;
  return days > 0 ? Date.now() - days * 24 * 60 * 60 * 1000 : null;
}

// Adds `<alias>.game_creation >= ?` for the period; the caller's alias must be the games table
export function pushTimeFilter(
  where: string[],
  params: unknown[],
  timePeriod?: "24h" | "7d" | "30d" | "full",
  alias = "g",
): void {
  const start = periodStart(timePeriod);
  if (start == null) return;
  where.push(`${alias}.game_creation >= ?`);
  params.push(start);
}

export function participantFilter(
  patch?: string,
  queue?: number,
  alias = "mp",
  timePeriod?: "24h" | "7d" | "30d" | "full",
  // A start in ms that replaces the period
  since?: number,
  // The query reads this account's rows ("all": the visible ones); without it, the game owner's
  account?: string,
) {
  const where = [`${alias}.is_remake = 0`];
  const params: any[] = [];
  if (patch) {
    where.push(`${alias}.game_version = ?`);
    params.push(patch);
  }
  applyQueueFilter(where, params, queue, alias);
  // game_creation lives on games, so the period goes inside the EXISTS; its ? follows the
  // patch and queue params because this clause is appended after them
  const start = since ?? periodStart(timePeriod);
  where.push(
    `EXISTS (SELECT 1 FROM games g WHERE g.game_id = ${alias}.game_id AND ${account ? sharedGamesFilter("g") : localGamesFilter("g")} AND g.queue_id NOT IN (${EXCLUDED_STATS_SQL})${start != null ? " AND g.game_creation >= ?" : ""})`,
  );
  if (start != null) params.push(start);
  return { where, params, sql: where.join(" AND ") };
}

// Every queue with games stored, ignoring which ones are hidden — the Settings
// page needs the full list to offer a hidden queue's switch back on.
export function getStoredQueues(): number[] {
  const rows = db
    .prepare(`
      SELECT DISTINCT g.queue_id
      FROM games g
      JOIN player_stats ps ON g.game_id = ps.game_id
      ORDER BY g.queue_id
    `)
    .all() as { queue_id: number }[];
  return rows.map((r) => r.queue_id);
}

// The condition that picks the tracked player's own row among a game's participants. A named account
// takes one parameter; no account means whoever the game was recorded for.
export function ownerFilter(
  alias: string,
  account: string | undefined,
  perChampion = false,
  samePosition = false,
): string {
  if (account === "all") return oneParticipantPerGame(alias, perChampion, samePosition);
  return account ? `${alias}.puuid = ?` : `${alias}.puuid = g.puuid`;
}

const POSITIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];

// Only games played in this position. `alias` holds participant rows, or games when `puuidSql`
// names whose position it is. Only Riot's own codes get into the SQL.
export function pushPositionFilter(
  where: string[],
  position: string | undefined,
  alias: string,
  puuidSql?: string,
): void {
  if (!position || !POSITIONS.includes(position)) return;
  where.push(
    puuidSql
      ? `EXISTS (SELECT 1 FROM match_participants r WHERE r.game_id = ${alias}.game_id
           AND r.puuid = ${puuidSql} AND r.team_position = '${position}')`
      : `${alias}.team_position = '${position}'`,
  );
}

// An augment taken in two slots is still one pick: keeps only its first slot. `keys` name whose it is.
export function firstAugmentSlot(table: string, alias: string, keys: readonly string[]): string {
  const same = keys.map((key) => `d.${key} = ${alias}.${key}`).join(" AND ");
  return `NOT EXISTS (SELECT 1 FROM ${table} d WHERE ${same}
    AND d.augment_id = ${alias}.augment_id AND d.slot < ${alias}.slot)`;
}
