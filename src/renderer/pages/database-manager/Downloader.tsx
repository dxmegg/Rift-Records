import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  MAX_ROWS,
  MODE_LABELS,
  RIOT_SHARE,
  SOURCE_LABELS,
  SOURCE_MODES,
  NO_TARGETS,
  downloadSpeed,
  failedGameIds,
  isRiotSource,
  preflightBlocks,
  pushCapped,
  riotGamesPerMinute,
  buildReport,
  targetsFilter,
  type AccountScope,
  type DataDownloadOptions,
  type DataDownloadProgress,
  type DataDownloadRow,
  type DataDownloadState,
  type DataMode,
  type DataSource,
  type RiotPacing,
  type RowResult,
  type TargetsInput,
} from "../../../shared/data-download";
import { RIOT_LIMITS, scaleLimits } from "../../../shared/rate-limit";
import { smartFillSteps } from "../../../shared/source-capabilities";
import { EmptyState } from "../../components/EmptyState";
import { FilterChip } from "../../components/FilterChip";
import { Panel } from "../../components/Panel";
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
import { VerifyPanel } from "./DownloadVerify";
import { SourceCapabilities } from "./SourceCapabilities";
import { Button, formatDuration } from "../../components/settings/parts";

// Database Manager: every way the app can download match data, one at a time, run as a job of
// the engine, with what each run did

// Smart fill is a ready list of steps, picked like a source
type SourceChoice = DataSource | "smart";

const SMART_TEXT =
  "Fills gaps with the best source for each game: SGP bulk for games on the service's list, SGP single for the rest, Match-V5 when the service fails, then the client's timeline. Check and plan shows the split first.";

const SOURCES: Array<{ id: DataSource; text: string }> = [
  {
    id: "sgp-bulk",
    text: "Match history service, 50 games per request from the account's list (last 1000 games). Challenges, pings and the whole timeline.",
  },
  {
    id: "sgp-single",
    text: "Match history service, one game per request. Same data as bulk, slower; also reaches games the list no longer shows when the service still has them.",
  },
  {
    id: "lcu-details",
    text: "League client: games of the account that are not stored yet (ids from the history service list). Needs the client running.",
  },
  {
    id: "lcu-timeline",
    text: "League client: timeline of stored games that have none. Has no skill order for Mayhem. Needs the client running.",
  },
  {
    id: "match-v5",
    text: "Riot API through the proxy. No Mayhem. Paced at 80% of the key's limits.",
  },
  {
    id: "match-v5-ids",
    text: "Riot API: walks the account's whole Match-V5 id list (not only the last 1000) and stores the games missing here. No Mayhem.",
  },
];

const MODES = (["missing", "refresh", "new"] as const).map((id) => ({
  id,
  label: MODE_LABELS[id],
}));

const SCOPES: Array<{ id: AccountScope; label: string }> = [
  { id: "current", label: "This account" },
  { id: "picked", label: "Picked accounts" },
  { id: "all", label: "All saved accounts" },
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
  failed: "text-lol-loss",
};

const clock = (at: number) => new Date(at).toLocaleTimeString();

const RIOT_PACE = scaleLimits(RIOT_LIMITS, RIOT_SHARE);

// How long a Riot run takes: past its first moments it waits on the limits, not on the network
function riotPaceText(mode: DataMode): string {
  const perMinute = riotGamesPerMinute(RIOT_PACE, mode);
  const take = (games: number) => formatDuration((games / perMinute) * 60_000);
  return (
    `At the paced Riot limit: about ${Math.round(perMinute)} games a minute, so 100 games take ` +
    `about ${take(100)} and 1000 games about ${take(1000)}.`
  );
}

// What only a download has: its speed and, for the Riot API, the rate windows
function DownloadExtras({ progress, now }: { progress: DataDownloadProgress; now: number }) {
  const mbPerSecond = downloadSpeed(progress, now);
  return (
    <div className="space-y-4 border-t border-white/[0.06] pt-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        <Counter label="MB / s" value={mbPerSecond.toFixed(2)} />
      </div>
      <p className="text-[11.5px] text-lol-text">
        MB/s counts the bulk requests and the Riot API; single-game SGP and League client requests
        are not measured. Total grows as each account is listed.
      </p>
      {progress.riot && <RiotLimits pacing={progress.riot} now={now} />}
    </div>
  );
}

