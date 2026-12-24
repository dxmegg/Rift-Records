import { PageHeader } from "../../components/SplashHero";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { BackupInfo, DatabaseFacts } from "../../../shared/api";
import { isActive, jobStats, type JobSnapshot } from "../../../shared/jobs";
import { EmptyState } from "../../components/EmptyState";
import { Panel } from "../../components/Panel";
import { TransferProgress } from "../../components/TransferProgress";
import { useJobs } from "../../hooks/useJobs";
import { formatBytes, formatNumber, formatTimeAgo } from "../../lib/format";
import { getLastScan } from "../../lib/lastScan";
import { getLastBackupCheck } from "../../lib/lastBackupCheck";
import { STATE_LABELS } from "../../components/jobs/JobPanel";
import { REPAIR_TOOLS } from "../../../shared/repairs";

// The Tools cabinet: what the database holds and each tool with its state, sorted into folders

const PAGE_OF: Record<string, string> = {
  download: "/tools/downloader",
  scan: "/tools/scanner",
  repair: "/tools/repair",
  backup: "/tools/backups",
  accounts: "/tools/accounts",
  static: "/tools/static",
  maintenance: "/tools/maintenance",
  tables: "/tools/tables",
};

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-2 px-4 text-body first:pl-0">
      <span className="shrink-0 text-lol-text">{label}</span>
      {/* Wraps rather than cuts off in a narrow window */}
      <span className="min-w-0 text-[23px] leading-tight font-semibold tabular-nums text-lol-text-bright">
        {value}
      </span>
    </div>
  );
}

