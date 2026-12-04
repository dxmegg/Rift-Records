// The Database Manager's long operations as the window sees them. Type imports only, so a script
// can test this.
import type { LogLevel } from "./data-download";

export type JobState = "queued" | "running" | "paused" | "done" | "failed" | "cancelled";

export type JobPhase = { id: string; label: string };

export type JobCounter = { id: string; label: string; value: number };

export type JobSnapshot = {
  id: string;
  kind: string;
  title: string;
  state: JobState;
  phases: JobPhase[];
  phaseIndex: number;
  step: string;
  done: number;
  total: number | null;
  phaseDone: number;
  phaseTotal: number | null;
  counters: JobCounter[];
  startedAt: number;
  endedAt: number | null;
  // End of a pause after a 429
  waitUntil: number | null;
  // When the job expects to end, from what limits it; null estimates from the speed so far
  finishAt: number | null;
  error: string | null;
};

// seq numbers the lines of a session, so the window can tell them apart
export type JobLogEntry = { seq: number; jobId: string; at: number; level: LogLevel; text: string };

export type JobsState = { jobs: JobSnapshot[]; logs: JobLogEntry[] };

// The current snapshots, plus log lines that are new since the last update
export type JobsUpdate = JobsState;

export function isActive(job: JobSnapshot): boolean {
  return job.state === "queued" || job.state === "running" || job.state === "paused";
}

// Jobs that ended since the last look. Before the first look every ended job is old news.
export function newlyEnded(
  before: ReadonlyMap<string, JobState> | null,
  jobs: JobSnapshot[],
): JobSnapshot[] {
  if (!before) return [];
  return jobs.filter((job) => {
    const was = before.get(job.id);
    return !isActive(job) && (was === undefined || isActive({ ...job, state: was }));
  });
}

export function jobStats(job: JobSnapshot, now: number) {
  const elapsedMs = (job.endedAt ?? now) - job.startedAt;
  const minutes = elapsedMs / 60_000;
  const { done, total } = job;
  const going = job.state === "running" || job.state === "paused";
  const average =
    going && done > 0 && total !== null && total > done
      ? (elapsedMs / done) * (total - done)
      : null;
  return {
    elapsedMs,
    percent: total !== null && total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null,
    perMinute: minutes > 0 ? done / minutes : 0,
    etaMs: going && job.finishAt !== null ? Math.max(0, job.finishAt - now) : average,
  };
}

export function filterLogs(
  logs: readonly JobLogEntry[],
  filter: { level: LogLevel | "all"; text: string },
): JobLogEntry[] {
  const text = filter.text.trim().toLowerCase();
  return logs.filter(
    (line) =>
      (filter.level === "all" || line.level === filter.level) &&
      (text === "" || line.text.toLowerCase().includes(text)),
  );
}
