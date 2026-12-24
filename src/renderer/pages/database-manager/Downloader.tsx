import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  MAX_ROWS,
  MODE_LABELS,
  SOURCE_LABELS,
  SOURCE_MODES,
  MAX_TARGET_IDS,
  NO_TARGETS,
  downloadSpeed,
  failedGameIds,
  preflightBlocks,
  pushCapped,
  buildReport,
  targetsFilter,
  type AccountScope,
  type DataDownloadOptions,
  type DataDownloadProgress,
  type DataDownloadRow,
  type DataDownloadState,
  type DataMode,
  type DataSource,
  type DownloadStep,
  type RiotPacing,
  type RowResult,
  type TargetsInput,
} from "../../../shared/data-download";
import { useLocation, useNavigate } from "react-router-dom";
import { readAccountLink, readDownloaderLink } from "../../lib/downloaderLink";
import { smartFillSteps } from "../../../shared/source-capabilities";
import { EmptyState } from "../../components/EmptyState";
import { FilterChip } from "../../components/FilterChip";
import { Panel } from "../../components/Panel";
import { ReadError } from "../../components/ReadError";
import { queueLabel } from "../../components/QueueSelect";
import { TransferProgress } from "../../components/TransferProgress";
import { Counter, JobPanel } from "../../components/jobs/JobPanel";
import { JobLogView } from "../../components/jobs/JobLogView";
import { useJobs } from "../../hooks/useJobs";
import { isActive } from "../../../shared/jobs";
import { AccountPicker } from "../../components/settings/BulkDownload";
import { ManagerHeader } from "./Header";
import { DownloadTargets } from "./DownloadTargets";
import { DownloadCheck, type CheckResult } from "./DownloadCheck";
import { DownloadHelp } from "./DownloadHelp";
import { Hint } from "../../components/Hint";
import { DownloadSteps } from "./DownloadSteps";
import { VerifyPanel } from "./DownloadVerify";
import { SourceCapabilities } from "./SourceCapabilities";
import { Button } from "../../components/settings/parts";

// Database Manager: every way the app can download match data, one at a time, run as a job of
// the engine, with what each run did

// Smart fill is a ready list of steps, picked like a source
type SourceChoice = DataSource | "smart";

const SMART_HINT =
  "Best source for each missing game, as ready steps; Check and plan shows the split";

// Hover hints: what each choice downloads. The rest is in How to use.
const SOURCES: Array<{ id: DataSource; hint: string }> = [
  {
    id: "sgp-bulk",
    hint: "Challenges, pings, augments and full timelines for stored games, 50 at a time (last 1000 games)",
  },
  {
    id: "sgp-single",
    hint: "The same data one game at a time; also stored games older than the last 1000",
  },
  { id: "lcu-details", hint: "New games not stored yet, from the League client" },
  {
    id: "lcu-timeline",
    hint: "Timelines (no skill order) for stored games that have none, from the League client",
  },
  {
    id: "match-v5",
    hint: "Riot API: challenges, pings and timelines; no Mayhem; no client needed",
  },
  {
    id: "match-v5-ids",
    hint: "Riot API: new games from the account's whole Match-V5 list; no Mayhem",
  },
];

const MODE_HINTS: Record<DataMode, string> = {
  missing: "Stored games still missing data",
  refresh: "Every stored game in the targets again",
  new: "Games the source lists that are not stored yet",
};

const MODES = (["missing", "refresh", "new"] as const).map((id) => ({
  id,
  label: MODE_LABELS[id],
}));

const SCOPES: Array<{ id: AccountScope; label: string; hint: string }> = [
  { id: "current", label: "This account", hint: "The account signed in to the League client" },
  { id: "picked", label: "Picked accounts", hint: "Accounts you pick with Pick accounts…" },
  { id: "all", label: "All saved accounts", hint: "Every account signed in to this app" },
];

const START_ERRORS = {
  "already-running": "A download is already running.",
  unsupported: "This source cannot run in that mode.",
  "unsupported-filter": "New games can only be narrowed by game id.",
} as const;