function Card({ title, to, children }: { title: string; to?: string; children: ReactNode }) {
  const body = (
    <Panel
      variant="tile"
      className={`flex flex-col gap-3 ${to ? "h-full min-h-60 [&>p:last-child:nth-child(n+3)]:mt-auto" : ""}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="font-display text-title font-semibold text-lol-text-bright">{title}</div>
        {to && (
          <span className="text-label rounded-item bg-card-active px-2 py-1 text-lol-text">
            Open
          </span>
        )}
      </div>
      {children}
    </Panel>
  );
  if (!to) return body;
  return (
    <Link
      to={to}
      className={`min-w-0 rounded-card transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson`}
    >
      {body}
    </Link>
  );
}

function Folder({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="font-display text-title font-semibold text-lol-text-bright">{title}</h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{children}</div>
    </section>
  );
}

function jobLine(job: JobSnapshot): string {
  const done = job.total === null ? `${job.done}` : `${job.done} / ${job.total}`;
  return `${STATE_LABELS[job.state]} · ${done} · ${formatTimeAgo(job.endedAt ?? job.startedAt)}`;
}

function BackupsCard({ lastEnded }: { lastEnded: string | null }) {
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
  if (error) return <p className="text-body text-lol-loss-text">Could not list them: {error}</p>;
  if (!backups) return <p className="text-body text-lol-text">Loading…</p>;
  return (
    <p className="text-body text-lol-text-bright">
      {backups.length === 0
        ? "No backups yet."
        : `${backups.length} ${backups.length === 1 ? "backup" : "backups"} · newest ${formatTimeAgo(backups[0].created)}`}
      {" · "}
      {checked
        ? `last verified ${formatTimeAgo(checked.at)}, ${checked.problems.length === 0 ? "OK" : `${checked.problems.length} problems`}`
        : "not verified yet"}
    </p>
  );
}

function Overview({ lastEnded }: { lastEnded: string | null }) {
  const [facts, setFacts] = useState<DatabaseFacts | null>(null);
  const [backup, setBackup] = useState<BackupInfo | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  // Read again whenever a job ends, since it may have added games
  useEffect(() => {
    let mounted = true;
    Promise.all([window.api.getDatabaseFacts(), window.api.listBackups()])
      .then(([nextFacts, backups]) => {
        if (!mounted) return;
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
  }, [lastEnded]);

  if (error)
    return (
      <EmptyState text={`Could not read the database: ${error}`} className="text-lol-loss-text" />
    );
  if (!facts || backup === undefined) return <TransferProgress label="Reading" percent={null} />;
  return (
    <div className="grid grid-cols-2 gap-y-4 py-2 divide-line xl:grid-cols-5 xl:divide-x">
      <Fact label="Games stored" value={formatNumber(facts.games)} />
      <Fact
        label="Size now (file + log)"
        value={`${formatBytes(facts.dbBytes)} (${formatBytes(facts.freeBytes)} unused)`}
      />
      <Fact label="Schema" value={`v${facts.schemaVersion}`} />
      <Fact
        label="Last game added"
        value={facts.lastGameAdded ? formatTimeAgo(facts.lastGameAdded) : "Never"}
      />
      <Fact
        label="Last backup"
        value={
          backup
            ? `${formatTimeAgo(backup.created)}${backup.games === null ? "" : ` · ${formatNumber(backup.games)} games`}`
            : "None yet"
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
  return <p className="text-body text-fg">{line ?? "Loading…"}</p>;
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
  return <p className="text-body text-fg">{line ?? "Loading…"}</p>;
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
      <PageHeader
        artKey="Bard"
        title={<span className="block text-[0.67em] tracking-[-0.06em]">Tools</span>}
        chips={false}
      />

      {running.map((job) => {
        const { percent } = jobStats(job, now);
        return (
          <Link
            key={job.id}
            to={PAGE_OF[job.kind] ?? "/tools/jobs"}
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

      <Card title="Overview">
        <Overview lastEnded={lastEnded} />
      </Card>

      <Folder title="Get data">
        <Card title="Data Downloader" to="/tools/downloader">
          <p className="text-body text-lol-text">
            Every download source, with limits, results and logs.
          </p>
          <p className="text-body text-lol-text-bright">
            {lastDownload ? jobLine(lastDownload) : "Nothing has run yet in this session."}
          </p>
        </Card>
        <Card title="Static data" to="/tools/static">
          <p className="text-body text-fg-muted">
            Champion, item and augment data the views draw from, and the ids it does not know.
          </p>
        </Card>
        <Card title="Accounts" to="/tools/accounts">
          <p className="text-body text-fg-muted">
            Every saved account's rank, mastery and challenges, refreshed as a job.
          </p>
          <AccountsLine lastEnded={lastEnded} />
        </Card>
      </Folder>

      <Folder title="Fix">
        <Card title="Database Scanner" to="/tools/scanner">
          <p className="text-body text-lol-text">
            Which stored games lack data the app shows or disagree with themselves.
          </p>
          <p className="text-body text-lol-text-bright">
            {scan
              ? `${gaps === 0 ? "Nothing missing" : `${gaps} of ${scan.checks.length} checks found gaps`} · ${formatNumber(scan.games)} games of ${last.scope} · ${formatTimeAgo(scan.at)}`
              : "No scan yet in this session."}
          </p>
        </Card>
        <Card title="Repair Center" to="/tools/repair">
          <p className="text-body text-lol-text">
            {REPAIR_TOOLS.length} repair tools, each as a job with its backup question.
          </p>
          <p className="text-body text-lol-text-bright">
            {lastRepair
              ? `Last run: ${lastRepair.title} · ${STATE_LABELS[lastRepair.state]} · ${formatTimeAgo(lastRepair.endedAt ?? lastRepair.startedAt)}`
              : "No repair yet in this session."}
          </p>
        </Card>
        <Card title="Game Inspector" to="/tools/game">
          <p className="text-body text-lol-text">
            Everything stored about one game, table by table, and each check for it.
          </p>
        </Card>
      </Folder>

      <Folder title="Keep safe">
        <Card title="Backups" to="/tools/backups">
          <p className="text-body text-lol-text">
            Every backup, checked or compared with the current database.
          </p>
          <BackupsCard lastEnded={lastEnded} />
        </Card>
        <Card title="Maintenance" to="/tools/maintenance">
          <p className="text-body text-fg-muted">
            Size of every table and index, and compacting the file at the next start.
          </p>
          <MaintenanceLine lastEnded={lastEnded} />
        </Card>
      </Folder>

      <Folder title="Advanced">
        <Card title="Table Browser" to="/tools/tables">
          <p className="text-body text-fg-muted">
            Read-only pages of any table, with player ids masked.
          </p>
        </Card>
        <Card title="Jobs & Logs" to="/tools/jobs">
          <p className="text-body text-lol-text">Every job of this session and its log.</p>
          {error ? (
            <p className="text-body text-lol-loss-text">Could not load the jobs: {error}</p>
          ) : !ready ? (
            <p className="text-body text-lol-text">Loading…</p>
          ) : (
            <>
              <p className="text-body text-lol-text-bright">
                {jobs.length === 0
                  ? "No job yet in this session."
                  : `${jobs.length} ${jobs.length === 1 ? "job" : "jobs"} · ${running.length} running`}
              </p>
              {lastFailure && (
                <p
                  className="truncate text-body text-lol-loss-text"
                  title={lastFailure.error ?? ""}
                >
                  Last failure: {lastFailure.title}: {lastFailure.error}
                </p>
              )}
            </>
          )}
        </Card>
      </Folder>

      <Folder title="Score">
        <Card title="Score simulator" to="/tools/score">
          <p className="text-body text-fg-muted">
            What makes your score: play with the stats of a recent match.
          </p>
        </Card>
      </Folder>
    </div>
  );
}
