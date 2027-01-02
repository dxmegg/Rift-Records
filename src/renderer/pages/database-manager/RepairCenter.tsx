import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { RepairRunResult } from "../../../shared/api";
import { isActive, type JobLogEntry, type JobSnapshot } from "../../../shared/jobs";
import { REPAIR_TOOLS, type RepairTool, type RepairToolId } from "../../../shared/repairs";
import { JobPanel } from "../../components/jobs/JobPanel";
import { Panel } from "../../components/Panel";
import { Button } from "../../components/settings/parts";
import { useJobs } from "../../hooks/useJobs";
import { formatTimeAgo } from "../../lib/format";
import { ManagerHeader } from "./Header";

// Database Manager: the repairs from Settings, each run as a job with its backup question.
// Fixing chosen games is the scanner's repair plan.

// The tool's last job of this session, matched by title, and the result line it logged
export function lastToolRun(
  tool: RepairTool,
  jobs: JobSnapshot[],
  logs: JobLogEntry[],
): { job: JobSnapshot; line: string | null } | null {
  const job = jobs.filter((j) => j.kind === "repair" && j.title === tool.title).at(-1);
  if (!job) return null;
  const prefix = `${tool.title}: `;
  const entry = logs.filter((log) => log.jobId === job.id && log.text.startsWith(prefix)).at(-1);
  return { job, line: entry ? entry.text.slice(prefix.length) : null };
}

function ToolCard({
  tool,
  busy,
  result,
  last,
  onRun,
}: {
  tool: RepairTool;
  busy: boolean;
  result: RepairRunResult | undefined;
  last: ReturnType<typeof lastToolRun>;
  onRun: () => void;
}) {
  return (
    <Panel variant="tile" className="flex h-full flex-col gap-2">
      <div className="font-display text-title font-bold text-lol-text-bright">{tool.title}</div>
      <p className="text-body text-lol-text">
        <span className="font-semibold text-lol-text-bright">What it does: </span>
        {tool.what}
      </p>
      <p className="text-body text-lol-text">
        <span className="font-semibold text-lol-text-bright">Risk: </span>
        {tool.risk}
      </p>
      <p className="text-body text-lol-text">
        <span className="font-semibold text-lol-text-bright">Backup first: </span>
        {tool.needsBackup ? "yes" : "no"}
      </p>
      <p className="text-body text-lol-text-bright">
        {last
          ? `Last run ${formatTimeAgo(last.job.endedAt ?? last.job.startedAt)}: ${
              last.job.state === "failed"
                ? `failed${last.job.error ? `, ${last.job.error}` : ""}`
                : isActive(last.job)
                  ? "running"
                  : (last.line ?? last.job.state)
            }`
          : "Not run since the app started."}
      </p>
      {result && !result.ok && result.reason !== "cancelled" && (
        <p className="text-body text-lol-loss-text">
          {result.reason === "busy" ? `Busy: ${result.message}` : result.message}
        </p>
      )}
      <div className="mt-auto pt-1">
        <Button disabled={busy} onClick={onRun}>
          Run
        </Button>
      </div>
    </Panel>
  );
}

export default function RepairCenter() {
  const { jobs, logs, now, error } = useJobs();
  const [running, setRunning] = useState<RepairToolId | null>(null);
  const [results, setResults] = useState<Partial<Record<RepairToolId, RepairRunResult>>>({});
  const repairJob = useMemo(
    () => jobs.filter((job) => job.kind === "repair").at(-1) ?? null,
    [jobs],
  );
  const busy = running !== null || (repairJob !== null && isActive(repairJob));

  const run = async (id: RepairToolId) => {
    setRunning(id);
    let result: RepairRunResult;
    try {
      result = await window.api.runRepairTool(id);
    } catch (err: unknown) {
      result = {
        ok: false,
        reason: "failed",
        message: err instanceof Error ? err.message : String(err),
      };
    }
    setResults((all) => ({ ...all, [id]: result }));
    setRunning(null);
  };

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <ManagerHeader title="Repair Center" />
      <p className="text-body text-lol-text">
        Each repair works on the whole database. To fix chosen games, plan a repair in the{" "}
        <Link to="/tools/scanner" className="text-lol-crimson-bright hover:underline">
          Scanner
        </Link>
        .
      </p>
      {error && <p className="text-body text-lol-loss-text">Could not load the jobs: {error}</p>}
      {repairJob && isActive(repairJob) && <JobPanel job={repairJob} now={now} />}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {REPAIR_TOOLS.map((tool) => (
          <ToolCard
            key={tool.id}
            tool={tool}
            busy={busy}
            result={results[tool.id]}
            last={lastToolRun(tool, jobs, logs)}
            onRun={() => void run(tool.id)}
          />
        ))}
      </div>
      <p className="text-body text-lol-text">
        Downloads (backfill, timelines) are in the{" "}
        <Link to="/tools/downloader" className="text-lol-crimson-bright hover:underline">
          Data Downloader →
        </Link>
      </p>
    </div>
  );
}
