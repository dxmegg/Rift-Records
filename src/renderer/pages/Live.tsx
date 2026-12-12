import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { LiveFull } from "../../shared/api";
import {
  isArenaQueue,
  isAugmentQueue,
  QUEUE_ID_MAYHEM_CUSTOM,
  QUEUE_LABELS,
} from "../../shared/queues";
import { FilterChip } from "../components/FilterChip";
import { ClientStatePanel } from "../components/live/ClientState";
import { LiveData } from "../components/live/LiveData";
import { LiveEvents } from "../components/live/LiveEvents";
import { LiveLastGame } from "../components/live/LiveLastGame";
import { LiveMe, LiveMeSummary } from "../components/live/LiveMe";
import { LivePulse } from "../components/live/LivePulse";
import { LiveScouting } from "../components/live/LiveScouting";
import { LiveTeamStrip, LiveTeamTable } from "../components/live/LiveTeams";
import { LiveTrends } from "../components/live/LiveTrends";
import { Panel } from "../components/Panel";
import { Button } from "../components/ui/button";
import { useDevMode } from "../hooks/useDevMode";
import { useLiveFull } from "../hooks/useLiveFull";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { useLiveGame } from "../hooks/useLiveGame";
import { useSavedLiveMatch } from "../hooks/useSavedLiveMatch";
import { fmtClock, mapLabel, modeLabel, summarizeTeams } from "../lib/live";

const PHASE_LABEL: Record<string, string> = {
  None: "In client",
  Lobby: "In lobby",
  Matchmaking: "In queue",
  ReadyCheck: "Match found",
  ChampSelect: "Champion select",
  GameStart: "Waiting for match data",
  InProgress: "Waiting for match data",
  Reconnect: "Reconnecting",
};

// A closed section stays mounted once opened, so its filters survive, but skips the re-render of every
// sample
const FoldBody = memo(
  ({ children }: { open: boolean; children: ReactNode }) => children,
  (previous, next) => !previous.open && !next.open,
);

// Secondary detail: built on first opening, then kept so its filters survive being switched off
function Sections({
  sections,
}: {
  sections: Array<{ name: string; body: (open: boolean) => ReactNode }>;
}) {
  const [open, setOpen] = useState<string[]>([]);
  const [seen, setSeen] = useState<string[]>([]);
  const toggle = (name: string) => {
    setOpen((now) => (now.includes(name) ? now.filter((n) => n !== name) : [...now, name]));
    setSeen((now) => (now.includes(name) ? now : [...now, name]));
  };
  return (
    <>
      <div className="flex flex-wrap gap-2" role="group" aria-label="More details">
        {sections.map(({ name }) => (
          <FilterChip key={name} active={open.includes(name)} onClick={() => toggle(name)}>
            {name}
          </FilterChip>
        ))}
      </div>
      {sections
        .filter(({ name }) => seen.includes(name))
        .map(({ name, body }) => (
          <div key={name} hidden={!open.includes(name)} className="space-y-4">
            <FoldBody open={open.includes(name)}>{body(open.includes(name))}</FoldBody>
          </div>
        ))}
    </>
  );
}

function GameClock({
  snapshot,
  running,
  fixed,
}: {
  snapshot: LiveFull;
  running: boolean;
  fixed: boolean;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [running]);
  const elapsed = fixed ? 0 : Math.min(2.5, Math.max(0, now - snapshot.fetchedAt) / 1000);
  return <time>{fmtClock((snapshot.game?.timeSec ?? 0) + elapsed)}</time>;
}

