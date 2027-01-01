import type {
  GameInspection,
  MissingDataCheck,
  MissingDataScan,
  ScanGroup,
  ScanMode,
  ScanSeverity,
} from "../../shared/api";
import { DEEP_CHECKS, type DeepCheckId, type DeepFinding } from "../../shared/deep-scan";
import { COVERAGE_CHECKS, type QueueCounts } from "../../shared/coverage";
import type { ScanCounts } from "../../shared/scan";
import {
  ARENA_QUEUE_IDS,
  MAYHEM_QUEUE_IDS,
  NO_STATS_QUEUE_IDS,
  QUEUE_ID_MAYHEM_CUSTOM,
} from "../../shared/queues";
import { db } from "../db";
import { applyQueueFilter, localGamesFilter } from "./filters";
import { NO_CHALLENGES_QUEUE_IDS } from "./timeline";
import { UNRESOLVED_RIOT_GAME } from "./ownership";

// The Database Manager's scanner: which stored games lack data the app shows or hold data that
// disagrees with itself. Counts only, read-only, and never reads raw payloads, so a scan stays fast.

const SHOWN_GAMES = 100;

const list = (ids: readonly number[]) => ids.join(", ");
// Queues whose games come with picks and bans (draft and Arena); in the stored games every other
// queue has none
const BAN_QUEUE_IDS = [400, 420, 440, 1700, 1750];
const AUGMENT_QUEUE_IDS = [...MAYHEM_QUEUE_IDS, QUEUE_ID_MAYHEM_CUSTOM, ...ARENA_QUEUE_IDS];

type Check = {
  id: string;
  label: string;
  group: ScanGroup;
  severity: ScanSeverity;
  text: string;
  // What can bring it back, or null when nothing can
  fix: string | null;
  // Which games are expected to have it; the alias is g
  expected: string;
  missing: string;
};

const ownerStats = `SELECT 1 FROM tracked_game_stats t WHERE t.game_id = g.game_id AND t.puuid = g.puuid`;

