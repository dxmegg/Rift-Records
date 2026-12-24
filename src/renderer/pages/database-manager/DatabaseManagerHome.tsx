import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { BackupInfo, DatabaseFacts } from "../../../shared/api";
import { isActive, jobStats, type JobSnapshot } from "../../../shared/jobs";
import { Panel } from "../../components/Panel";
import { ReadError } from "../../components/ReadError";
import { TransferProgress } from "../../components/TransferProgress";
import { useJobs } from "../../hooks/useJobs";
import { formatBytes, formatNumber, formatTimeAgo } from "../../lib/format";
import { getLastScan } from "../../lib/lastScan";
import { getLastBackupCheck } from "../../lib/lastBackupCheck";
import { JOB_PAGES, STATE_LABELS } from "../../components/jobs/JobPanel";
import { REPAIR_TOOLS } from "../../../shared/repairs";

// Tools overview: what the database holds and the state of each tool

function Fact({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="flex flex-col gap-1.5 text-body xl:px-4 xl:first:pl-0">
      <span className="shrink-0 text-lol-text">{label}</span>
      {/* Wraps rather than cuts off in a narrow window */}
      <span className="min-w-0 text-section font-semibold tabular-nums text-lol-text-bright">
        {value}
      </span>
      {detail && <span className="text-caption text-lol-text">{detail}</span>}
    </div>
  );
}

function Card({
  name,
  to,
  about,
  children,
}: {
  name: string;
  to: string;
  about: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className="rounded-card last:col-span-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson"
    >
      <Panel variant="tile" className="flex h-full flex-col gap-2">
        <h2 className="font-display text-title font-semibold text-lol-text-bright">{name}</h2>
        <p className="text-body text-lol-text">{about}</p>
        <div className="mt-auto min-w-0 border-t border-line pt-2 text-caption text-lol-text-bright">
          {children}
        </div>
      </Panel>
    </Link>
  );
}

function jobLine(job: JobSnapshot): string {
  const done = job.total === null ? `${job.done}` : `${job.done} / ${job.total}`;
  return `${STATE_LABELS[job.state]} · ${done} · ${formatTimeAgo(job.endedAt ?? job.startedAt)}`;
}

function BackupsLine({ lastEnded }: { lastEnded: string | null }) {
  const [backups, setBackups] = useState<BackupInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const checked = getLastBackupCheck();
  useEffect(() => {
    let mounted = true;
    window.api
      .listBackups()
      .then((list) => {
        if (mounted) setBackups(list);
      })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      mounted = false;
    };
  }, [lastEnded]);
  if (error) return <p className="text-lol-loss-text">Could not list them: {error}</p>;
  if (!backups) return <p>Loading…</p>;
  if (backups.length === 0) return <p>No backups yet.</p>;
  return (
    <p>
      {backups.length} {backups.length === 1 ? "backup" : "backups"}
      {" · "}
      {checked
        ? `last verified ${formatTimeAgo(checked.at)}, ${checked.problems.length === 0 ? "OK" : `${checked.problems.length} ${checked.problems.length === 1 ? "problem" : "problems"}`}`
        : "not verified yet"}
    </p>
  );
}

function Overview({ lastEnded }: { lastEnded: string | null }) {
  const [facts, setFacts] = useState<DatabaseFacts | null>(null);
  const [backup, setBackup] = useState<BackupInfo | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Read again whenever a job ends, since it may have added games
  useEffect(() => {
    let mounted = true;
    Promise.all([window.api.getDatabaseFacts(), window.api.listBackups()])
      .then(([nextFacts, backups]) => {
        if (!mounted) return;
        setError(null);
        setFacts(nextFacts);
        setBackup(
          backups.reduce<BackupInfo | null>((a, b) => (!a || b.created > a.created ? b : a), null),
        );
      })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      mounted = false;
    };
  }, [lastEnded, attempt]);

  if (error)
    return (
      <ReadError
        text={`Could not read the database: ${error}`}
        onRetry={() => {
          setError(null);
          setAttempt((n) => n + 1);
        }}
      />
    );
  if (!facts || backup === undefined) return <TransferProgress label="Reading" percent={null} />;
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-4 py-2 xl:gap-x-0 divide-line xl:grid-cols-5 xl:divide-x">
      <Fact label="Games stored" value={formatNumber(facts.games)} />
      <Fact label="Size now" value={formatBytes(facts.dbBytes)} detail="file + log" />
      <Fact label="Schema" value={`v${facts.schemaVersion}`} />
      <Fact
        label="Last game added"
        value={facts.lastGameAdded ? formatTimeAgo(facts.lastGameAdded) : "Never"}
      />
      <Fact
        label="Last backup"
        value={backup ? formatTimeAgo(backup.created) : "None yet"}
        detail={
          backup && backup.games !== null
            ? `${formatNumber(backup.games)} ${backup.games === 1 ? "game" : "games"}`
            : undefined
        }
      />
    </div>
  );
}