export default function Live() {
  const [paused, setPaused] = useState(false);
  const [demo, setDemo] = useState(false);
  const [devMode] = useDevMode();
  const live = useLiveFull({ paused, demo });
  const { snapshot, status, history, peaks, generation } = live;
  const game = snapshot?.game;
  const { session } = useLiveGame(false, !demo && !snapshot && status !== "ended");
  const phase = live.phase ?? session?.phase;
  const client = useLcuStatus();
  const clientText =
    client === "disconnected"
      ? "League client disconnected"
      : client === "connecting"
        ? "Connecting to League"
        : "Waiting for a game";
  const ended = status === "ended";
  const saved = useSavedLiveMatch(ended ? live.gameId : null);
  const viewKey = demo ? "demo" : generation;
  useEffect(() => setPaused(false), [generation]);
  const teams = useMemo(() => (snapshot ? summarizeTeams(snapshot) : []), [snapshot]);
  const me = snapshot?.players.find((p) => p.isMe);
  const ally = teams.find((team) => team.team && team.team === me?.team);
  const twoSides =
    teams.length === 2 &&
    teams.every((team) => team.team === "ORDER" || team.team === "CHAOS") &&
    game?.mode !== "CHERRY" &&
    !isArenaQueue(game?.queueId);
  const enemy = twoSides && ally ? teams.find((team) => team !== ally) : undefined;
  const scoreTeams =
    ally && enemy
      ? [ally, enemy]
      : twoSides
        ? [teams.find((team) => team.team === "ORDER"), teams.find((team) => team.team === "CHAOS")]
        : [];
  const relativeTeam = ally && enemy ? ally.team : "";
  const orderedTeams = ally && enemy ? [ally, enemy] : teams;
  const statusText = demo
    ? "Demo sample"
    : ended
      ? "Match ended"
      : status === "reconnecting"
        ? "Reconnecting"
        : status === "paused" || (paused && snapshot)
          ? "Updates paused"
          : status === "live"
            ? "Live"
            : phase
              ? (PHASE_LABEL[phase] ?? phase)
              : clientText;
  const queue = game?.queueId;
  const mode = game
    ? ((queue != null ? QUEUE_LABELS[queue] : undefined) ?? modeLabel(game.mode))
    : null;
  const augmentsUnconfirmed =
    isAugmentQueue(queue) ||
    queue === QUEUE_ID_MAYHEM_CUSTOM ||
    game?.mode.startsWith("KIWI") ||
    game?.mode === "CHERRY";

  return (
    <div className="@container mx-auto flex w-full max-w-[2200px] min-w-0 flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-b border-lol-border pb-4">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <div className="space-y-1">
            <h1 className="font-display text-headline font-bold text-lol-text-bright">Live Game</h1>
            {game && (
              <p className="text-body text-lol-text">
                {mode} · {mapLabel(game.mapNumber, game.mapName)}
                {game.mapTerrain && game.mapTerrain !== "Default" ? ` · ${game.mapTerrain}` : ""}
              </p>
            )}
          </div>
          {snapshot && (
            <dl className="flex flex-wrap gap-x-7 gap-y-2 border-l border-lol-border pl-5">
              <div>
                <dt className="text-caption text-lol-text">Game time</dt>
                <dd className="font-display text-headline font-bold tabular-nums text-lol-text-bright">
                  <GameClock
                    snapshot={snapshot}
                    running={status === "live" && !demo && !paused}
                    fixed={demo || ended}
                  />
                </dd>
              </div>
              {scoreTeams.length === 2 && (
                <div>
                  <dt className="text-caption text-lol-text">
                    {ally ? "Kills · Your team–Enemy" : "Kills · Blue–Red"}
                  </dt>
                  <dd className="font-display text-headline font-bold tabular-nums text-lol-text-bright">
                    {scoreTeams[0]?.kills ?? "—"}–{scoreTeams[1]?.kills ?? "—"}
                  </dd>
                </div>
              )}
            </dl>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="text-body font-medium text-lol-text-bright" role="status">
            {statusText}
            {snapshot && !demo && (
              <div className="text-caption font-normal text-lol-text">
                Sample {new Date(snapshot.fetchedAt).toLocaleTimeString()}
              </div>
            )}
          </div>
          {snapshot && !demo && !ended && (
            <Button variant="outline" size="sm" onClick={() => setPaused(!paused)}>
              {paused ? "Resume updates" : "Pause updates"}
            </Button>
          )}
          {devMode && (
            <Button variant="outline" size="sm" onClick={() => setDemo(!demo)}>
              {demo ? "Exit sample data" : "Sample data"}
            </Button>
          )}
        </div>
      </header>

      {live.failed && (
        <Panel variant="tile">
          <p className="text-body text-lol-text" role="alert">
            Could not read the game data. Trying again every few seconds.
          </p>
        </Panel>
      )}

      {ended && (
        <Panel variant="tile">
          {saved === "saved" && live.gameId !== null ? (
            <Button size="sm" asChild>
              <Link to={`/match/${live.gameId}`}>Open match details</Link>
            </Button>
          ) : (
            <p className="text-body text-lol-text" role="status">
              {live.gameId === null
                ? "Match ID unavailable."
                : saved === "late"
                  ? "Match details are temporarily unavailable. The link will appear when the match is saved."
                  : "Waiting for match details"}
            </p>
          )}
        </Panel>
      )}

      {!snapshot || !game ? (
        <>
          {/* After a match its stats come first; a champion select matters more than the last game */}
          <div
            className={`flex gap-4 ${session?.phase === "ChampSelect" ? "flex-col" : "flex-col-reverse"}`}
          >
            {session ? (
              <ClientStatePanel session={session} />
            ) : (
              !ended && (
                <Panel variant="tile">
                  <p className="text-body text-lol-text">
                    {phase === "InProgress" || phase === "GameStart"
                      ? "Waiting for match data."
                      : client === "disconnected"
                        ? "The League client is not connected. Start League and Rift Records connects on its own."
                        : client === "connecting"
                          ? "Connecting to the League client."
                          : "The League client is ready. Match data appears when a game starts."}
                  </p>
                </Panel>
              )
            )}
            {(!ended || saved === "saved") && <LiveLastGame />}
          </div>
        </>
      ) : (
        // Keyed by game, so sections opened in the last one start closed again. Your stats stay in
        // their own column, so nothing about you is below the teams
        <div
          key={viewKey}
          className="grid items-start gap-3 @min-[1000px]:grid-cols-[400px_minmax(0,1fr)] @min-[1500px]:grid-cols-[500px_minmax(0,1fr)] @min-[2000px]:grid-cols-[540px_minmax(0,1fr)]"
        >
          <div className="@container flex min-w-0 flex-col gap-3">
            <LiveMeSummary
              me={snapshot.me}
              player={me}
              clockSec={game.timeSec}
              teamKills={ally?.kills ?? null}
            />
            {snapshot.me && (
              <LiveMe
                me={snapshot.me}
                player={me}
                clockSec={game.timeSec}
                peaks={peaks}
                gameId={game.gameId}
                queueId={game.queueId}
                vision={game.mapNumber === 11}
              />
            )}
            {augmentsUnconfirmed && (
              <p className="text-body text-lol-text">
                Live augment selections are unconfirmed for this mode.
              </p>
            )}
          </div>
          <div className="@container flex min-w-0 flex-col gap-3">
            {ally && enemy && (
              <LiveTeamStrip
                ally={ally}
                enemy={enemy}
                map={game.mapNumber}
                eventsReported={snapshot.eventsAvailable ?? snapshot.events.length > 0}
              />
            )}
            <div className="grid gap-3 @min-[1150px]:grid-cols-2">
              {orderedTeams.map((team) => (
                <LiveTeamTable
                  key={team.team}
                  team={team}
                  ally={relativeTeam ? team === ally : null}
                  clockSec={game.timeSec}
                  vision={game.mapNumber === 11}
                />
              ))}
            </div>
            {!teams.length && <Panel variant="tile">Waiting for the player list.</Panel>}
            <div className="grid gap-3 @min-[1060px]:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
              <div className="min-w-0 *:h-full">
                {relativeTeam === "ORDER" || relativeTeam === "CHAOS" ? (
                  <LiveTrends history={history} allyTeam={relativeTeam} />
                ) : (
                  <Panel variant="tile">
                    Team comparison charts become available when both sides and your team are
                    identified.
                  </Panel>
                )}
              </div>
              <div className="min-w-0 *:h-full [&>*>*]:h-full">
                <LivePulse
                  events={snapshot.events}
                  eventsAvailable={snapshot.eventsAvailable}
                  players={snapshot.players}
                  allyTeam={relativeTeam}
                  clockSec={game.timeSec}
                  finished={ended}
                />
              </div>
            </div>
            <Sections
              sections={[
                {
                  name: "Event feed",
                  body: () => (
                    <LiveEvents
                      events={snapshot.events}
                      eventsAvailable={snapshot.eventsAvailable}
                      players={snapshot.players}
                      allyTeam={relativeTeam}
                    />
                  ),
                },
                {
                  name: "Scouting",
                  body: (open) => (
                    <LiveScouting
                      players={snapshot.players}
                      allyTeam={relativeTeam}
                      queue={queue ?? undefined}
                      active={open}
                      demo={demo}
                    />
                  ),
                },
                ...(devMode
                  ? [
                      {
                        name: "Raw data",
                        body: (open: boolean) => (
                          <LiveData snapshot={snapshot} active={open} demo={demo} />
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </div>
      )}
    </div>
  );
}