// Expectations follow listGamesMissingFullData, so the scanner and the downloader agree on a gap
const CHECKS: Check[] = [
  {
    id: "riot-owner-review",
    label: "Riot match owner review",
    group: "accounts",
    severity: "medium",
    text: "The stored Riot account is not in this library. Review the listed games before assigning ownership.",
    fix: null,
    expected: "g.source = 'riot-sync'",
    missing: UNRESOLVED_RIOT_GAME,
  },
  {
    id: "participants",
    label: "Players",
    group: "completeness",
    severity: "high",
    text: "No players stored: the match page and every stat over all players is empty",
    fix: "Download again: SGP single, LCU game details or Match-V5",
    expected: "1",
    missing: "NOT EXISTS (SELECT 1 FROM match_participants p WHERE p.game_id = g.game_id)",
  },
  {
    id: "owner-stats",
    label: "Your stats",
    group: "completeness",
    severity: "high",
    text: "No stat line for the account that played: the game is missing from your stats",
    fix: "Tools › Repair Center › Repair, or download again",
    expected: "1",
    missing: `NOT EXISTS (${ownerStats})`,
  },
  {
    id: "timeline",
    label: "Timeline",
    group: "completeness",
    severity: "medium",
    text: "No timeline: no graphs, skill order or kill map. Custom Mayhem games have none to get",
    fix: "Downloader: Fill gaps with SGP bulk or LCU timeline",
    expected: `g.queue_id != ${QUEUE_ID_MAYHEM_CUSTOM}`,
    missing:
      "NOT EXISTS (SELECT 1 FROM match_timeline_status s WHERE s.game_id = g.game_id AND s.frame_count > 0)",
  },
  {
    id: "teams",
    label: "Teams",
    group: "completeness",
    severity: "medium",
    text: "No team rows: team kills, objectives and sides are missing",
    fix: "Tools › Repair Center › Teams and bans (from the stored game)",
    expected: "1",
    missing: "NOT EXISTS (SELECT 1 FROM match_teams t WHERE t.game_id = g.game_id)",
  },
  {
    id: "bans",
    label: "Bans",
    group: "completeness",
    severity: "low",
    text: "No bans, in queues that have a ban phase (draft and Arena)",
    fix: "Tools › Repair Center › Teams and bans (from the stored game)",
    expected: `g.queue_id IN (${list(BAN_QUEUE_IDS)})`,
    missing: "NOT EXISTS (SELECT 1 FROM match_bans b WHERE b.game_id = g.game_id)",
  },
  {
    id: "challenges",
    label: "Challenges",
    group: "completeness",
    severity: "medium",
    text: "No challenge counters (time dead, skillshots and the like), in queues that have them",
    fix: "Downloader: Fill gaps with SGP bulk or Match-V5",
    expected: `g.queue_id NOT IN (${list([...NO_CHALLENGES_QUEUE_IDS, QUEUE_ID_MAYHEM_CUSTOM])})`,
    missing:
      "NOT EXISTS (SELECT 1 FROM match_participant_challenges c WHERE c.game_id = g.game_id AND c.challenge_key = 'totalTimeSpentDead')",
  },
  {
    id: "pings",
    label: "Pings",
    group: "completeness",
    severity: "low",
    text: "No ping counts on your own row, in queues that have challenges",
    fix: "Downloader: Fill gaps with SGP bulk or Match-V5",
    expected: `g.queue_id NOT IN (${list([...NO_CHALLENGES_QUEUE_IDS, QUEUE_ID_MAYHEM_CUSTOM])})`,
    missing:
      "NOT EXISTS (SELECT 1 FROM match_participants p WHERE p.game_id = g.game_id AND p.puuid = g.puuid AND p.enemy_missing_pings IS NOT NULL)",
  },
  {
    id: "augments",
    label: "Augments",
    group: "completeness",
    severity: "high",
    text: "No augments of your own, in Mayhem and Arena",
    fix: "Download again: SGP single or LCU game details",
    expected: `g.queue_id IN (${list(AUGMENT_QUEUE_IDS)}) AND g.is_remake = 0`,
    missing: "NOT EXISTS (SELECT 1 FROM game_augments a WHERE a.game_id = g.game_id)",
  },
  {
    id: "raw",
    label: "Raw game",
    group: "completeness",
    severity: "medium",
    text: "The stored copy of the whole game is missing: nothing can be rebuilt locally",
    fix: "Download again from any source that still has the game",
    expected: "1",
    missing: "g.raw_gz IS NULL",
  },
  {
    id: "score",
    label: "Score",
    group: "views",
    severity: "low",
    text: "Your stat line has no score or badge, in queues that are scored",
    fix: "Tools › Repair Center › Recalculate scores",
    expected: `g.queue_id NOT IN (${list(NO_STATS_QUEUE_IDS)}) AND g.is_remake = 0 AND EXISTS (${ownerStats})`,
    missing: `NOT EXISTS (${ownerStats} AND t.score IS NOT NULL)`,
  },
  {
    id: "version",
    label: "Game version",
    group: "views",
    severity: "low",
    text: "No game version: the game is left out of every patch filter",
    fix: "Download again: the version comes with the game",
    expected: "1",
    missing: "(g.game_version IS NULL OR g.game_version = '')",
  },
  {
    id: "team-win",
    label: "Win and team",
    group: "consistency",
    severity: "medium",
    text: "A player's win differs from the team's: win rates and team views disagree",
    fix: "Download again, then rebuild teams and bans",
    expected:
      "EXISTS (SELECT 1 FROM match_teams t WHERE t.game_id = g.game_id AND t.win IS NOT NULL)",
    missing:
      "EXISTS (SELECT 1 FROM match_participants p JOIN match_teams t ON t.game_id = p.game_id AND t.team_id = p.team_id WHERE p.game_id = g.game_id AND t.win IS NOT NULL AND p.win != t.win)",
  },
  {
    id: "your-win",
    label: "Your win",
    group: "consistency",
    severity: "high",
    text: "Your stat line and your player row disagree on the result: your win rate is off",
    fix: "Tools › Repair Center › Repair",
    expected: `EXISTS (${ownerStats}) AND EXISTS (SELECT 1 FROM match_participants p WHERE p.game_id = g.game_id AND p.puuid = g.puuid)`,
    missing:
      "EXISTS (SELECT 1 FROM tracked_game_stats t JOIN match_participants p ON p.game_id = t.game_id AND p.puuid = t.puuid WHERE t.game_id = g.game_id AND t.puuid = g.puuid AND t.win != p.win)",
  },
  {
    id: "duration",
    label: "Game length",
    group: "consistency",
    severity: "medium",
    text: "No length, yet not marked as a remake: per-minute stats divide by zero",
    fix: "Download again",
    expected: "1",
    missing: "(g.game_duration <= 0 AND g.is_remake = 0)",
  },
];

