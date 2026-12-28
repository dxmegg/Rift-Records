import { db } from "../../db";
import type {
  AccountComparisonFilter,
  AccountComparisonResult,
  ComparisonMetrics,
  PatchComparisonFilter,
  PatchComparisonRow,
} from "../../../shared/api";
import { TRENDS_RANGE_DAYS } from "../../../shared/trendsRange";
import { isStoredPatch } from "../../../shared/version";
import { applyQueueFilter, EXCLUDED_STATS_SQL, statsSource } from "../filters";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";

const totals = `COUNT(*) AS games, SUM(win = 1) AS wins,
  COUNT(score) AS ratedGames, AVG(score) AS avgScore,
  MIN(game_creation) AS firstPlayed, MAX(game_creation) AS lastPlayed`;

const emptyMetrics: ComparisonMetrics = {
  games: 0,
  wins: 0,
  ratedGames: 0,
  avgScore: null,
  firstPlayed: null,
  lastPlayed: null,
};

export function comparisonScope(
  account: string,
  queue: number | undefined,
  source: ReturnType<typeof statsSource>,
  championId?: number,
) {
  const where = [
    "g.is_remake = 0",
    "g.source != 'search-import'",
    `g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`,
    source.accountFilter,
  ];
  const params: (number | string)[] = [];
  if (account !== "all") {
    params.push(account);
    where.push("ps.puuid IN (SELECT puuid FROM visible_summoner)");
  }
  if (championId != null) {
    where.push("ps.champion_id = ?");
    params.push(championId);
  }
  applyQueueFilter(where, params, queue);
  return {
    from: `FROM games g JOIN ${source.table} ps ON ps.game_id = g.game_id`,
    where: where.join(" AND "),
    params,
  };
}

export function getPatchComparisonPatches(account: string, queue?: number): string[] {
  if (
    typeof account !== "string" ||
    !account ||
    (queue !== undefined && !Number.isSafeInteger(queue))
  )
    throw new Error("Invalid patch comparison scope.");
  return cachedQuery("getPatchComparisonPatches", [account, queue], DEFAULT_TTL_MS, () => {
    const scope = comparisonScope(account, queue, statsSource(account, "account"));
    const rows = db
      .prepare(`
      SELECT DISTINCT g.game_version AS patch
      ${scope.from}
      WHERE g.game_version IS NOT NULL AND g.game_version != '' AND ${scope.where}
      ORDER BY CAST(g.game_version AS INTEGER) DESC,
               CAST(SUBSTR(g.game_version, INSTR(g.game_version, '.') + 1) AS INTEGER) DESC
      LIMIT 1000
    `)
      .all(...scope.params) as { patch: string }[];
    return rows.map(({ patch }) => patch).filter(isStoredPatch);
  });
}

export function getPatchComparison(
  filter: PatchComparisonFilter,
): [PatchComparisonRow, PatchComparisonRow] {
  const { patches, account, queue, championId } = filter ?? {};
  if (
    !Array.isArray(patches) ||
    patches.length !== 2 ||
    patches[0] === patches[1] ||
    !isStoredPatch(patches[0]) ||
    !isStoredPatch(patches[1]) ||
    typeof account !== "string" ||
    !account ||
    (queue !== undefined && !Number.isSafeInteger(queue)) ||
    (championId !== undefined && (!Number.isSafeInteger(championId) || championId <= 0))
  )
    throw new Error("Invalid patch comparison filters.");

  const [before, after] = patches;
  return cachedQuery(
    "getPatchComparison",
    [before, after, account, queue, championId],
    DEFAULT_TTL_MS,
    () => {
      const source = statsSource(account, championId == null ? "game" : "champion");
      const scope = comparisonScope(account, queue, source, championId);

      const rows = db
        .prepare(`
      SELECT g.game_version AS patch, ${totals}
      ${scope.from}
      WHERE g.game_version IN (?, ?) AND ${scope.where}
      GROUP BY g.game_version
      LIMIT 2
    `)
        .all(before, after, ...scope.params) as PatchComparisonRow[];
      const rowFor = (patch: string): PatchComparisonRow =>
        rows.find((row) => row.patch === patch) ?? { patch, ...emptyMetrics };
      return [rowFor(before), rowFor(after)];
    },
  );
}

export function getAccountComparison(filter: AccountComparisonFilter): AccountComparisonResult {
  const { accounts, queue, championId, range, patch } = filter ?? {};
  if (
    !Array.isArray(accounts) ||
    accounts.length !== 2 ||
    accounts[0] === accounts[1] ||
    !accounts.every((id) => typeof id === "string" && id.length > 0 && id !== "all") ||
    (queue !== undefined && !Number.isSafeInteger(queue)) ||
    (championId !== undefined && (!Number.isSafeInteger(championId) || championId <= 0)) ||
    typeof range !== "string" ||
    !Object.hasOwn(TRENDS_RANGE_DAYS, range) ||
    (patch !== undefined && !isStoredPatch(patch))
  ) {
    throw new Error("Invalid account comparison filters.");
  }
  const [a, b] = accounts;
  // Verify membership before using the cache, even when the scope returns no matches.
  const visible = db
    .prepare(`
    SELECT puuid FROM visible_summoner v
    WHERE v.puuid IN (?, ?) AND EXISTS (SELECT 1 FROM tracked_game_stats ps WHERE ps.puuid = v.puuid)
    LIMIT 2
  `)
    .all(a, b);
  if (visible.length !== 2) throw new Error("Choose two visible accounts with saved games.");

  return cachedQuery(
    "getAccountComparison",
    [a, b, queue, championId, range, patch],
    DEFAULT_TTL_MS,
    () => {
      const scope = comparisonScope("all", queue, statsSource("all", "account"), championId);
      const where = [scope.where, "ps.puuid IN (?, ?)"];
      const params = [...scope.params, a, b];
      if (patch !== undefined) {
        where.push("g.game_version = ?");
        params.push(patch);
      }
      const days = TRENDS_RANGE_DAYS[range];
      if (days !== null) {
        where.push("g.game_creation >= ?");
        params.push(Date.now() - days * 86_400_000);
      }
      const rows = db
        .prepare(`
      WITH sample AS MATERIALIZED (
        SELECT ps.puuid, ps.game_id, ps.win, ps.score, g.game_creation
        ${scope.from}
        WHERE ${where.join(" AND ")}
      )
      SELECT puuid, ${totals}, (
        SELECT COUNT(*) FROM (
          SELECT game_id FROM sample GROUP BY game_id HAVING COUNT(*) = 2
        ) LIMIT 1
      ) AS sharedGames
      FROM sample GROUP BY puuid LIMIT 2
    `)
        .all(...params) as (ComparisonMetrics & { puuid: string; sharedGames: number })[];
      const metricsFor = (id: string): ComparisonMetrics => {
        const match = rows.find((row) => row.puuid === id);
        if (!match) return { ...emptyMetrics };
        const { puuid: _puuid, sharedGames: _sharedGames, ...metrics } = match;
        return metrics;
      };
      return { rows: [metricsFor(a), metricsFor(b)], sharedGames: rows[0]?.sharedGames ?? 0 };
    },
  );
}
