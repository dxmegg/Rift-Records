import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { GameInspection } from "../../../shared/api";
import { EmptyState } from "../../components/EmptyState";
import { Panel } from "../../components/Panel";
import { queueLabel } from "../../components/QueueSelect";
import { TransferProgress } from "../../components/TransferProgress";
import { Button, INPUT_CLASS } from "../../components/settings/parts";
import { formatDuration, formatNumber } from "../../lib/format";
import { DOWNLOADER_PATH, downloaderLink } from "../../lib/downloaderLink";
import { ManagerHeader } from "./Header";
import { inspectorPath } from "./Scanner";

// Database Manager: everything stored about one game and how it fares in each scanner check.
// Read-only; refetching and rebuilding come with the repair stage.

const STATE: Record<
  GameInspection["checks"][number]["state"],
  { label: string; className: string }
> = {
  ok: { label: "OK", className: "text-lol-win" },
  missing: { label: "Found", className: "text-lol-loss" },
  "n/a": { label: "Not expected", className: "text-lol-text/60" },
};

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 text-[12.5px]">
      <span className="shrink-0 text-lol-text">{label}</span>
      <span className="min-w-0 break-all text-right tabular-nums text-lol-text-bright">
        {value}
      </span>
    </div>
  );
}

export default function GameInspector() {
  const { gameId: param } = useParams();
  const navigate = useNavigate();
  const gameId = param && /^\d+$/.test(param) ? Number(param) : null;
  const [input, setInput] = useState(param ?? "");
  // undefined while loading; null when no such game is stored
  const [game, setGame] = useState<GameInspection | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInput(param ?? "");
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
  }, [gameId, param]);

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
        <span className="text-[11.5px] text-lol-text">
          What is stored for one game, table by table, and each scanner check for it. Read-only.
        </span>
      </Panel>

      {gameId === null ? (
        <EmptyState variant="roomy" text="Enter a game ID, or open one from the scanner." />
      ) : error ? (
        <EmptyState
          variant="roomy"
          text={`Could not read the game: ${error}`}
          className="text-lol-loss"
        />
      ) : game === undefined ? (
        <TransferProgress label="Reading the game" percent={null} />
      ) : game === null ? (
        <EmptyState variant="roomy" text={`No stored game has the ID ${gameId}.`} />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-4">
            <Panel className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-[16px] font-bold text-lol-text-bright">Game</h2>
                <span className="flex items-center gap-3">
                  <Button
                    variant="subtle"
                    className="h-7"
                    title="Opens the downloader with this game (SGP single, refresh); you start it there"
                    onClick={() => void navigate(DOWNLOADER_PATH, downloaderLink([game.gameId]))}
                  >
                    Download again
                  </Button>
                  <Link
                    to={`/match/${game.gameId}`}
                    className="text-[12px] text-lol-text hover:text-lol-text-bright"
                  >
                    Open match →
                  </Link>
                </span>
              </div>
              <Fact label="ID" value={String(game.gameId)} />
              <Fact label="Queue" value={`${queueLabel(game.queueId)} (${game.queueId})`} />
              <Fact label="Played" value={new Date(game.createdAt).toLocaleString()} />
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
              <h2 className="font-display text-[16px] font-bold text-lol-text-bright">
                Stored rows
              </h2>
              {game.tables.map((table) => (
                <div
                  key={table.name}
                  className={`flex justify-between gap-3 text-[12.5px] ${table.rows === 0 ? "text-lol-text/50" : "text-lol-text-bright"}`}
                >
                  <span className="min-w-0 truncate font-mono text-[11.5px]" title={table.name}>
                    {table.name}
                  </span>
                  <span className="tabular-nums">{formatNumber(table.rows)}</span>
                </div>
              ))}
            </Panel>
          </div>
          <Panel className="space-y-2">
            <h2 className="font-display text-[16px] font-bold text-lol-text-bright">Checks</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[12.5px]">
                <thead className="text-[11px] uppercase tracking-wider text-lol-text">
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
        </div>
      )}
    </div>
  );
}
