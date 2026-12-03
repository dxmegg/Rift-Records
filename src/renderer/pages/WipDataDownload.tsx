import { useCallback, useEffect, useMemo, useState } from "react";
import {
  MAX_LOGS,
  MAX_ROWS,
  SOURCE_LABELS,
  SOURCE_MODES,
  downloadStats,
  isRiotSource,
  pushCapped,
  type AccountScope,
  type DataDownloadLog,
  type DataDownloadProgress,
  type DataDownloadRow,
  type DataDownloadState,
  type DataMode,
  type DataSource,
  type RiotPacing,
  type RowResult,
} from "../../shared/data-download";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { Panel } from "../components/Panel";
import { queueLabel } from "../components/QueueSelect";
import { TransferProgress } from "../components/TransferProgress";
import { AccountPicker } from "../components/settings/BulkDownload";
import { Button, formatDuration } from "../components/settings/parts";

// Dev hub: every way the app can download match data, one at a time, with what each run did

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

const MODES: Array<{ id: DataMode; label: string }> = [
  { id: "missing", label: "Fill gaps" },
  { id: "refresh", label: "Refresh stored" },
  { id: "new", label: "New games" },
];

const SCOPES: Array<{ id: AccountScope; label: string }> = [
  { id: "current", label: "This account" },
  { id: "picked", label: "Picked accounts" },
  { id: "all", label: "All saved accounts" },
];

