import { useState, type ReactNode } from "react";
import { isActive, jobStats, type JobSnapshot, type JobState } from "../../../shared/jobs";
import { EmptyState } from "../EmptyState";
import { Panel } from "../Panel";
import { TransferProgress } from "../TransferProgress";
import { Button, formatDuration } from "../settings/parts";

// The page that shows each kind of job; others are listed in Jobs & Logs
export const JOB_PAGES: Record<string, string> = {
  download: "/tools/downloader",
  scan: "/tools/scanner",
  repair: "/tools/repair",
  backup: "/tools/backups",
  accounts: "/tools/accounts",
  static: "/tools/static",
  maintenance: "/tools/maintenance",
  tables: "/tools/tables",
};

export const STATE_LABELS: Record<JobState, string> = {
  queued: "Queued",
  running: "Running",
  paused: "Paused",
  done: "Finished",
  failed: "Failed",
  cancelled: "Stopped",
};

export function Counter({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-w-0 rounded-tile border border-white/[0.06] bg-white/[0.02] px-3 py-2">
      <div className="truncate text-label uppercase tracking-wider text-lol-text" title={label}>
        {label}
      </div>
      <div
        className="truncate text-title font-bold font-mono tabular-nums text-lol-text-bright"
        title={String(value)}
      >
        {value}
      </div>
    </div>
  );
}

// One job: its bar, phase, counters and controls; `extra` holds what only that job has
export function JobPanel({
  job,
  now,
  extra,
}: {
  job: JobSnapshot;
  now: number;
  extra?: ReactNode;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const stats = jobStats(job, now);
  const active = isActive(job);
  const waitSeconds =
    job.waitUntil === null ? null : Math.max(0, Math.ceil((job.waitUntil - now) / 1000));
  const phase = job.phases[job.phaseIndex];
  // A finished bar never sweeps
  const percent = job.state === "done" ? 100 : active ? stats.percent : (stats.percent ?? 0);

  const act = (action: (id: string) => Promise<void>) => {
    setMessage(null);
    action(job.id).catch((err: unknown) => {
      setMessage(err instanceof Error ? err.message : String(err));
    });
  };

  return (
    <Panel className="space-y-4">
      <TransferProgress
        label={`${job.title} · ${STATE_LABELS[job.state]}`}
        percent={percent}
        still={!active || job.state === "paused"}
        detail={waitSeconds !== null ? `Waiting ${waitSeconds}s for the rate limit` : job.step}
        aside={
          phase &&
          (job.phases.length > 1
            ? `Phase ${job.phaseIndex + 1}/${job.phases.length}: ${phase.label}`
            : phase.label)
        }
      />
      {job.error && <EmptyState text={job.error} className="text-lol-loss-text" />}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-2">
        <Counter
          label="Done"
          value={job.total === null ? job.done : `${job.done} / ${job.total}`}
        />
        {job.counters.map((counter) => (
          <Counter key={counter.id} label={counter.label} value={counter.value} />
        ))}
        <Counter label="Per min" value={stats.perMinute.toFixed(1)} />
        <Counter label="Elapsed" value={formatDuration(stats.elapsedMs)} />
        <Counter label="Left" value={stats.etaMs === null ? "–" : formatDuration(stats.etaMs)} />
      </div>
      {active && (
        <div className="flex flex-wrap items-center gap-2">
          {job.state === "running" && (
            <Button variant="subtle" onClick={() => act(window.api.pauseJob)}>
              Pause
            </Button>
          )}
          {job.state === "paused" && (
            <Button variant="subtle" onClick={() => act(window.api.resumeJob)}>
              Resume
            </Button>
          )}
          <Button variant="destructive" onClick={() => act(window.api.stopJob)}>
            Stop
          </Button>
          {message && <span className="text-body text-lol-loss-text">{message}</span>}
        </div>
      )}
      {extra}
    </Panel>
  );
}