// Champions the app has names and icons for; an empty list skips the check (no data yet)
function championCheck(known: readonly number[]): Check | null {
  if (known.length === 0) return null;
  return {
    id: "champions",
    label: "Champion names",
    group: "views",
    severity: "low",
    text: "A player's champion is unknown to the loaded champion data: no name or icon",
    fix: "Usually a new champion: it shows once Data Dragon has it. Otherwise download again",
    expected: "EXISTS (SELECT 1 FROM match_participants p WHERE p.game_id = g.game_id)",
    missing: `EXISTS (SELECT 1 FROM match_participants p WHERE p.game_id = g.game_id AND p.champion_id NOT IN (${list(known)}))`,
  };
}

export type ScanOptions = {
  mode?: ScanMode;
  // One account, or null for every saved account
  puuid: string | null;
  // These accounts instead (puuid is then null)
  puuids?: string[];
  // Every stored game but the looked-up ones: hidden queues and games of accounts no longer
  // shown too (orphans of a removed account), which the views leave out
  everything?: boolean;
  // A queue or queue scope as the views take it; absent leaves out the queues hidden in Settings,
  // except with everything
  queue?: number;
  // Only this check
  only?: string;
  knownChampions?: readonly number[];
  // Only these games (an empty list checks none); the accounts check is left out
  gameIds?: number[];
};

type Step = { id: string; label: string; run: () => MissingDataCheck };

// The scope's game count and one step per check, so a job can run them apart and keep the window
// responsive. Games looked up for other players never count.
function scopeWhere(options: ScanOptions): { scope: string; params: unknown[] } {
  const where = ["g.source != 'search-import'"];
  const params: unknown[] = [];
  if (options.everything) {
    // No account filter
  } else if (options.puuids) {
    where.push("g.puuid IN (SELECT value FROM json_each(?))");
    params.push(JSON.stringify(options.puuids));
  } else if (options.puuid) {
    where.push("g.puuid = ?");
    params.push(options.puuid);
  } else {
    where[0] = localGamesFilter("g");
  }
  // An empty list is no queue filter at all, so Everything keeps the hidden queues
  applyQueueFilter(where, params, options.queue ?? (options.everything ? [] : undefined));
  if (options.gameIds) {
    // One bound JSON list: thousands of ids stay out of the SQL text
    where.push("g.game_id IN (SELECT value FROM json_each(?))");
    params.push(JSON.stringify(options.gameIds));
  }
  return { scope: where.join(" AND "), params };
}

export function planScan(options: ScanOptions): { games: number; steps: Step[] } {
  const { scope, params } = scopeWhere(options);
  const games = (
    db.prepare(`SELECT COUNT(*) AS n FROM games g WHERE ${scope}`).get(...params) as { n: number }
  ).n;
  const champion = championCheck(options.knownChampions ?? []);
  const checks = [...CHECKS, ...(champion ? [champion] : [])].filter(
    (check) => !options.only || check.id === options.only,
  );
  const steps: Step[] = checks.map((check) => ({
    id: check.id,
    label: check.label,
    run: () => runCheck(check, scope, params),
  }));
  if (!options.gameIds && (!options.only || options.only === "accounts")) {
    steps.push({ id: "accounts", label: "Accounts", run: () => accountsCheck(options) });
  }
  return { games, steps };
}

// The Scanner's "By queue" view: each coverage check once over every stored game, grouped by
// queue, with the same expected and missing conditions as the scan
export function coverageSteps(): Array<{
  id: string;
  label: string;
  run: () => Array<{ queueId: number; games: number; expected: number; missing: number }>;
}> {
  const { scope, params } = scopeWhere({ puuid: null, everything: true });
  return CHECKS.filter((check) => (COVERAGE_CHECKS as readonly string[]).includes(check.id)).map(
    (check) => ({
      id: check.id,
      label: check.label,
      run: () =>
        db
          .prepare(
            `SELECT g.queue_id AS queueId, COUNT(*) AS games,
                    COALESCE(SUM(CASE WHEN ${check.expected} THEN 1 ELSE 0 END), 0) AS expected,
                    COALESCE(SUM(CASE WHEN (${check.expected}) AND (${check.missing}) THEN 1 ELSE 0 END), 0) AS missing
             FROM games g WHERE ${scope} GROUP BY g.queue_id`,
          )
          .all(...params) as Array<{
          queueId: number;
          games: number;
          expected: number;
          missing: number;
        }>,
    }),
  );
}