const START_ERRORS = {
  "already-running": "A download is already running.",
  unsupported: "This source cannot run in that mode.",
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

const LOG_CLASS = { info: "text-lol-text", warn: "text-lol-gold", error: "text-lol-loss" };

const clock = (at: number) => new Date(at).toLocaleTimeString();

function Counter({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-w-0 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
      <div className="truncate text-[11px] uppercase tracking-wider text-lol-text" title={label}>
        {label}
      </div>
      <div className="truncate text-[16px] font-bold tabular-nums text-lol-text-bright">
        {value}
      </div>
    </div>
  );
}

function ProgressPanel({ progress, now }: { progress: DataDownloadProgress; now: number }) {
  const stats = downloadStats(progress, now);
  const active = progress.endedAt === null;
  const waitSeconds =
    progress.waitUntil === null ? null : Math.max(0, Math.ceil((progress.waitUntil - now) / 1000));
  const label = active
    ? `${SOURCE_LABELS[progress.source]} · ${MODES.find((m) => m.id === progress.mode)?.label}`
    : progress.cancelled
      ? "Stopped"
      : progress.phase === "error"
        ? "Failed"
        : "Finished";
  return (
    <Panel className="space-y-4">
      <TransferProgress
        label={label}
        percent={active ? (progress.phase === "preparing" ? null : stats.percent) : 100}
        detail={waitSeconds !== null ? `Waiting ${waitSeconds}s for the rate limit` : progress.step}
      />
      {progress.error && <EmptyState text={progress.error} className="text-lol-loss" />}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        <Counter label="Saved" value={progress.done} />
        <Counter label="Skipped" value={progress.skipped} />
        <Counter label="Failed" value={progress.failed} />
        <Counter label="Total" value={progress.total} />
        <Counter label="Games / min" value={stats.perMinute.toFixed(1)} />
        <Counter label="MB / s" value={stats.mbPerSecond.toFixed(2)} />
        <Counter label="Elapsed" value={formatDuration(stats.elapsedMs)} />
        <Counter label="Left" value={stats.etaMs === null ? "–" : formatDuration(stats.etaMs)} />
      </div>
      <p className="text-[11.5px] text-lol-text">
        MB/s counts the bulk requests and the Riot API; single-game SGP and League client requests
        are not measured. Total grows as each account is listed.
      </p>
    </Panel>
  );
}

function RiotLimitsPanel({ pacing, now }: { pacing: RiotPacing; now: number }) {
  const pause =
    pacing.pausedUntil === null ? 0 : Math.max(0, Math.ceil((pacing.pausedUntil - now) / 1000));
  return (
    <Panel className="space-y-3">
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
    </Panel>
  );
}

function RowsPanel({ rows }: { rows: DataDownloadRow[] }) {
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

function LogsPanel({ logs }: { logs: DataDownloadLog[] }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async () => {
    const text = logs
      .map((line) => `${new Date(line.at).toISOString()} ${line.level.toUpperCase()} ${line.text}`)
      .join("\n");
    try {
      await window.api.copyText(text);
      setCopied("Copied.");
    } catch (err: unknown) {
      setCopied(`Could not copy: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  return (
    <Panel className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-[16px] font-bold text-lol-text-bright">Log</h2>
        <div className="flex items-center gap-2">
          {copied && <span className="text-[12px] text-lol-text">{copied}</span>}
          <Button variant="subtle" disabled={logs.length === 0} onClick={() => void copy()}>
            Copy
          </Button>
          <Button variant="subtle" onClick={() => void window.api.openLogsFolder()}>
            Open logs folder
          </Button>
        </div>
      </div>
      {logs.length === 0 ? (
        <EmptyState text="Nothing logged yet in this session." />
      ) : (
        <div className="max-h-[300px] overflow-auto font-mono text-[12px]">
          {[...logs].reverse().map((line, index) => (
            <div key={`${line.at}-${index}`} className="flex gap-3 py-0.5">
              <span className="shrink-0 text-lol-text">{clock(line.at)}</span>
              <span className={`w-12 shrink-0 uppercase ${LOG_CLASS[line.level]}`}>
                {line.level}
              </span>
              <span className="min-w-0 break-words text-lol-text-bright">{line.text}</span>
            </div>
          ))}
        </div>
      )}
      <p className="text-[11.5px] text-lol-text">
        Also written to downloads.log in the logs folder, without tokens or player ids.
      </p>
    </Panel>
  );
}

export default function WipDataDownload() {
  const [state, setState] = useState<DataDownloadState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [source, setSource] = useState<DataSource>("sgp-bulk");
  const [mode, setMode] = useState<DataMode>("missing");
  const [scope, setScope] = useState<AccountScope>("current");
  const [message, setMessage] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const progress = state?.progress ?? null;
  const active = progress !== null && progress.endedAt === null;

  useEffect(() => {
    let mounted = true;
    // Updates carry only what is new, so they are buffered until the full state is in
    let pending: DataDownloadState[] = [];
    let loaded = false;
    const apply = (base: DataDownloadState, update: DataDownloadState): DataDownloadState => {
      const rows = [...base.rows];
      const logs = [...base.logs];
      pushCapped(rows, update.rows, MAX_ROWS);
      pushCapped(logs, update.logs, MAX_LOGS);
      return { progress: update.progress, rows, logs };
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
        setState(last ? { ...full, progress: last.progress } : full);
      })
      .catch((err: unknown) => {
        if (mounted) setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      mounted = false;
      off();
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [active]);

  const modes = SOURCE_MODES[source];
  const pickSource = (next: DataSource) => {
    setSource(next);
    if (!SOURCE_MODES[next].includes(mode)) setMode(SOURCE_MODES[next][0]);
  };

  const start = useCallback(
    async (puuids?: string[]) => {
      setMessage(null);
      try {
        const result = await window.api.startDataDownload({ source, mode, scope, puuids });
        if (!result.started && result.reason !== "cancelled") {
          setMessage(START_ERRORS[result.reason]);
        }
      } catch (err: unknown) {
        setMessage(err instanceof Error ? err.message : String(err));
      }
    },
    [source, mode, scope],
  );

  const riotPacing = progress?.riot ?? null;

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <h1 className="font-display text-[28px] font-bold leading-none text-lol-text-bright">
        Experimental data downloading
      </h1>
      <Panel className="space-y-4">
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-lol-text">
            Source
          </div>
          <div className="flex flex-wrap gap-1.5">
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
            {SOURCES.find((entry) => entry.id === source)?.text}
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
        <div className="flex flex-wrap items-center gap-2">
          {scope === "picked" ? (
            <AccountPicker disabled={active} onConfirm={(puuids) => void start(puuids)} />
          ) : (
            <Button disabled={active || state === null} onClick={() => void start()}>
              Start
            </Button>
          )}
          {active && (
            <Button variant="destructive" onClick={() => void window.api.stopDataDownload()}>
              Stop
            </Button>
          )}
          {message && <span className="text-[12.5px] text-lol-loss">{message}</span>}
        </div>
        <p className="text-[11.5px] text-lol-text">
          Only accounts signed in to this app. Starting offers a backup first. A game a source
          answers 404 for is set aside (ignored matches) and left out of later gap fills. The match
          history service and the League client get one request at a time, half a second apart.
        </p>
      </Panel>

      {loadError ? (
        <EmptyState variant="roomy" text={`Could not load the download state: ${loadError}`} />
      ) : state === null ? (
        <TransferProgress label="Loading" percent={null} />
      ) : (
        <>
          {progress ? (
            <ProgressPanel progress={progress} now={now} />
          ) : (
            <EmptyState variant="roomy" text="Nothing has run yet in this session." />
          )}
          {riotPacing && isRiotSource(progress?.source ?? source) && (
            <RiotLimitsPanel pacing={riotPacing} now={now} />
          )}
          <RowsPanel rows={state.rows} />
          <LogsPanel logs={state.logs} />
        </>
      )}
    </div>
  );
}