const CONTINUE_ERRORS = {
  "already-running": "A download is already running.",
  "cannot-continue": "There is no stopped run to continue.",
  blocked: "The checks block the run.",
} as const;

const RESULT_LABELS: Record<RowResult, string> = {
  saved: "Saved",
  skipped: "Skipped",
  failed: "Failed",
};

const RESULT_CLASS: Record<RowResult, string> = {
  saved: "text-lol-win",
  skipped: "text-lol-text",
  failed: "text-lol-loss-text",
};

const clock = (at: number) => new Date(at).toLocaleTimeString();

// What only a download has: its speed and, for the Riot API, the rate windows
function DownloadExtras({ progress, now }: { progress: DataDownloadProgress; now: number }) {
  const mbPerSecond = downloadSpeed(progress, now);
  return (
    <div className="space-y-4 border-t border-white/[0.06] pt-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        <Counter label="MB / s" value={mbPerSecond.toFixed(2)} />
      </div>
      {progress.riot && <RiotLimits pacing={progress.riot} now={now} />}
    </div>
  );
}

// The four parts of the page, in the order a download goes; numbered so they read as one flow
function SectionTitle({ n, children }: { n: number; children: ReactNode }) {
  return (
    <h2 className="font-display text-title font-bold text-lol-text-bright">
      <span className="mr-2 font-mono text-lol-text">{n}</span>
      {children}
    </h2>
  );
}

function RiotLimits({ pacing, now }: { pacing: RiotPacing; now: number }) {
  const pause =
    pacing.pausedUntil === null ? 0 : Math.max(0, Math.ceil((pacing.pausedUntil - now) / 1000));
  return (
    <div className="space-y-3">
      <h2 className="font-display text-title font-bold text-lol-text-bright">Riot API limits</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {pacing.windows.map((window) => (
          <TransferProgress
            key={window.windowMs}
            label={`Per ${window.windowMs >= 60_000 ? `${window.windowMs / 60_000} min` : `${window.windowMs / 1000} s`}`}
            percent={Math.min(100, Math.round((window.used / window.max) * 100))}
            detail={`${window.used} / ${window.max} requests`}
          />
        ))}
      </div>
      {pause > 0 && (
        <p className="text-body text-warning">Riot answered 429: paused for {pause}s more.</p>
      )}
      <p className="text-caption text-lol-text">{pacing.limitSource}</p>
    </div>
  );
}

