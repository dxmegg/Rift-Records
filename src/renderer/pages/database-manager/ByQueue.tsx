import { useEffect, useState } from "react";
import type { QueueCoverage } from "../../../shared/api";
import { COVERAGE_CHECKS, type CoverageCell, coverageRows } from "../../../shared/coverage";
import { EmptyState } from "../../components/EmptyState";
import { FilterChip } from "../../components/FilterChip";
import { Panel } from "../../components/Panel";
import { queueLabel } from "../../components/QueueSelect";
import { Button } from "../../components/settings/parts";
import { TransferProgress } from "../../components/TransferProgress";
import { formatNumber, formatTimeAgo } from "../../lib/format";

// The Scanner's "By queue" view: for every queue with stored games, how many of the games each
// check applies to have that data. Counted over every stored game as a scan job; the last count is
// saved with the scan report.

const LABELS: Record<(typeof COVERAGE_CHECKS)[number], string> = {
  timeline: "Timeline",
  teams: "Teams",
  bans: "Bans",
  challenges: "Challenges",
  pings: "Pings",
  augments: "Augments",
  raw: "Raw game",
};

const tone = (cell: NonNullable<CoverageCell>) =>
  cell.have === cell.of
    ? "text-lol-win"
    : cell.percent >= 50
      ? "text-warning"
      : "text-lol-loss-text";

export function ByQueue({
  busy,
  onOpen,
}: {
  busy: boolean;
  // A cell opens the usual list of that check, scanned for that queue over every stored game
  onOpen: (check: string, queueId: number) => void;
}) {
  const [coverage, setCoverage] = useState<QueueCoverage | null | undefined>(undefined);
  const [counting, setCounting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let mounted = true;
    window.api
      .getLastCoverage()
      .then((last) => mounted && setCoverage(last))
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      mounted = false;
    };
  }, [attempt]);

  const count = async () => {
    setCounting(true);
    setError(null);
    try {
      const result = await window.api.countCoverage();
      if (result.ok) setCoverage(result.coverage);
      else if (result.reason !== "stopped") setError(result.message);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCounting(false);
    }
  };

  const rows = coverage ? coverageRows(coverage.queues) : [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={busy || counting} onClick={() => void count()}>
          {counting ? "Counting…" : coverage ? "Count again" : "Count by queue"}
        </Button>
        {coverage && (
          <span className="text-caption text-lol-text">
            Counted {formatTimeAgo(coverage.at)} over every stored game
          </span>
        )}
        {error && <span className="text-caption text-lol-loss-text">{error}</span>}
      </div>
      {coverage === undefined ? (
        error ? (
          <FilterChip
            onClick={() => {
              setError(null);
              setAttempt((n) => n + 1);
            }}
          >
            Retry
          </FilterChip>
        ) : (
          <TransferProgress label="Loading" percent={null} />
        )
      ) : !coverage ? (
        <EmptyState
          variant="roomy"
          text="Not counted yet: Count by queue reads every stored game, nothing changes."
        />
      ) : rows.length === 0 ? (
        <EmptyState variant="roomy" text="No stored games." />
      ) : (
        <Panel className="overflow-x-auto p-0">
          <table className="w-full min-w-[900px] text-left text-body">
            <thead className="text-label uppercase tracking-wider text-lol-text">
              <tr>
                <th className="px-3 py-2 font-semibold">Queue</th>
                <th className="px-3 py-2 text-right font-semibold">Games</th>
                {COVERAGE_CHECKS.map((id) => (
                  <th key={id} className="whitespace-nowrap px-3 py-2 text-right font-semibold">
                    {LABELS[id]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {rows.map((row) => (
                <tr key={row.queueId} className="border-t border-line/40">
                  <td className="max-w-[220px] px-3 py-1.5 font-sans text-lol-text-bright">
                    <span className="line-clamp-2">{queueLabel(row.queueId)}</span>
                  </td>
                  <td className="px-3 py-1.5 text-right text-lol-text">
                    {formatNumber(row.games)}
                  </td>
                  {COVERAGE_CHECKS.map((id) => {
                    const cell = row.cells[id];
                    if (!cell) {
                      return (
                        <td
                          key={id}
                          className="px-3 py-1.5 text-right text-fg-subtle"
                          title={`${LABELS[id]}: not expected in this queue`}
                        >
                          n/a
                        </td>
                      );
                    }
                    return (
                      <td key={id} className="px-1 py-0.5 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          className={`w-full whitespace-nowrap rounded-tile px-2 py-1 text-right hover:bg-surface-hover ${tone(cell)}`}
                          title={`${LABELS[id]} · ${queueLabel(row.queueId)}: ${formatNumber(cell.have)} of ${formatNumber(cell.of)} games have it, ${formatNumber(cell.of - cell.have)} missing. Click to list them.`}
                          onClick={() => onOpen(id, row.queueId)}
                        >
                          {formatNumber(cell.have)} of {formatNumber(cell.of)} ({cell.percent}%)
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
