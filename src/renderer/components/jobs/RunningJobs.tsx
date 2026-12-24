import { LoaderCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { isActive, jobStats } from "../../../shared/jobs";
import { useJobs } from "../../hooks/useJobs";
import { JOB_PAGES, STATE_LABELS } from "./JobPanel";

// Top bar: the job that is going, so it is seen from every page
export function RunningJobs() {
  const { jobs, now } = useJobs();
  const running = jobs.filter(isActive);
  const job = running[0];
  if (!job) return null;
  const { percent } = jobStats(job, now);
  const label = `${job.title} · ${STATE_LABELS[job.state]}${running.length > 1 ? ` · ${running.length - 1} more` : ""}`;
  return (
    <Link
      to={running.length > 1 ? "/tools/jobs" : (JOB_PAGES[job.kind] ?? "/tools/jobs")}
      title={label}
      aria-label={label}
      className="titlebar-no-drag flex h-[33px] items-center gap-1.5 rounded-item border border-lol-crimson/60 bg-lol-crimson/20 px-2 text-caption font-bold tabular-nums text-lol-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson"
    >
      <LoaderCircle className="size-4 animate-spin" aria-hidden />
      {percent !== null && `${Math.round(percent)}%`}
      {running.length > 1 && <span>×{running.length}</span>}
    </Link>
  );
}