function RowsPanel({ rows, retry }: { rows: DataDownloadRow[]; retry?: ReactNode }) {
  const [filter, setFilter] = useState<RowResult | null>(null);
  const counts = useMemo(() => {
    const result: Record<RowResult, number> = { saved: 0, skipped: 0, failed: 0 };
    for (const row of rows) result[row.result]++;
    return result;
  }, [rows]);
  const shown = useMemo(
    () => rows.filter((row) => filter === null || row.result === filter).reverse(),
    [rows, filter],
  );
  return (
    <Panel className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-title font-bold text-lol-text-bright">What came in</h2>
        <div className="flex flex-wrap gap-1.5">
          <FilterChip active={filter === null} onClick={() => setFilter(null)}>
            All {rows.length}
          </FilterChip>
          {(Object.keys(RESULT_LABELS) as RowResult[]).map((result) => (
            <FilterChip key={result} active={filter === result} onClick={() => setFilter(result)}>
              {RESULT_LABELS[result]} {counts[result]}
            </FilterChip>
          ))}
        </div>
      </div>
      {retry}
      {shown.length === 0 ? (
        <EmptyState
          text={rows.length === 0 ? "No game handled yet in this session." : "No row matches."}
        />
      ) : (
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full min-w-[760px] text-left text-body">
            <thead className="sticky top-0 bg-lol-card text-label uppercase tracking-wider text-lol-text">
              <tr>
                {["Time", "Game", "Queue", "Account", "Source", "Result", "Added", "Reason"].map(
                  (head) => (
                    <th key={head} className="px-2 py-1.5 font-semibold">
                      {head}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums text-lol-text-bright">
              {shown.map((row, index) => (
                <tr key={shown.length - index} className="border-t border-white/[0.05]">
                  <td className="whitespace-nowrap px-2 py-1">{clock(row.at)}</td>
                  <td className="px-2 py-1">{row.gameId}</td>
                  <td className="max-w-[140px] px-2 py-1 font-sans" title={queueTitle(row.queueId)}>
                    <span className="line-clamp-2">{queueTitle(row.queueId)}</span>
                  </td>
                  <td className="max-w-[150px] px-2 py-1 font-sans" title={row.account}>
                    <span className="line-clamp-2 wrap-anywhere">{row.account}</span>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1">{SOURCE_LABELS[row.source]}</td>
                  <td className={`px-2 py-1 font-semibold ${RESULT_CLASS[row.result]}`}>
                    {RESULT_LABELS[row.result]}
                  </td>
                  <td className="max-w-[200px] truncate px-2 py-1" title={row.added}>
                    {row.added || "–"}
                  </td>
                  <td
                    className="max-w-[260px] truncate px-2 py-1 text-lol-text"
                    title={row.reason ?? ""}
                  >
                    {row.reason ?? ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-caption text-lol-text">
        Last {MAX_ROWS} games, kept only while the app runs.
      </p>
    </Panel>
  );
}

function queueTitle(queueId: number | null): string {
  return queueId === null ? "–" : queueLabel(queueId);
}

export default function Downloader() {
  const { jobs, logs, ready, error: jobsError, now } = useJobs();
  const [state, setState] = useState<DataDownloadState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState<SourceChoice>("sgp-bulk");
  const [mode, setMode] = useState<DataMode>("missing");
  const [scope, setScope] = useState<AccountScope>("current");
  const [message, setMessage] = useState<string | null>(null);
  const [targets, setTargets] = useState<TargetsInput>(NO_TARGETS);
  // Games sent from the scanner or the game inspector: fetched again with SGP single
  const location = useLocation();
  const navigate = useNavigate();
  const [linkNote, setLinkNote] = useState<string | null>(null);
  useEffect(() => {
    const account = readAccountLink(location.state);
    if (account) {
      void navigate(location.pathname, { replace: true, state: null });
      // Games on the service the database lacks: the client's New games
      setSource("lcu-details");
      setMode("new");
      setSteps([]);
      setTargets(NO_TARGETS);
      setScope("picked");
      setPicked([account.puuid]);
      setLinkNote(
        `1 account sent here${account.from ? ` from ${account.from}` : ""}: press Check and plan to see its missing games.`,
      );
      return;
    }
    const link = readDownloaderLink(location.state);
    if (!link) return;
    const { ids } = link;
    const from = link.from ? ` from ${link.from}` : "";
    // Read once: the state is cleared so going back or a refresh does not fill it again
    void navigate(location.pathname, { replace: true, state: null });
    const taken = ids.slice(0, MAX_TARGET_IDS);
    setSource("sgp-single");
    setMode("refresh");
    setScope("all");
    setSteps([]);
    setTargets({ ...NO_TARGETS, ids: taken.join("\n") });
    setLinkNote(
      ids.length > MAX_TARGET_IDS
        ? `First ${MAX_TARGET_IDS} of ${ids.length} games sent here${from}: start again with the rest after this run.`
        : `${ids.length} ${ids.length === 1 ? "game" : "games"} sent here${from} to download again.`,
    );
  }, [location.state, location.pathname, navigate]);
  // Picked before Start, so Check and plan can use them too
  const [picked, setPicked] = useState<string[] | null>(null);
  const [steps, setSteps] = useState<DownloadStep[]>([]);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkingText, setCheckingText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // From a click on Start until the backup question or a refusal: the checks take up to 10 s
  const [starting, setStarting] = useState(false);
  const downloads = useMemo(() => jobs.filter((job) => job.kind === "download"), [jobs]);
  const job = downloads.at(-1) ?? null;
  const active = job !== null && isActive(job);
  const optionsLocked = active || starting || checking;
  const downloadLogs = useMemo(() => {
    const ids = new Set(downloads.map((entry) => entry.id));
    return logs.filter((line) => ids.has(line.jobId));
  }, [downloads, logs]);

  useEffect(() => {
    let mounted = true;
    // Updates carry only the new rows, so they are buffered until the full state is in
    let pending: DataDownloadState[] = [];
    let loaded = false;
    const apply = (base: DataDownloadState, update: DataDownloadState): DataDownloadState => {
      if (update.rows.length === 0) return { ...update, rows: base.rows };
      const rows = [...base.rows];
      pushCapped(rows, update.rows, MAX_ROWS);
      return { ...update, rows };
    };
    const off = window.api.onDataDownloadUpdate((update) => {
      if (!mounted) return;
      if (!loaded) pending.push(update);
      else setState((current) => (current ? apply(current, update) : current));
    });
    window.api
      .getDataDownloadState()
      .then((full) => {
        if (!mounted) return;
        loaded = true;
        // Updates sent before the full state are already part of it, apart from the progress
        const last = pending.at(-1);
        pending = [];
        setState(last ? { ...last, rows: full.rows } : full);
      })
      .catch((err: unknown) => {
        if (mounted) setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      mounted = false;
      off();
    };
  }, [attempt]);

  const modes: readonly DataMode[] = source === "smart" ? ["missing"] : SOURCE_MODES[source];
  const pickSource = (next: SourceChoice) => {
    setSource(next);
    const allowed = next === "smart" ? ["missing"] : SOURCE_MODES[next];
    if (!allowed.includes(mode)) setMode(next === "smart" ? "missing" : SOURCE_MODES[next][0]);
  };
  // What Start and Check and plan run: Smart fill's steps, the list, or the source and mode above
  const runSteps: DownloadStep[] =
    source === "smart" ? smartFillSteps() : steps.length > 0 ? steps : [{ source, mode }];
  const puuids = scope === "picked" ? (picked ?? []) : undefined;
  const { filter, error: targetsError } = targetsFilter(
    targets,
    runSteps.some((step) => step.mode === "new"),
  );
  const options: DataDownloadOptions = {
    ...runSteps[0],
    steps: runSteps.length > 1 ? runSteps : undefined,
    scope,
    puuids,
    filter,
  };
  const noPick = scope === "picked" && !picked?.length;

  // A Check panel describes the options it was made for
  useEffect(() => setCheck(null), [source, mode, scope, targets, steps, picked]);

  // The checks run first; one that blocks shows the Check panel instead of starting
  const launch = useCallback(async (options: DataDownloadOptions) => {
    setMessage(null);
    setStarting(true);
    try {
      const checks = await window.api.preflightDataDownload(options);
      if (preflightBlocks(checks)) {
        setCheck({ checks, plan: null, filtered: options.filter !== undefined });
        return;
      }
      const result = await window.api.startDataDownload(options);
      if (result.started) setCheck(null);
      else if (result.reason !== "cancelled") {
        setMessage(result.by ? `${result.by} is running.` : START_ERRORS[result.reason]);
      }
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setStarting(false);
    }
  }, []);

  // Continue checks and asks in the main process, which keeps the stopped run's options
  const continueRun = async () => {
    setMessage(null);
    setStarting(true);
    try {
      const result = await window.api.continueDataDownload();
      if (result.started) setCheck(null);
      else if (result.reason === "blocked" && result.checks) {
        setCheck({ checks: result.checks, plan: null, filtered: false });
      } else if (result.reason !== "cancelled") {
        setMessage(result.by ? `${result.by} is running.` : CONTINUE_ERRORS[result.reason]);
      }
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setStarting(false);
    }
  };

  const checkAndPlan = async () => {
    setMessage(null);
    setChecking(true);
    const off = window.api.onSmartPlanProgress(setCheckingText);
    try {
      const [checks, plan] = await Promise.all([
        window.api.preflightDataDownload(options),
        source === "smart"
          ? window.api.planSmartFill(options)
          : window.api.planDataDownload(options),
      ]);
      setCheck({ checks, plan, filtered: filter !== undefined });
    } catch (err: unknown) {
      const text = err instanceof Error ? err.message : String(err);
      setCheck({ checks: null, plan: { error: text }, filtered: filter !== undefined });
    } finally {
      off();
      setCheckingText(null);
      setChecking(false);
    }
  };

  const progress = state?.progress ?? null;
  // "Copied" belongs to the run it was copied from
  const runStart = progress?.startedAt;
  useEffect(() => setCopied(false), [runStart]);
  const failed = loadError ?? jobsError;
  const lastOptions = state?.options ?? null;
  const retryIds =
    !active && progress && progress.endedAt !== null && state
      ? failedGameIds(state.rows, progress.startedAt)
      : [];
  const copyReport = async () => {
    if (!state) return;
    const names = [...new Set(state.rows.map((row) => row.account))];
    try {
      await window.api.copyText(buildReport(state, names));
      setMessage(null);
      setCopied(true);
    } catch (err: unknown) {
      setMessage(`Could not copy the report: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const canRetry = lastOptions !== null && retryIds.length > 0;
  const canContinue = !active && state?.canContinue === true;
  const ended = !active && progress !== null && progress.endedAt !== null;
  const retry = (canRetry || canContinue || ended) && (
    <div className="flex flex-wrap items-center gap-3">
      {canRetry && (
        <Button
          variant="secondary"
          disabled={!ready || optionsLocked}
          onClick={() => void launch({ ...lastOptions, filter: { gameIds: retryIds } })}
        >
          Retry failed ({retryIds.length})
        </Button>
      )}
      {canContinue && (
        <Hint text="Go on from the step and account the stopped run stood at">
          <Button
            variant="secondary"
            disabled={!ready || optionsLocked}
            onClick={() => void continueRun()}
          >
            Continue
          </Button>
        </Hint>
      )}
      {ended && (
        <Button variant="secondary" onClick={() => void copyReport()}>
          {copied ? "Copied" : "Copy report"}
        </Button>
      )}
      {canRetry && progress && progress.failed > retryIds.length && (
        <span className="text-caption text-lol-text">
          The last {retryIds.length} of {progress.failed} failed games (the table keeps the last{" "}
          {MAX_ROWS} rows)
        </span>
      )}
    </div>
  );

  return (
    <div data-surface="operate" className="flex min-h-full w-full flex-col gap-5">
      <ManagerHeader title="Data Downloader" />
      <Panel className="space-y-3">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionTitle n={1}>Source</SectionTitle>
            <DownloadHelp />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Hint text={SMART_HINT}>
              <FilterChip
                active={source === "smart"}
                disabled={optionsLocked}
                onClick={() => pickSource("smart")}
              >
                Smart fill (best source for each game)
              </FilterChip>
            </Hint>
            {SOURCES.map(({ id, hint }) => (
              <Hint key={id} text={hint}>
                <FilterChip
                  active={source === id}
                  disabled={optionsLocked}
                  onClick={() => pickSource(id)}
                >
                  {SOURCE_LABELS[id]}
                </FilterChip>
              </Hint>
            ))}
          </div>
          <p className="text-body text-lol-text">
            {source === "smart" ? SMART_HINT : SOURCES.find(({ id }) => id === source)?.hint}
          </p>
        </div>
      </Panel>

      <Panel className="space-y-4">
        <SectionTitle n={2}>Accounts and range</SectionTitle>
        <div className="flex flex-wrap gap-6">
          <div className="space-y-2">
            <div className="text-label font-semibold uppercase tracking-wider text-lol-text">
              Mode
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MODES.map(({ id, label }) => (
                <Hint
                  key={id}
                  text={modes.includes(id) ? MODE_HINTS[id] : "This source cannot do that"}
                >
                  <FilterChip
                    active={mode === id}
                    disabled={optionsLocked || !modes.includes(id)}
                    onClick={() => setMode(id)}
                  >
                    {label}
                  </FilterChip>
                </Hint>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <div className="text-label font-semibold uppercase tracking-wider text-lol-text">
              Accounts
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {SCOPES.map(({ id, label, hint }) => (
                <Hint key={id} text={hint}>
                  <FilterChip
                    active={scope === id}
                    disabled={optionsLocked}
                    onClick={() => setScope(id)}
                  >
                    {label}
                  </FilterChip>
                </Hint>
              ))}
            </div>
            {scope === "picked" && (
              <div className="flex flex-wrap items-center gap-2">
                <AccountPicker
                  label="Pick accounts…"
                  confirmVerb="Use"
                  disabled={optionsLocked}
                  onConfirm={setPicked}
                />
                <span className="text-caption text-lol-text">
                  {picked?.length
                    ? `${picked.length} ${picked.length === 1 ? "account" : "accounts"} picked`
                    : "No accounts picked yet"}
                </span>
              </div>
            )}
          </div>
        </div>
        <DownloadTargets
          value={targets}
          onChange={setTargets}
          disabled={optionsLocked}
          idsOnly={runSteps.some((step) => step.mode === "new")}
        />
      </Panel>

      <Panel className="space-y-4">
        <SectionTitle n={3}>Plan and start</SectionTitle>
        <DownloadSteps
          steps={steps}
          smartSteps={source === "smart" ? runSteps : null}
          next={{ source: source === "smart" ? "sgp-bulk" : source, mode }}
          disabled={optionsLocked}
          onChange={setSteps}
        />
        {linkNote && <p className="text-caption text-warning">{linkNote}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Hint
            text={
              noPick
                ? "Pick the accounts first"
                : "See the checks and what a run would download; nothing is downloaded"
            }
          >
            <Button
              variant="secondary"
              disabled={optionsLocked || targetsError !== null || noPick}
              onClick={() => void checkAndPlan()}
            >
              Check and plan
            </Button>
          </Hint>
          <Hint
            text={
              noPick
                ? "Pick the accounts first"
                : "Check the client and the sources, offer a backup, then download"
            }
          >
            <Button
              disabled={
                optionsLocked || state === null || !ready || targetsError !== null || noPick
              }
              onClick={() => void launch(options)}
            >
              {starting ? "Checking…" : "Start"}
            </Button>
          </Hint>
          {(source === "smart" || steps.length > 0) && (
            <span className="text-caption text-lol-text">
              Runs the {runSteps.length === 1 ? "step" : `${runSteps.length} steps`} listed above
            </span>
          )}
          {message && <span className="text-body text-lol-loss-text">{message}</span>}
        </div>
      </Panel>

      <DownloadCheck result={check} loading={checking} loadingText={checkingText} />

      <SectionTitle n={4}>Results</SectionTitle>
      {failed ? (
        <ReadError
          text={`Could not load the download state: ${failed}`}
          onRetry={
            loadError
              ? () => {
                  setLoadError(null);
                  setAttempt((n) => n + 1);
                }
              : undefined
          }
        />
      ) : state === null || !ready ? (
        <TransferProgress label="Loading" percent={null} />
      ) : (
        <>
          {/* Shown from the first run: an empty panel here hung between the sections */}
          {job && (
            <JobPanel
              job={job}
              now={now}
              extra={progress && <DownloadExtras progress={progress} now={now} />}
            />
          )}
          {state.verify && !active && <VerifyPanel verify={state.verify} />}
          <RowsPanel rows={state.rows} retry={retry} />
          <JobLogView logs={downloadLogs} />
        </>
      )}
      {/* Reference, not a setting: what each source can fetch */}
      <SourceCapabilities />
    </div>
  );
}
