import { isActive } from "../../../shared/jobs";
import { EmptyState } from "../../components/EmptyState";
import { Panel } from "../../components/Panel";
import { TransferProgress } from "../../components/TransferProgress";
import { JobLogView } from "../../components/jobs/JobLogView";
import { JobPanel, STATE_LABELS } from "../../components/jobs/JobPanel";
import { formatDuration } from "../../components/settings/parts";
import { useJobs } from "../../hooks/useJobs";
import { ManagerHeader } from "./Header";

const clock = (at: number) => new Date(at).toLocaleTimeString();

// Every job of this session, the running ones with their controls, and the whole log
export default function JobsPage() {
  const { jobs, logs, ready, error, now } = useJobs();
  const running = jobs.filter(isActive);
  const ended = jobs.filter((job) => !isActive(job)).reverse();

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <ManagerHeader title="Jobs & Logs" />
      {error ? (
        <EmptyState variant="roomy" text={`Could not load the jobs: ${error}`} />
      ) : !ready ? (
        <TransferProgress label="Loading" percent={null} />
      ) : (
        <>
          {running.map((job) => (
            <JobPanel key={job.id} job={job} now={now} />
          ))}
          <Panel className="space-y-3">
            <h2 className="font-display text-title font-bold text-lol-text-bright">Finished</h2>
            {ended.length === 0 ? (
              <EmptyState text="No job has finished yet in this session. Finished downloads, scans and repairs will appear here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-body">
                  <thead className="text-label uppercase tracking-wider text-lol-text">
                    <tr>
                      {["Started", "Job", "Result", "Done", "Took", "Error"].map((head) => (
                        <th key={head} className="px-2 py-1.5 font-semibold">
                          {head}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums text-lol-text-bright">
                    {ended.map((job) => (
                      <tr key={job.id} className="border-t border-white/[0.05]">
                        <td className="whitespace-nowrap px-2 py-1">{clock(job.startedAt)}</td>
                        <td className="max-w-[220px] truncate px-2 py-1" title={job.title}>
                          {job.title}
                        </td>
                        <td className="px-2 py-1">{STATE_LABELS[job.state]}</td>
                        <td className="whitespace-nowrap px-2 py-1">
                          {job.total === null ? job.done : `${job.done} / ${job.total}`}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1">
                          {formatDuration((job.endedAt ?? now) - job.startedAt)}
                        </td>
                        <td
                          className="max-w-[260px] truncate px-2 py-1 text-lol-loss-text"
                          title={job.error ?? ""}
                        >
                          {job.error ?? ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-caption text-lol-text">
              The last 50 jobs, kept only while the app runs.
            </p>
          </Panel>
          <JobLogView logs={logs} />
        </>
      )}
    </div>
  );
}