function RiotLimits({ pacing, now }: { pacing: RiotPacing; now: number }) {
  const pause =
    pacing.pausedUntil === null ? 0 : Math.max(0, Math.ceil((pacing.pausedUntil - now) / 1000));
  return (
    <div className="space-y-3">
      <h2 className="font-display text-[16px] font-bold text-lol-text-bright">Riot API limits</h2>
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
        <p className="text-[12.5px] text-lol-gold">Riot answered 429: paused for {pause}s more.</p>
      )}
      <p className="text-[11.5px] text-lol-text">{pacing.limitSource}</p>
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
        <h2 className="font-display text-[16px] font-bold text-lol-text-bright">What came in</h2>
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
          <table className="w-full min-w-[760px] text-left text-[12.5px]">
            <thead className="sticky top-0 bg-lol-card text-[11px] uppercase tracking-wider text-lol-text">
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
            <tbody className="tabular-nums text-lol-text-bright">
              {shown.map((row, index) => (
                <tr
                  key={`${row.at}-${row.gameId}-${index}`}
                  className="border-t border-white/[0.05]"
                >
                  <td className="whitespace-nowrap px-2 py-1">{clock(row.at)}</td>
                  <td className="px-2 py-1">{row.gameId}</td>
                  <td className="max-w-[140px] truncate px-2 py-1" title={queueTitle(row.queueId)}>
                    {queueTitle(row.queueId)}
                  </td>
                  <td className="max-w-[150px] truncate px-2 py-1" title={row.account}>
                    {row.account}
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
      <p className="text-[11.5px] text-lol-text">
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
  const [source, setSource] = useState<SourceChoice>("sgp-bulk");
  const [mode, setMode] = useState<DataMode>("missing");
  const [scope, setScope] = useState<AccountScope>("current");
  const [message, setMessage] = useState<string | null>(null);
  const [targets, setTargets] = useState<TargetsInput>(NO_TARGETS);
  // The accounts last picked, so Check and plan can follow a picked start
  const [picked, setPicked] = useState<string[] | null>(null);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkingText, setCheckingText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // From a click on Start until the backup question or a refusal: the checks take up to 10 s
  const [starting, setStarting] = useState(false);
  const downloads = useMemo(() => jobs.filter((job) => job.kind === "download"), [jobs]);
  const job = downloads.at(-1) ?? null;
  const active = job !== null && isActive(job);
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
  }, []);

  const modes: readonly DataMode[] = source === "smart" ? ["missing"] : SOURCE_MODES[source];
  const pickSource = (next: SourceChoice) => {
    setSource(next);
    const allowed = next === "smart" ? ["missing"] : SOURCE_MODES[next];
    if (!allowed.includes(mode)) setMode(next === "smart" ? "missing" : SOURCE_MODES[next][0]);
  };
  const optionsFor = (puuids: string[] | undefined): DataDownloadOptions =>
    source === "smart"
      ? { ...smartFillSteps()[0], steps: smartFillSteps(), scope, puuids, filter }
      : { source, mode, scope, puuids, filter };

  const { filter, error: targetsError } = targetsFilter(targets, mode === "new");

  // A Check panel describes the options it was made for
  useEffect(() => setCheck(null), [source, mode, scope, targets]);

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

  const start = (puuids?: string[]) => {
    if (puuids) setPicked(puuids);
    void launch(optionsFor(puuids));
  };

  const checkAndPlan = async () => {
    const options = optionsFor(scope === "picked" ? (picked ?? []) : undefined);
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
          disabled={!ready || starting}
          onClick={() => void launch({ ...lastOptions, filter: { gameIds: retryIds } })}
        >
          Retry failed ({retryIds.length})
        </Button>
      )}
      {canContinue && (
        <Button
          variant="secondary"
          disabled={!ready || starting}
          title="Go on from the step and account the stopped run stood at"
          onClick={() => void continueRun()}
        >
          Continue
        </Button>
      )}
      {ended && (
        <Button variant="secondary" onClick={() => void copyReport()}>
          {copied ? "Copied" : "Copy report"}
        </Button>
      )}
      {canRetry && progress && progress.failed > retryIds.length && (
        <span className="text-[11.5px] text-lol-text">
          The last {retryIds.length} of {progress.failed} failed games (the table keeps the last{" "}
          {MAX_ROWS} rows)
        </span>
      )}
    </div>
  );

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <ManagerHeader title="Data Downloader" />
      <Panel className="space-y-4">
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-lol-text">
            Source
          </div>
          <div className="flex flex-wrap gap-1.5">
            <FilterChip
              active={source === "smart"}
              disabled={active}
              onClick={() => pickSource("smart")}
            >
              Smart fill (best source for each game)
            </FilterChip>
            {SOURCES.map(({ id }) => (
              <FilterChip
                key={id}
                active={source === id}
                disabled={active}
                onClick={() => pickSource(id)}
              >
                {SOURCE_LABELS[id]}
              </FilterChip>
            ))}
          </div>
          <p className="text-[12.5px] text-lol-text">
            {source === "smart" ? SMART_TEXT : SOURCES.find((entry) => entry.id === source)?.text}
          </p>
        </div>
        <div className="flex flex-wrap gap-6">
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-lol-text">
              Mode
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MODES.map(({ id, label }) => (
                <FilterChip
                  key={id}
                  active={mode === id}
                  disabled={active || !modes.includes(id)}
                  title={modes.includes(id) ? undefined : "This source cannot do that"}
                  onClick={() => setMode(id)}
                >
                  {label}
                </FilterChip>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-lol-text">
              Accounts
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SCOPES.map(({ id, label }) => (
                <FilterChip
                  key={id}
                  active={scope === id}
                  disabled={active}
                  onClick={() => setScope(id)}
                >
                  {label}
                </FilterChip>
              ))}
            </div>
          </div>
        </div>
        <DownloadTargets
          value={targets}
          onChange={setTargets}
          disabled={active}
          idsOnly={mode === "new"}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            disabled={
              checking || starting || targetsError !== null || (scope === "picked" && !picked)
            }
            title={scope === "picked" && !picked ? "Pick the accounts with Start first" : undefined}
            onClick={() => void checkAndPlan()}
          >
            Check and plan
          </Button>
          {scope === "picked" ? (
            <AccountPicker
              disabled={active || starting || targetsError !== null}
              onConfirm={(puuids) => start(puuids)}
            />
          ) : (
            <Button
              disabled={active || starting || state === null || !ready || targetsError !== null}
              onClick={() => start()}
            >
              {starting ? "Checking…" : "Start"}
            </Button>
          )}
          {message && <span className="text-[12.5px] text-lol-loss">{message}</span>}
        </div>
        {source !== "smart" && isRiotSource(source) && (
          <p className="text-[12.5px] text-lol-text-bright">{riotPaceText(mode)}</p>
        )}
        <p className="text-[11.5px] text-lol-text">
          Only accounts signed in to this app. Starting checks the client and the sources, then
          offers a backup first. A game a source answers 404 for is set aside (ignored matches) and
          left out of later gap fills. The match history service and the League client get one
          request at a time, half a second apart. Pause holds the run before the next game or batch.
        </p>
      </Panel>

      <DownloadCheck result={check} loading={checking} loadingText={checkingText} />
      <SourceCapabilities />

      {failed ? (
        <EmptyState variant="roomy" text={`Could not load the download state: ${failed}`} />
      ) : state === null || !ready ? (
        <TransferProgress label="Loading" percent={null} />
      ) : (
        <>
          {job ? (
            <JobPanel
              job={job}
              now={now}
              extra={progress && <DownloadExtras progress={progress} now={now} />}
            />
          ) : (
            <EmptyState variant="roomy" text="Nothing has run yet in this session." />
          )}
          {state.verify && !active && <VerifyPanel verify={state.verify} />}
          <RowsPanel rows={state.rows} retry={retry} />
          <JobLogView logs={downloadLogs} />
        </>
      )}
    </div>
  );
}