// The steps' rows as one entry per queue
export function coverageQueues(
  results: Array<{ id: string; rows: ReturnType<ReturnType<typeof coverageSteps>[number]["run"]> }>,
): QueueCounts[] {
  const byQueue = new Map<number, QueueCounts>();
  for (const { id, rows } of results) {
    for (const row of rows) {
      const queue = byQueue.get(row.queueId) ?? {
        queueId: row.queueId,
        games: row.games,
        checks: [],
      };
      queue.checks.push({ id, expected: row.expected, missing: row.missing });
      byQueue.set(row.queueId, queue);
    }
  }
  return [...byQueue.values()];
}

// The scope's games, for the deep scan's worker
export function scopeGameIds(options: ScanOptions): number[] {
  const { scope, params } = scopeWhere(options);
  return (
    db.prepare(`SELECT g.game_id AS id FROM games g WHERE ${scope}`).all(...params) as {
      id: number;
    }[]
  ).map((row) => row.id);
}

const GAME_LIST_COLUMNS = `g.game_id AS gameId, g.queue_id AS queueId, g.game_creation AS createdAt,
       t.champion_id AS championId, s.game_name || COALESCE('#' || s.tag_line, '') AS account
  FROM games g
  LEFT JOIN tracked_game_stats t ON t.game_id = g.game_id AND t.puuid = g.puuid
  LEFT JOIN summoner s ON s.puuid = g.puuid`;

// The deep scan's findings as checks the scanner page lists like the quick ones: the newest games
// with what was wrong in each
export function deepChecks(
  findings: readonly DeepFinding[],
  read: number,
  fixes: Record<DeepCheckId, string>,
): MissingDataCheck[] {
  return (Object.keys(DEEP_CHECKS) as DeepCheckId[]).map((id) => {
    const found = findings.filter((finding) => finding.check === id);
    const detail = new Map(found.map((finding) => [finding.gameId, finding.detail]));
    const shown =
      found.length === 0
        ? []
        : (
            db
              .prepare(
                `SELECT ${GAME_LIST_COLUMNS}
                 WHERE g.game_id IN (SELECT value FROM json_each(?))
                 ORDER BY g.game_creation DESC LIMIT ${SHOWN_GAMES}`,
              )
              .all(JSON.stringify([...detail.keys()])) as MissingDataCheck["games"]
          ).map((game) => ({ ...game, detail: detail.get(game.gameId) }));
    return {
      id,
      label: DEEP_CHECKS[id].label,
      group: "consistency" as const,
      severity: id === "deep-owner-win" ? ("high" as const) : ("medium" as const),
      text: DEEP_CHECKS[id].text,
      fix: fixes[id],
      unit: "games" as const,
      expected: read,
      missing: detail.size,
      games: shown,
    };
  });
}

function runCheck(check: Check, scope: string, params: unknown[]): MissingDataCheck {
  const where = `${scope} AND ${check.expected}`;
  const counts = db
    .prepare(
      `SELECT COUNT(*) AS expected, COALESCE(SUM(${check.missing}), 0) AS missing
       FROM games g WHERE ${where}`,
    )
    .get(...params) as { expected: number; missing: number };
  const shown =
    counts.missing === 0
      ? []
      : (db
          .prepare(
            `SELECT ${GAME_LIST_COLUMNS}
             WHERE ${where} AND ${check.missing}
             ORDER BY g.game_creation DESC LIMIT ${SHOWN_GAMES}`,
          )
          .all(...params) as MissingDataCheck["games"]);
  return {
    id: check.id,
    label: check.label,
    group: check.group,
    severity: check.severity,
    text: check.text,
    fix: check.fix,
    unit: "games",
    expected: counts.expected,
    missing: counts.missing,
    games: shown,
  };
}

