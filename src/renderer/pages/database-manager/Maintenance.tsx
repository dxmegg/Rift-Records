import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { CompactState, MaintenanceSize } from "../../../shared/api";
import { isActive } from "../../../shared/jobs";
import { JobPanel } from "../../components/jobs/JobPanel";
import { Panel } from "../../components/Panel";
import { ReadError } from "../../components/ReadError";
import { Button } from "../../components/settings/parts";
import { useJobs } from "../../hooks/useJobs";
import { formatBytes, formatNumber, formatTimeAgo } from "../../lib/format";
import { ManagerHeader } from "./Header";

// Database Manager: how big each table and index is, measured as a job, and compacting the file at
// the next start. The database is optimized each time the app closes.

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

function Fact({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex justify-between gap-3 text-body" title={hint}>
      <span className="shrink-0 text-lol-text">{label}</span>
      <span className="min-w-0 text-right font-mono tabular-nums text-lol-text-bright">
        {value}
      </span>
    </div>
  );
}

export default function Maintenance() {
  const { jobs, now } = useJobs();
  const [size, setSize] = useState<MaintenanceSize | null | undefined>(undefined);
  const [compact, setCompact] = useState<CompactState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const job = useMemo(() => jobs.filter((j) => j.kind === "maintenance").at(-1) ?? null, [jobs]);
  const running = job !== null && isActive(job);
  const lastEnded = job && !running ? job.id : null;

  useEffect(() => {
    let mounted = true;
    Promise.all([window.api.getLastMeasure(), window.api.getCompactState()])
      .then(([last, state]) => {
        if (!mounted) return;
        setError(null);
        setSize(last);
        setCompact(state);
      })
      .catch((err: unknown) => mounted && setError(errorText(err)));
    return () => {
      mounted = false;
    };
  }, [lastEnded, reload]);

  const measure = async () => {
    setMessage(null);
    try {
      const result = await window.api.measureDatabase();
      if (!result.ok) setMessage(`Busy: ${result.message}`);
    } catch (err: unknown) {
      setMessage(errorText(err));
    }
  };

  const toggleCompact = async (on: boolean) => {
    setMessage(null);
    try {
      const result = await window.api.setCompactPending(on);
      if (result.ok) setCompact(result.state);
      else setMessage(result.message);
    } catch (err: unknown) {
      setMessage(errorText(err));
    }
  };

  const total = size ? size.fileBytes : 0;
  const objects = size
    ? [...size.objects].sort((a, b) => (b.bytes ?? b.rows ?? 0) - (a.bytes ?? a.rows ?? 0))
    : [];
  const noBytes = size?.objects.every((o) => o.bytes === null) ?? false;

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <ManagerHeader title="Maintenance" />
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={running} onClick={() => void measure()}>
          Measure
        </Button>
        <span className="text-body text-lol-text">
          {size
            ? `Measured ${formatTimeAgo(size.at)}.`
            : "Reads the whole database file in the background; nothing changes."}
        </span>
        <Link to="/data" className="text-body text-lol-crimson-bright hover:underline">
          Storage ›
        </Link>
        <Link to="/tools/scanner" className="text-body text-lol-crimson-bright hover:underline">
          Full file check in the Scanner ›
        </Link>
        {message && <span className="text-body text-lol-loss-text">{message}</span>}
      </div>
      {job && <JobPanel job={job} now={now} />}

      {error ? (
        <ReadError
          text={`Could not read the database state: ${error}`}
          onRetry={() => {
            setError(null);
            setReload((n) => n + 1);
          }}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel className="space-y-2">
            <div className="font-display text-title font-bold text-lol-text-bright">Size</div>
            {size === undefined ? (
              <p className="text-body text-lol-text">Loading…</p>
            ) : size === null ? (
              <p className="text-body text-lol-text">Not measured yet.</p>
            ) : (
              <>
                <Fact label="Database file" value={formatBytes(size.fileBytes)} />
                <Fact
                  label="Write-ahead log (-wal)"
                  value={formatBytes(size.walBytes)}
                  hint="Recent writes not yet moved into the database file; SQLite empties it on its own"
                />
                <Fact
                  label="Free space in the file"
                  value={formatBytes(size.freeBytes)}
                  hint="Pages no longer used; compacting gives them back to the drive"
                />
                <Fact
                  label="Stored whole games (raw)"
                  value={`${formatBytes(size.rawBytes)}${total ? ` · ${Math.round((size.rawBytes / total) * 100)}% of the file` : ""}`}
                />
              </>
            )}
          </Panel>

          <Panel className="space-y-2">
            <div className="font-display text-title font-bold text-lol-text-bright">
              Compact at next start
            </div>
            {compact === null ? (
              <p className="text-body text-lol-text">Loading…</p>
            ) : (
              <>
                <Fact label="Space it gives back" value={formatBytes(compact.reclaimBytes)} />
                <Fact
                  label="Free on the drive"
                  value={`${formatBytes(compact.diskFreeBytes)} · needs ${formatBytes(compact.needBytes)}`}
                  hint="Compacting writes a second copy of the data, so it needs about twice its size free"
                />
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {compact.pending ? (
                    <Button variant="secondary" onClick={() => void toggleCompact(false)}>
                      Cancel compact
                    </Button>
                  ) : (
                    <Button
                      disabled={compact.diskFreeBytes < compact.needBytes}
                      title={
                        compact.diskFreeBytes < compact.needBytes
                          ? "Not enough free space on the database's drive"
                          : undefined
                      }
                      onClick={() => void toggleCompact(true)}
                    >
                      Compact at next start
                    </Button>
                  )}
                  <span className="text-caption text-lol-text">
                    {compact.pending
                      ? "Set: the next start compacts the file before the app opens."
                      : "Runs while the app starts, with its progress on the start screen."}
                  </span>
                </div>
                <p className="text-caption text-lol-text">
                  The database is optimized each time the app closes.
                </p>
              </>
            )}
          </Panel>
        </div>
      )}

      {size && (
        <Panel className="overflow-x-auto p-0">
          {noBytes && (
            <p className="px-3 pt-3 text-body text-warning">
              This build cannot read sizes per table (dbstat), so only rows are shown.
            </p>
          )}
          <table className="w-full text-left text-body">
            <thead className="text-label uppercase tracking-wider text-lol-text">
              <tr>
                {["Table or index", "Of table", "Rows", "Size", "% of file"].map((head, i) => (
                  <th
                    key={head}
                    className={`whitespace-nowrap px-2 py-2 font-semibold ${i > 1 ? "text-right" : ""}`}
                  >
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums text-lol-text-bright">
              {objects.map((o) => {
                const isIndex = o.name !== o.table;
                return (
                  <tr key={o.name} className="border-t border-line/40">
                    <td
                      className={`min-w-[180px] break-all px-2 py-1.5 ${isIndex ? "text-lol-text" : "font-semibold"}`}
                    >
                      {o.name}
                    </td>
                    <td className="min-w-[130px] break-all px-2 py-1.5 text-lol-text">
                      {isIndex ? o.table : ""}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right">
                      {o.rows === null ? "" : formatNumber(o.rows)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right">
                      {o.bytes === null ? "–" : formatBytes(o.bytes)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right">
                      {o.bytes === null || !total
                        ? "–"
                        : `${((o.bytes / total) * 100).toFixed(1)}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
