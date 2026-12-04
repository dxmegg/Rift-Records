// The Scanner's "By queue" view: one row per queue, one cell per data check, from the Scanner's own
// counts (expected = games the check applies to, missing = those without the data)

export const COVERAGE_CHECKS = [
  "timeline",
  "teams",
  "bans",
  "challenges",
  "pings",
  "augments",
  "raw",
] as const;
export type CoverageCheck = (typeof COVERAGE_CHECKS)[number];

export type QueueCounts = {
  queueId: number;
  games: number;
  checks: Array<{ id: string; expected: number; missing: number }>;
};

// null: the check does not apply to this queue ("n/a"), never 0%
export type CoverageCell = { have: number; of: number; percent: number } | null;

export type CoverageRow = {
  queueId: number;
  games: number;
  cells: Record<CoverageCheck, CoverageCell>;
};

export function coverageRows(queues: QueueCounts[]): CoverageRow[] {
  return queues
    .filter((queue) => queue.games > 0)
    .sort((a, b) => b.games - a.games)
    .map((queue) => {
      const cells = {} as Record<CoverageCheck, CoverageCell>;
      for (const id of COVERAGE_CHECKS) {
        const check = queue.checks.find((c) => c.id === id);
        cells[id] =
          check && check.expected > 0
            ? {
                have: check.expected - check.missing,
                of: check.expected,
                percent:
                  Math.round(((check.expected - check.missing) / check.expected) * 1000) / 10,
              }
            : null;
      }
      return { queueId: queue.queueId, games: queue.games, cells };
    });
}