function AccountsLine({ lastEnded }: { lastEnded: string | null }) {
  const [line, setLine] = useState<string | null>(null);
  useEffect(() => {
    let mounted = true;
    window.api
      .getAccountData()
      .then((accounts) => {
        if (!mounted) return;
        const newest = Math.max(0, ...accounts.map((a) => a.riotDataAt ?? 0));
        setLine(
          `${accounts.length} ${accounts.length === 1 ? "account" : "accounts"} · ${
            newest ? `Riot data from ${formatTimeAgo(newest)}` : "never refreshed"
          }`,
        );
      })
      .catch((err: unknown) => {
        if (mounted)
          setLine(
            `Could not read the accounts: ${err instanceof Error ? err.message : String(err)}`,
          );
      });
    return () => {
      mounted = false;
    };
  }, [lastEnded]);
  return <p>{line ?? "Loading…"}</p>;
}

function MaintenanceLine({ lastEnded }: { lastEnded: string | null }) {
  const [line, setLine] = useState<string | null>(null);
  useEffect(() => {
    let mounted = true;
    window.api
      .getLastMeasure()
      .then((size) => {
        if (!mounted) return;
        setLine(
          size
            ? `${formatBytes(size.fileBytes)} · ${formatBytes(size.freeBytes)} free · measured ${formatTimeAgo(size.at)}`
            : "Not measured yet",
        );
      })
      .catch((err: unknown) => {
        if (mounted)
          setLine(
            `Could not read the measure: ${err instanceof Error ? err.message : String(err)}`,
          );
      });
    return () => {
      mounted = false;
    };
  }, [lastEnded]);
  return <p>{line ?? "Loading…"}</p>;
}

export default function DatabaseManagerHome() {
  const { jobs, ready, error, now } = useJobs();
  const running = jobs.filter(isActive);
  const lastEnded = jobs.filter((job) => !isActive(job)).at(-1)?.id ?? null;
  const lastDownload = jobs.filter((job) => job.kind === "download").at(-1);
  const lastRepair = jobs.filter((job) => job.kind === "repair").at(-1);
  const lastFailure = useMemo(() => jobs.filter((job) => job.state === "failed").at(-1), [jobs]);
  const last = getLastScan();
  const scan = last?.scan;
  const gaps = scan?.checks.filter((check) => check.missing > 0).length ?? 0;

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <h1 className="flex min-h-9 items-center font-display text-headline font-bold leading-none text-lol-text-bright">
        Tools
      </h1>

      {running.map((job) => {
        const { percent } = jobStats(job, now);
        return (
          <Link
            key={job.id}
            to={JOB_PAGES[job.kind] ?? "/tools/jobs"}
            className="rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson"
          >
            <Panel>
              <TransferProgress
                label={`${job.title} · ${STATE_LABELS[job.state]}`}
                percent={percent}
                detail={job.total === null ? job.step : `${job.done} / ${job.total} · ${job.step}`}
              />
            </Panel>
          </Link>
        );
      })}

      <Panel variant="tile">
        <Overview lastEnded={lastEnded} />
      </Panel>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card
          name="Data Downloader"
          to="/tools/downloader"
          about="Fetch missing games, timelines and augments."
        >
          {lastDownload ? jobLine(lastDownload) : "Nothing has run yet in this session."}
        </Card>
        <Card
          name="Database Scanner"
          to="/tools/scanner"
          about="Find games with missing or broken data."
        >
          {scan
            ? `${gaps === 0 ? "Nothing missing" : `${gaps} of ${scan.checks.length} checks found gaps`} · ${formatNumber(scan.games)} games of ${last.scope} · ${formatTimeAgo(scan.at)}`
            : "No scan yet in this session."}
        </Card>
        <Card
          name="Repair Center"
          to="/tools/repair"
          about="Rebuild what can be rebuilt from stored data."
        >
          {lastRepair
            ? `Last run: ${lastRepair.title} · ${STATE_LABELS[lastRepair.state]} · ${formatTimeAgo(lastRepair.endedAt ?? lastRepair.startedAt)}`
            : `${REPAIR_TOOLS.length} repair tools · no repair yet in this session.`}
        </Card>
        <Card
          name="Backups"
          to="/tools/backups"
          about="Take, verify and restore database snapshots."
        >
          <BackupsLine lastEnded={lastEnded} />
        </Card>
        <Card
          name="Accounts"
          to="/tools/accounts"
          about="Ranks, mastery and challenges per account."
        >
          <AccountsLine lastEnded={lastEnded} />
        </Card>
        <Card
          name="Maintenance"
          to="/tools/maintenance"
          about="Database size by table, and compacting."
        >
          <MaintenanceLine lastEnded={lastEnded} />
        </Card>
        <Card
          name="Jobs & Logs"
          to="/tools/jobs"
          about="Finished jobs of this session and the log."
        >
          {error ? (
            <p className="text-lol-loss-text">Could not load the jobs: {error}</p>
          ) : !ready ? (
            <p>Loading…</p>
          ) : (
            <>
              <p>
                {jobs.length === 0
                  ? "No job yet in this session."
                  : `${jobs.length} ${jobs.length === 1 ? "job" : "jobs"} · ${running.length} running`}
              </p>
              {lastFailure && (
                <p className="truncate text-lol-loss-text" title={lastFailure.error ?? ""}>
                  Last failure: {lastFailure.title}: {lastFailure.error}
                </p>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
