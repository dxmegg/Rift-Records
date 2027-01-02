import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { GameInspection, RepairRunResult } from "../../../shared/api";
import { isActive } from "../../../shared/jobs";
import { EmptyState } from "../../components/EmptyState";
import ChampionIcon from "../../components/ChampionIcon";
import { JobPanel } from "../../components/jobs/JobPanel";
import { Panel } from "../../components/Panel";
import { ReadError } from "../../components/ReadError";
import { queueLabel } from "../../components/QueueSelect";
import { TransferProgress } from "../../components/TransferProgress";
import { Button, INPUT_CLASS } from "../../components/settings/parts";
import { useJobs } from "../../hooks/useJobs";
import { useChampionData } from "../../hooks/useChampions";
import { useIpc } from "../../hooks/useIpc";
import { uniqueGames } from "../../lib/matchSessions";
import { formatDuration, formatFullDate, formatNumber, formatTimeAgo } from "../../lib/format";
import { DOWNLOADER_PATH, downloaderLink } from "../../lib/downloaderLink";
import { ManagerHeader } from "./Header";
import { VerifyPanel } from "./DownloadVerify";
import { inspectorPath } from "./Scanner";
import { tableBrowserPath } from "./TableBrowser";

// Database Manager: everything stored about one game and how it fares in each scanner check.
// Writes only through its buttons: Rebuild and Delete ask about a backup first.

const STATE: Record<
  GameInspection["checks"][number]["state"],
  { label: string; className: string }
> = {
  ok: { label: "OK", className: "text-lol-win" },
  missing: { label: "Found", className: "text-lol-loss-text" },
  "n/a": { label: "Not expected", className: "text-fg-subtle" },
};

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 text-body">
      <span className="shrink-0 text-lol-text">{label}</span>
      <span className="min-w-0 break-all text-right font-mono tabular-nums text-lol-text-bright">
        {value}
      </span>
    </div>
  );
}

