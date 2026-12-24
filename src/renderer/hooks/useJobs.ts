import { useEffect, useState } from "react";
import { MAX_LOGS, pushCapped } from "../../shared/data-download";
import { isActive, type JobsState, type JobsUpdate } from "../../shared/jobs";

// The Database Manager's jobs and their log, kept current; `now` ticks while one is going
export function useJobs() {
  const [state, setState] = useState<JobsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let mounted = true;
    // Updates carry only the new log lines, so they are buffered until the full state is in
    let pending: JobsUpdate[] = [];
    let loaded = false;
    const off = window.api.onJobsUpdate((update) => {
      if (!mounted) return;
      if (!loaded) {
        pending.push(update);
        return;
      }
      setState((current) => {
        if (!current) return current;
        // The same list, so the log is not drawn again for progress alone
        if (update.logs.length === 0) return { jobs: update.jobs, logs: current.logs };
        const logs = [...current.logs];
        pushCapped(logs, update.logs, MAX_LOGS);
        return { jobs: update.jobs, logs };
      });
    });
    window.api
      .getJobsState()
      .then((full) => {
        if (!mounted) return;
        loaded = true;
        // Updates sent before the full state are already part of it, apart from the snapshots
        const last = pending.at(-1);
        pending = [];
        setState(last ? { ...full, jobs: last.jobs } : full);
      })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      mounted = false;
      off();
    };
  }, []);

  const going = state?.jobs.some(isActive) ?? false;
  useEffect(() => {
    if (!going) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [going]);

  return {
    jobs: state?.jobs ?? [],
    logs: state?.logs ?? [],
    ready: state !== null,
    error,
    now,
  };
}