// Saved accounts with no game of their own: often a duplicate left by a name change
function accountsCheck(options: ScanOptions): MissingDataCheck {
  const [table, scope, params] = options.everything
    ? ["summoner", "", []]
    : options.puuids
      ? [
          "visible_summoner",
          "WHERE s.puuid IN (SELECT value FROM json_each(?))",
          [JSON.stringify(options.puuids)],
        ]
      : options.puuid
        ? ["visible_summoner", "WHERE s.puuid = ?", [options.puuid]]
        : ["visible_summoner", "", []];
  const counts = db
    .prepare(
      `SELECT COUNT(*) AS expected,
              COALESCE(SUM(NOT EXISTS (SELECT 1 FROM games g WHERE g.puuid = s.puuid AND g.source != 'search-import')), 0) AS missing
       FROM ${table} s ${scope}`,
    )
    .get(...params) as { expected: number; missing: number };
  return {
    id: "accounts",
    label: "Accounts without games",
    group: "accounts",
    severity: "low",
    text: "A saved account has no game of its own: often a duplicate left by a name change",
    fix: "Tools › Repair Center › Repair merges duplicates",
    unit: "accounts",
    expected: counts.expected,
    missing: counts.missing,
    games: [],
  };
}

// Every check at once, for scripts and anything that needs no progress
export function scanMissingData(
  puuid: string | null,
  options: Omit<ScanOptions, "puuid"> = {},
): MissingDataScan {
  const startedAt = performance.now();
  const { games, steps } = planScan({ ...options, puuid });
  const checks = steps.map((step) => step.run());
  return { games, checks, tookMs: Math.round(performance.now() - startedAt), at: Date.now() };
}

export function checkLabel(id: string): string {
  return (
    CHECKS.find((check) => check.id === id)?.label ??
    (id in DEEP_CHECKS ? DEEP_CHECKS[id as DeepCheckId].label : id)
  );
}

// Every game of the scope that one quick check finds now, not only the newest shown: what the
// repair plan works from. An unknown check, or one about accounts, has no games.
export function missingGameIds(options: ScanOptions, checkId: string): number[] {
  const champion = championCheck(options.knownChampions ?? []);
  const check = [...CHECKS, ...(champion ? [champion] : [])].find((c) => c.id === checkId);
  if (!check) return [];
  const { scope, params } = scopeWhere(options);
  return (
    db
      .prepare(
        `SELECT g.game_id AS id FROM games g WHERE ${scope} AND ${check.expected} AND ${check.missing}`,
      )
      .all(...params) as { id: number }[]
  ).map((row) => row.id);
}

// Gaps per check at once, without a job: for a download's games (usually hundreds)
export function countMissing(options: ScanOptions): ScanCounts {
  return Object.fromEntries(
    planScan(options).steps.map((step) => {
      const check = step.run();
      return [check.id, check.missing];
    }),
  );
}

// Everything stored about one game, and how it fares in each check. Read-only.
export function inspectGame(
  gameId: number,
  knownChampions: readonly number[],
): GameInspection | null {
  const game = db
    .prepare(
      `SELECT g.game_id AS gameId, g.queue_id AS queueId, g.game_creation AS createdAt,
              g.game_duration AS durationSec, g.game_version AS version, g.source,
              g.is_remake AS remake, LENGTH(g.raw_gz) AS rawBytes,
              s.game_name || COALESCE('#' || s.tag_line, '') AS account
       FROM games g LEFT JOIN summoner s ON s.puuid = g.puuid WHERE g.game_id = ?`,
    )
    .get(gameId) as Omit<GameInspection, "tables" | "checks"> | undefined;
  if (!game) return null;
  const tables = (
    db
      .prepare(
        `SELECT m.name FROM sqlite_master m
         WHERE m.type = 'table' AND m.name != 'games'
           AND EXISTS (SELECT 1 FROM pragma_table_info(m.name) c WHERE c.name = 'game_id')
         ORDER BY m.name`,
      )
      .all() as { name: string }[]
  ).map(({ name }) => ({
    name,
    rows: (
      db.prepare(`SELECT COUNT(*) AS n FROM "${name}" WHERE game_id = ?`).get(gameId) as {
        n: number;
      }
    ).n,
  }));
  const champion = championCheck(knownChampions);
  const checks = [...CHECKS, ...(champion ? [champion] : [])].map((check) => {
    const row = db
      .prepare(
        `SELECT (${check.expected}) AS applies, (${check.missing}) AS missing FROM games g WHERE g.game_id = ?`,
      )
      .get(gameId) as { applies: number; missing: number };
    return {
      id: check.id,
      label: check.label,
      severity: check.severity,
      text: check.text,
      fix: check.fix,
      state: !row.applies ? ("n/a" as const) : row.missing ? ("missing" as const) : ("ok" as const),
    };
  });
  return { ...game, remake: Boolean(game.remake), tables, checks };
}
