import { Fragment, useEffect, useMemo, useState } from "react";
import type {
  BackupCheckResult,
  BackupCompare,
  BackupInfo,
  BackupVerify,
} from "../../../shared/api";
import { isActive } from "../../../shared/jobs";
import { EmptyState } from "../../components/EmptyState";
import { JobPanel } from "../../components/jobs/JobPanel";
import { Panel } from "../../components/Panel";
import { ReadError } from "../../components/ReadError";
import { Button } from "../../components/settings/parts";
import { TransferProgress } from "../../components/TransferProgress";
import { useJobs } from "../../hooks/useJobs";
import { formatBytes, formatFullDate, formatNumber } from "../../lib/format";
import { setLastBackupCheck } from "../../lib/lastBackupCheck";
import { ManagerHeader } from "./Header";

// Database Manager: the backups, each checked or compared with the current database as a read-only
// job. Create and Restore are the ones from Settings, with the same questions.

const SHOWN_IDS = 100;

const failure = (result: BackupCheckResult<unknown>) =>
  result.ok ? null : result.reason === "busy" ? `Busy: ${result.message}` : result.message;

function GameList({ label, ids }: { label: string; ids: number[] }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async () => {
    try {
      await window.api.copyText(ids.join("\n"));
      setCopied("Copied.");
    } catch (err: unknown) {
      setCopied(`Could not copy: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  return (
    <div className="space-y-1 text-body text-lol-text">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="text-lol-text-bright disabled:text-lol-text"
          disabled={ids.length === 0}
          onClick={() => setOpen((value) => !value)}
        >
          {ids.length > 0 && (open ? "▾ " : "▸ ")}
          {formatNumber(ids.length)} {ids.length === 1 ? "game" : "games"} {label}
        </button>
        {ids.length > 0 && (
          <Button variant="subtle" onClick={() => void copy()}>
            Copy IDs
          </Button>
        )}
        {copied && <span>{copied}</span>}
      </div>
      {open && (
        <p className="max-h-[160px] overflow-auto font-mono text-caption">
          {ids.slice(0, SHOWN_IDS).join(", ")}
          {ids.length > SHOWN_IDS && ` … and ${formatNumber(ids.length - SHOWN_IDS)} more`}
        </p>
      )}
    </div>
  );
}

function ComparePanel({ compare, created }: { compare: BackupCompare; created: number | null }) {
  const [showSame, setShowSame] = useState(false);
  const changed = compare.rows.filter((row) => row.diff !== 0);
  const same = compare.rows.filter((row) => row.diff === 0);
  const rows = showSame ? compare.rows : changed;
  return (
    <Panel className="space-y-3">
      <h2 className="font-display text-title font-bold text-lol-text-bright">
        Backup of {created === null ? compare.file : formatFullDate(created)} vs current database
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] max-w-[760px] text-left text-body">
          <thead className="text-label uppercase tracking-wider text-lol-text">
            <tr>
              <th className="px-2 py-1.5 font-semibold">Table</th>
              <th className="px-2 py-1.5 text-right font-semibold">Backup</th>
              <th className="px-2 py-1.5 text-right font-semibold">Current</th>
              <th className="px-2 py-1.5 text-right font-semibold">Difference</th>
            </tr>
          </thead>
          <tbody className="font-mono tabular-nums">
            {rows.map((row) => (
              <tr key={row.table} className="border-t border-white/[0.05] text-lol-text-bright">
                <td className="px-2 py-1 font-mono text-caption">{row.table}</td>
                <td className="px-2 py-1 text-right">
                  {row.backup === null ? "–" : formatNumber(row.backup)}
                </td>
                <td className="px-2 py-1 text-right">
                  {row.current === null ? "–" : formatNumber(row.current)}
                </td>
                <td
                  className={`px-2 py-1 text-right ${row.diff === null ? "text-warning" : row.diff < 0 ? "text-lol-loss-text" : row.diff > 0 ? "text-lol-win" : "text-lol-text"}`}
                >
                  {row.diff === null
                    ? row.backup === null
                      ? "only current"
                      : "only backup"
                    : `${row.diff > 0 ? "+" : ""}${formatNumber(row.diff)}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {same.length > 0 && (
        <button
          type="button"
          className="text-caption text-lol-text hover:text-lol-text-bright"
          onClick={() => setShowSame((value) => !value)}
        >
          {showSame
            ? "Hide the tables that are the same"
            : `${same.length} ${same.length === 1 ? "table is" : "tables are"} the same ▸`}
        </button>
      )}
      <GameList label="only in the backup" ids={compare.onlyBackup} />
      <GameList label="only in the database" ids={compare.onlyCurrent} />
    </Panel>
  );
}

export default function Backups() {
  const { jobs, now } = useJobs();
  const [backups, setBackups] = useState<BackupInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [verified, setVerified] = useState<Record<string, BackupCheckResult<BackupVerify>>>({});
  const [compare, setCompare] = useState<BackupCheckResult<BackupCompare> | null>(null);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const job = useMemo(() => jobs.filter((j) => j.kind === "backup").at(-1) ?? null, [jobs]);

  useEffect(() => {
    let mounted = true;
    window.api
      .listBackups()
      .then((list) => {
        if (mounted) {
          setBackups(list);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      mounted = false;
    };
  }, [reload]);

  const act = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    setNote(null);
    try {
      await work();
    } catch (err: unknown) {
      setNote({ text: err instanceof Error ? err.message : String(err), bad: true });
    } finally {
      setBusy(null);
    }
  };
  const verify = (file: string) =>
    act(`verify:${file}`, async () => {
      const result = await window.api.verifyBackup(file);
      if (result.ok) setLastBackupCheck(result.result);
      setVerified((all) => ({ ...all, [file]: result }));
    });
  const compareWith = (file: string) =>
    act(`compare:${file}`, async () => {
      setCompare(null);
      setCompare(await window.api.compareBackup(file));
    });
  const create = () =>
    act("create", async () => {
      const result = await window.api.createBackup();
      setNote(
        result.success
          ? { text: "Backup created.", bad: false }
          : { text: `The backup failed: ${result.error ?? "unknown error"}`, bad: true },
      );
      setReload((n) => n + 1);
    });
  const restore = (file: string) =>
    act(`restore:${file}`, async () => {
      const result = await window.api.restoreBackup(file);
      if (result.cancelled) return;
      if (result.success) setCompare(null);
      setNote(
        result.success
          ? {
              text: `Restored: ${formatNumber(result.games ?? 0)} ${result.games === 1 ? "game" : "games"}.`,
              bad: false,
            }
          : { text: `The restore failed: ${result.error ?? "unknown error"}`, bad: true },
      );
      setReload((n) => n + 1);
    });

  const compareCreated =
    compare?.ok === true
      ? (backups?.find((backup) => backup.file === compare.result.file)?.created ?? null)
      : null;

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <ManagerHeader title="Backups" />
      <Panel className="flex flex-wrap items-center gap-2">
        <Button disabled={busy !== null} onClick={() => void create()}>
          {busy === "create" ? "Creating…" : "Create backup"}
        </Button>
        <Button variant="subtle" onClick={() => void window.api.openBackupFolder()}>
          Open folder
        </Button>
        <span className="text-caption text-lol-text">
          Verify and Compare only read: a packed backup is unpacked into a temporary folder and
          removed after. Restore asks first, as in Settings.
        </span>
        {note && (
          <span
            className={`text-caption ${note.bad ? "text-lol-loss-text" : "text-lol-text-bright"}`}
          >
            {note.text}
          </span>
        )}
      </Panel>

      {job && isActive(job) && <JobPanel job={job} now={now} />}

      {error ? (
        <ReadError
          text={`Could not list the backups: ${error}`}
          onRetry={() => {
            setError(null);
            setReload((n) => n + 1);
          }}
        />
      ) : backups === null ? (
        <TransferProgress label="Reading the backups" percent={null} />
      ) : backups.length === 0 ? (
        <EmptyState variant="roomy" text="No backups yet. Use Create backup above to make one." />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full text-left text-body">
            <thead className="text-label uppercase tracking-wider text-lol-text">
              <tr>
                <th className="px-2 py-1.5 font-semibold">Date</th>
                <th className="px-2 py-1.5 font-semibold">Reason</th>
                <th className="px-2 py-1.5 text-right font-semibold">Size</th>
                <th className="px-2 py-1.5 text-right font-semibold">Games</th>
                <th className="px-2 py-1.5" />
              </tr>
            </thead>
            <tbody>
              {backups.map((backup) => {
                const check = verified[backup.file];
                return (
                  <Fragment key={backup.file}>
                    <tr className="border-t border-white/[0.05] text-lol-text-bright">
                      <td className="px-2 py-2" title={backup.file}>
                        {formatFullDate(backup.created)}
                      </td>
                      <td className="px-2 py-2 text-lol-text">{backup.reason}</td>
                      <td className="whitespace-nowrap px-2 py-2 text-right font-mono tabular-nums">
                        {formatBytes(backup.size)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-right font-mono tabular-nums">
                        {backup.games === null ? "–" : formatNumber(backup.games)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-right">
                        <span className="inline-flex gap-2">
                          <Button
                            variant="subtle"
                            disabled={busy !== null}
                            onClick={() => void verify(backup.file)}
                          >
                            {busy === `verify:${backup.file}` ? "Verifying…" : "Verify"}
                          </Button>
                          <Button
                            variant="subtle"
                            disabled={busy !== null}
                            onClick={() => void compareWith(backup.file)}
                          >
                            {busy === `compare:${backup.file}` ? "Comparing…" : "Compare"}
                          </Button>
                          <Button
                            variant="subtle"
                            disabled={busy !== null}
                            onClick={() => void restore(backup.file)}
                          >
                            Restore
                          </Button>
                        </span>
                      </td>
                    </tr>
                    {check && (
                      <tr>
                        <td
                          colSpan={5}
                          className={`px-2 pb-2 text-caption ${check.ok && check.result.problems.length === 0 ? "text-lol-win" : "text-lol-loss-text"}`}
                        >
                          {check.ok
                            ? check.result.problems.length === 0
                              ? `OK · schema v${check.result.schema} · ${formatNumber(check.result.games)} ${check.result.games === 1 ? "game" : "games"} · ${check.result.accounts === null ? "accounts unknown" : `${formatNumber(check.result.accounts)} ${check.result.accounts === 1 ? "account" : "accounts"}`}`
                              : `${check.result.problems.length} ${check.result.problems.length === 1 ? "problem" : "problems"}: ${check.result.problems.slice(0, 3).join("; ")}`
                            : failure(check)}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}

      {compare &&
        (compare.ok ? (
          <ComparePanel compare={compare.result} created={compareCreated} />
        ) : (
          <EmptyState
            text={`The comparison failed: ${failure(compare)}`}
            className="text-lol-loss-text"
          />
        ))}
    </div>
  );
}