// The stored game's JSON, read only when opened; player ids come as "Player N" from the main process
function StoredData({ gameId }: { gameId: number }) {
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState<{ json: string; bytes: number } | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    if (!open || raw !== undefined || error !== null) return;
    let mounted = true;
    window.api
      .inspectorRaw(gameId)
      .then((result) => {
        if (mounted) setRaw(result);
      })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      mounted = false;
    };
  }, [open, raw, error, gameId]);
  const copy = async (text: string) => {
    try {
      await window.api.copyText(text);
      setCopied("Copied.");
    } catch (err: unknown) {
      setCopied(`Could not copy: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  return (
    <Panel className="space-y-2">
      <button
        type="button"
        className="font-display text-title font-bold text-lol-text-bright"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Stored data ▾" : "Show stored data ▸"}
      </button>
      {open &&
        (error ? (
          <ReadError
            text={`Could not read the stored data: ${error}`}
            onRetry={() => setError(null)}
          />
        ) : raw === undefined ? (
          <EmptyState text="Reading the stored game…" />
        ) : raw === null ? (
          <EmptyState text="Only rows are stored for this game, no stored game data." />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-lol-text">
              <span>
                {formatNumber(Math.ceil(raw.bytes / 1024))} KB as shown · player ids replaced with
                Player N
              </span>
              <span className="flex items-center gap-2">
                {copied && <span>{copied}</span>}
                <Button variant="subtle" onClick={() => void copy(raw.json)}>
                  Copy
                </Button>
              </span>
            </div>
            <pre className="max-h-[480px] overflow-auto rounded-tile border border-white/[0.06] bg-white/[0.02] p-3 font-mono text-caption text-lol-text-bright">
              {raw.json}
            </pre>
          </>
        ))}
    </Panel>
  );
}

// Nothing picked yet: the newest saved games, so no ID has to be typed
function RecentGames({ onOpen }: { onOpen: (id: number) => void }) {
  const champData = useChampionData();
  const { data, loading, error, refetch } = useIpc(
    () => window.api.getHomeMatchList("all", undefined, 30),
    [],
  );
  const games = uniqueGames(data?.matches ?? []);
  if (error && !data)
    return <ReadError text="Could not read the recent games." onRetry={refetch} />;
  if (games.length === 0)
    return (
      <EmptyState
        variant="roomy"
        text={loading ? "Loading recent games…" : "No saved games yet. Enter a game ID above."}
      />
    );
  return (
    <Panel>
      <h2 className="mb-2 font-display text-title font-bold text-lol-text-bright">Recent games</h2>
      <div data-surface="operate" className="grid gap-x-4 lg:grid-cols-2">
        {games.map((g) => (
          <button
            key={g.game_id}
            type="button"
            onClick={() => onOpen(g.game_id)}
            className="flex items-center gap-3 border-t border-white/[0.05] px-2 py-2 text-left text-body hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender"
          >
            <ChampionIcon championId={g.champion_id} size={32} className="rounded-tile" />
            <span
              className={`w-16 shrink-0 font-bold ${g.is_remake ? "text-lol-text" : g.win ? "text-lol-win" : "text-lol-loss-text"}`}
            >
              {g.is_remake ? "Remake" : g.win ? "Win" : "Loss"}
            </span>
            <span className="line-clamp-2 min-w-0 flex-1 text-lol-text-bright">
              {champData[g.champion_id]?.name} · {queueLabel(g.queue_id)}
            </span>
            <span className="shrink-0 text-caption text-lol-text">
              {formatTimeAgo(g.game_creation)}
            </span>
            <span className="shrink-0 font-mono text-caption tabular-nums text-lol-text">
              {g.game_id}
            </span>
          </button>
        ))}
      </div>
    </Panel>
  );
}

// Keyed by id, so one game's rebuild, delete and error notes never carry over to the next
export default function GameInspector() {
  const { gameId } = useParams();
  return <Inspector key={gameId ?? ""} />;
}

function Inspector() {
  const { gameId: param } = useParams();
  return <GameDetails key={param} param={param} />;
}

function GameDetails({ param }: { param: string | undefined }) {
  const navigate = useNavigate();
  const gameId = param && /^\d+$/.test(param) ? Number(param) : null;
  const [input, setInput] = useState(param ?? "");
  // undefined while loading; null when no such game is stored
  const [game, setGame] = useState<GameInspection | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  // Bumped after a rebuild, so the rows and checks are read again
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [rebuilt, setRebuilt] = useState<RepairRunResult | null>(null);
  const [deleted, setDeleted] = useState<Record<string, number> | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { jobs, now } = useJobs();
  const repairJob = useMemo(
    () => jobs.filter((job) => job.kind === "repair").at(-1) ?? null,
    [jobs],
  );

  useEffect(() => {
    if (gameId === null) return;
    let mounted = true;
    setGame(undefined);
    setError(null);
    window.api
      .inspectGame(gameId)
      .then((result) => {
        if (mounted) setGame(result);
      })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      mounted = false;
    };
  }, [gameId, reload]);

  const rebuild = async (id: number) => {
    setBusy(true);
    setActionError(null);
    setRebuilt(null);
    try {
      const result = await window.api.runRepair([], id);
      if (result.ok) {
        setRebuilt(result);
        setReload((n) => n + 1);
      } else if (result.reason !== "cancelled") {
        setActionError(result.message);
      }
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: number) => {
    setBusy(true);
    setActionError(null);
    try {
      const result = await window.api.deleteGame(id);
      if (result.ok) setDeleted(result.tables);
      else if (result.reason !== "cancelled") setActionError(result.message);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const open = () => {
    const id = input.trim();
    if (/^\d+$/.test(id)) navigate(inspectorPath(Number(id)));
  };

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <ManagerHeader title="Game Inspector" />
      <Panel className="flex flex-wrap items-center gap-2">
        <input
          className={`${INPUT_CLASS} w-56`}
          value={input}
          placeholder="Game ID, e.g. 4035171695"
          inputMode="numeric"
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") open();
          }}
        />
        <Button disabled={!/^\d+$/.test(input.trim())} onClick={open}>
          Inspect
        </Button>
        <span className="text-caption text-lol-text">
          What is stored for one game, table by table, and each scanner check for it.
        </span>
      </Panel>

      {repairJob && isActive(repairJob) && <JobPanel job={repairJob} now={now} />}
      {actionError && <EmptyState text={actionError} className="text-lol-loss-text" />}

      {gameId === null ? (
        <RecentGames onOpen={(id) => navigate(inspectorPath(id))} />
      ) : error ? (
        <ReadError
          text={`Could not read the game: ${error}`}
          onRetry={() => setReload((n) => n + 1)}
        />
      ) : deleted ? (
        <EmptyState
          variant="roomy"
          text={`Deleted: ${Object.entries(deleted)
            .map(([name, n]) => `${name} ${n}`)
            .join(", ")}. The game stays on the skipped list, so a sync will not bring it back.`}
        />
      ) : game === undefined ? (
        <TransferProgress label="Reading the game" percent={null} />
      ) : game === null ? (
        <EmptyState variant="roomy" text={`No stored game has the ID ${gameId}.`} />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-4">
            <Panel className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-title font-bold text-lol-text-bright">Game</h2>
                <span className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    variant="subtle"
                    className="h-7"
                    title="Opens the downloader with this game (SGP single, refresh); you start it there"
                    onClick={() =>
                      void navigate(
                        DOWNLOADER_PATH,
                        downloaderLink([game.gameId], "the game inspector"),
                      )
                    }
                  >
                    Download again
                  </Button>
                  <Button
                    variant="subtle"
                    className="h-7"
                    disabled={busy || game.rawBytes === null}
                    title={
                      game.rawBytes === null
                        ? "No stored game data to rebuild from: download it again"
                        : "Rebuilds teams, players, timeline and scores from the stored data; asks about a backup first"
                    }
                    onClick={() => void rebuild(game.gameId)}
                  >
                    Rebuild from stored data
                  </Button>
                  <Button
                    variant="destructive"
                    className="h-7"
                    disabled={busy}
                    title="Shows what would be removed, then asks about a backup"
                    onClick={() => void remove(game.gameId)}
                  >
                    Delete game
                  </Button>
                  <Link
                    to={`/match/${game.gameId}`}
                    className="text-caption text-lol-text hover:text-lol-text-bright"
                  >
                    Open match →
                  </Link>
                </span>
              </div>
              <Fact label="ID" value={String(game.gameId)} />
              <Fact label="Queue" value={`${queueLabel(game.queueId)} (${game.queueId})`} />
              <Fact label="Played" value={formatFullDate(game.createdAt)} />
              <Fact
                label="Length"
                value={
                  game.remake
                    ? `${formatDuration(game.durationSec)} · remake`
                    : formatDuration(game.durationSec)
                }
              />
              <Fact label="Version" value={game.version || "–"} />
              <Fact label="Came from" value={game.source} />
              <Fact label="Account" value={game.account ?? "–"} />
              <Fact
                label="Raw game"
                value={
                  game.rawBytes === null
                    ? "not stored"
                    : `${formatNumber(Math.ceil(game.rawBytes / 1024))} KB`
                }
              />
            </Panel>
            <Panel className="space-y-2">
              <h2 className="font-display text-title font-bold text-lol-text-bright">
                Stored rows
              </h2>
              {game.tables.map((table) => (
                <div
                  key={table.name}
                  className={`flex justify-between gap-3 text-body ${table.rows === 0 ? "text-fg-subtle" : "text-lol-text-bright"}`}
                >
                  {table.rows > 0 && gameId !== null ? (
                    <Link
                      to={tableBrowserPath(table.name, gameId)}
                      className="min-w-0 break-all font-mono text-caption hover:text-lol-crimson-bright hover:underline"
                      title={`Open ${table.name} in the table browser, this game only`}
                    >
                      {table.name}
                    </Link>
                  ) : (
                    <span className="min-w-0 break-all font-mono text-caption">{table.name}</span>
                  )}
                  <span className="shrink-0 font-mono tabular-nums">
                    {formatNumber(table.rows)}
                  </span>
                </div>
              ))}
            </Panel>
          </div>
          <Panel className="space-y-2">
            <h2 className="font-display text-title font-bold text-lol-text-bright">Checks</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-body">
                <thead className="text-label uppercase tracking-wider text-lol-text">
                  <tr>
                    <th className="px-2 py-1.5 font-semibold">Check</th>
                    <th className="px-2 py-1.5 font-semibold">Result</th>
                    <th className="px-2 py-1.5 font-semibold">What it means</th>
                  </tr>
                </thead>
                <tbody>
                  {game.checks.map((check) => (
                    <tr key={check.id} className="border-t border-white/[0.05] align-top">
                      <td className="whitespace-nowrap px-2 py-2 font-semibold text-lol-text-bright">
                        {check.label}
                      </td>
                      <td
                        className={`whitespace-nowrap px-2 py-2 font-semibold ${STATE[check.state].className}`}
                      >
                        {STATE[check.state].label}
                      </td>
                      <td className="px-2 py-2 text-lol-text">
                        {check.text}
                        {check.state === "missing" && (
                          <div className="mt-1 text-lol-text-bright">
                            How to fix: {check.fix ? `${check.fix}.` : "nothing can bring it back."}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          {rebuilt?.ok && rebuilt.verify && (
            <div className="xl:col-span-2">
              <VerifyPanel verify={rebuilt.verify} />
            </div>
          )}
          <div className="xl:col-span-2">
            <StoredData gameId={game.gameId} />
          </div>
        </div>
      )}
    </div>
  );
}
