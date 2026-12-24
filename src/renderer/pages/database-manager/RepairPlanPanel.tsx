import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { RepairRunResult } from "../../../shared/api";
import { isActive } from "../../../shared/jobs";
import { type RepairAction, RUNS_LOCALLY } from "../../../shared/repair-plan";
import { EmptyState } from "../../components/EmptyState";
import { JobPanel } from "../../components/jobs/JobPanel";
import { Panel } from "../../components/Panel";
import { ReadError } from "../../components/ReadError";
import { Button } from "../../components/settings/parts";
import { useJobs } from "../../hooks/useJobs";
import { DOWNLOADER_PATH, downloaderLink } from "../../lib/downloaderLink";
import { formatNumber } from "../../lib/format";
import { VerifyPanel } from "./DownloadVerify";

// The repair plan for the findings picked in the scanner, worked out in the main process from the
// last scan. Repair runs the local actions; a download is only opened in the downloader.

const games = (count: number) => `${formatNumber(count)} ${count === 1 ? "game" : "games"}`;

function outline(plan: RepairAction[]): string {
  const parts = plan
    .filter((action) => RUNS_LOCALLY.has(action.id))
    .map((action) =>
      action.id === "rebuild-local"
        ? `rebuilds ${games(action.games.length)} from their stored data and rescores them`
        : action.id === "recalculate-scores"
          ? `rescores ${games(action.games.length)}`
          : action.id === "repair-owners"
            ? "works out again who played each game and rebuilds your stats (whole database)"
            : "merges saved accounts that share a Riot ID",
    );
  const download = plan.find((action) => action.id === "download");
  const head = parts.length > 0 ? `Repair ${parts.join(", ")}` : "Nothing here runs locally";
  return download
    ? `${head}; ${games(download.games.length)} ${download.games.length === 1 ? "needs" : "need"} a download, which you start in the downloader.`
    : `${head}.`;
}

export function RepairPlanPanel({ checks, onClose }: { checks: string[]; onClose: () => void }) {
  const navigate = useNavigate();
  const { jobs, now } = useJobs();
  const [plan, setPlan] = useState<RepairAction[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RepairRunResult | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const repairJob = useMemo(
    () => jobs.filter((job) => job.kind === "repair").at(-1) ?? null,
    [jobs],
  );
  const key = checks.join(",");
  // Bumped after a repair, so the plan shows what is left
  const [reload, setReload] = useState(0);

  useEffect(() => setResult(null), [key]);
  useEffect(() => {
    let cancelled = false;
    setPlan(null);
    setError(null);
    window.api
      .repairPlan(checks)
      .then((answer) => {
        if (cancelled) return;
        if (answer.ok) setPlan(answer.plan);
        else setError(answer.message);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the ids, not the array, name the plan
  }, [key, reload]);

  const canRepair = plan?.some((action) => RUNS_LOCALLY.has(action.id)) ?? false;
  const repair = async () => {
    setRunning(true);
    setResult(null);
    try {
      const answer = await window.api.runRepair(checks);
      setResult(answer);
      if (answer.ok) setReload((n) => n + 1);
    } catch (err: unknown) {
      setResult({
        ok: false,
        reason: "failed",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setRunning(false);
    }
  };
  const copySkipped = async (ids: number[]) => {
    try {
      await window.api.copyText(ids.join("\n"));
      setCopied("Copied.");
    } catch (err: unknown) {
      setCopied(`Could not copy: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <Panel className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-title font-bold text-lol-text-bright">Repair plan</h3>
        <Button variant="subtle" disabled={running} onClick={onClose}>
          Close
        </Button>
      </div>
      {error ? (
        <ReadError
          text={`Could not plan the repair: ${error}`}
          onRetry={() => setReload((n) => n + 1)}
        />
      ) : !plan ? (
        <EmptyState text="Loading the plan…" />
      ) : plan.length === 0 ? (
        <EmptyState text="Nothing to repair for the chosen findings." />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-body">
              <thead className="text-label uppercase tracking-wider text-lol-text">
                <tr>
                  <th className="px-2 py-1.5 font-semibold">Action</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Games</th>
                  <th className="px-2 py-1.5 font-semibold">Source</th>
                  <th className="px-2 py-1.5 font-semibold">Backup</th>
                  <th className="px-2 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {plan.map((action) => (
                  <tr key={action.id} className="border-t border-white/[0.05] align-top">
                    <td className="px-2 py-2">
                      <div className="font-semibold text-lol-text-bright">{action.label}</div>
                      {action.note && (
                        <div className="text-caption text-lol-text">{action.note}</div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-mono tabular-nums text-lol-text-bright">
                      {action.games.length > 0 ? formatNumber(action.games.length) : "–"}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-lol-text">{action.source}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-lol-text">
                      {action.needsBackup ? "yes" : "no"}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right">
                      {action.id === "download" && (
                        <Button
                          variant="subtle"
                          title="Opens the downloader with these games (SGP single, refresh); you start it there"
                          onClick={() =>
                            void navigate(
                              DOWNLOADER_PATH,
                              downloaderLink(action.games, "the repair plan"),
                            )
                          }
                        >
                          Open in downloader
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-caption text-lol-text">{outline(plan)}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={!canRepair || running}
              title={
                canRepair
                  ? "Asks about a backup first, then runs the local actions"
                  : "Nothing in this plan runs locally"
              }
              onClick={() => void repair()}
            >
              {running ? "Repairing…" : "Repair"}
            </Button>
            {result && !result.ok && result.reason !== "cancelled" && (
              <span className="text-caption text-lol-loss-text">
                {result.reason === "stopped" ? "Stopped: " : "Failed: "}
                {result.message}
              </span>
            )}
            {result?.ok && <span className="text-caption text-lol-text">{result.summary}</span>}
          </div>
        </>
      )}
      {repairJob && isActive(repairJob) && <JobPanel job={repairJob} now={now} />}
      {result?.ok && result.skipped.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-caption text-lol-text">
          <span>
            {games(result.skipped.length)} skipped: {result.skipped[0].reason}
          </span>
          <Button
            variant="subtle"
            onClick={() => void copySkipped(result.skipped.map((skip) => skip.gameId))}
          >
            Copy IDs
          </Button>
          {copied && <span>{copied}</span>}
        </div>
      )}
      {result?.ok && result.verify && <VerifyPanel verify={result.verify} />}
    </Panel>
  );
}
