import { useEffect, useMemo, useRef, useState } from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { Link } from "react-router-dom";
import type { LiveFull } from "../../shared/api";
import {
  isArenaQueue,
  isAugmentQueue,
  QUEUE_ID_MAYHEM_CUSTOM,
  QUEUE_LABELS,
} from "../../shared/queues";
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
import { Tabs, TabsList, TabsTrigger } from "../components/ui/tabs";
import { useDevMode } from "../hooks/useDevMode";
import { useLiveFull } from "../hooks/useLiveFull";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { useLiveGame } from "../hooks/useLiveGame";
import { useSavedLiveMatch } from "../hooks/useSavedLiveMatch";
import { fmtClock, mapLabel, modeLabel, summarizeTeams } from "../lib/live";

const VIEWS = ["Overview", "Your Champion", "Game Flow", "Scouting", "Data"];
const VIEW_STYLE =
  "space-y-4 outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=inactive]:hidden";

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
  const [selection, setSelection] = useState<{ key: string | number; name: string }>({
    key: 0,
    name: "Overview",
  });
  const view = selection.key === viewKey ? selection.name : "Overview";
  const tabs = useRef<HTMLDivElement>(null);
  const eventFeed = useRef<HTMLElement>(null);
  const setView = (name: string) => setSelection({ key: viewKey, name });
  const goTo = (name: string) => {
    setView(name);
    tabs.current?.querySelector<HTMLButtonElement>(`[role="tab"][data-view="${name}"]`)?.focus();
  };
  const goToEvents = () => {
    setView("Game Flow");
    window.requestAnimationFrame(() => {
      eventFeed.current?.focus({ preventScroll: true });
      eventFeed.current?.scrollIntoView({ block: "start" });
    });
  };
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
    <div className="@container flex min-w-0 flex-col gap-4">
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
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setDemo(!demo);
                setSelection({ key: !demo ? "demo" : generation, name: "Overview" });
              }}
            >
              {demo ? "Exit sample data" : "Sample data"}
            </Button>
          )}
        </div>
      </header>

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
          {!ended && <LiveLastGame />}
          {paused && status === "paused" && (
            <Button variant="outline" size="sm" onClick={() => setPaused(false)}>
              Resume updates
            </Button>
          )}
        </>
      ) : (
        <Tabs ref={tabs} key={viewKey} value={view} onValueChange={setView} activationMode="manual">
          <TabsList
            aria-label="Live Game views"
            className="mb-1 h-auto max-w-full flex-wrap justify-start gap-1 bg-transparent p-0"
          >
            {VIEWS.map((label) => (
              <TabsTrigger
                key={label}
                value={label}
                data-view={label}
                className="h-10 border border-transparent px-4 text-body text-lol-text data-[state=active]:border-lol-border data-[state=active]:bg-card-active data-[state=active]:text-lol-crimson-bright"
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsPrimitive.Content value="Overview" forceMount className={VIEW_STYLE}>
            <LiveMeSummary me={snapshot.me} player={me} onDetails={() => goTo("Your Champion")} />
            {ally && enemy && (
              <LiveTeamStrip
                ally={ally}
                enemy={enemy}
                map={game.mapNumber}
                eventsReported={snapshot.eventsAvailable ?? snapshot.events.length > 0}
              />
            )}
            <div className="grid gap-3 @min-[980px]:grid-cols-2">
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
            <Panel variant="tile">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-section font-semibold text-lol-text-bright">
                  Recent events
                </h2>
                <Button variant="outline" size="sm" onClick={goToEvents}>
                  Open event feed
                </Button>
              </div>
              {snapshot.events.length ? (
                <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-body text-lol-text">
                  {snapshot.events
                    .slice(-3)
                    .reverse()
                    .map((event) => (
                      <li key={event.id}>
                        <span className="mr-2 font-mono">{fmtClock(event.time)}</span>
                        {event.name}
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="text-body text-lol-text">
                  {snapshot.eventsAvailable === false
                    ? "This sample did not include events."
                    : "No events reported yet."}
                </p>
              )}
            </Panel>
          </TabsPrimitive.Content>
          <TabsPrimitive.Content value="Your Champion" forceMount className={VIEW_STYLE}>
            {snapshot.me ? (
              <LiveMe
                me={snapshot.me}
                player={me}
                clockSec={game.timeSec}
                teamKills={ally?.kills ?? null}
                peaks={peaks}
                vision={game.mapNumber === 11}
              />
            ) : (
              <Panel variant="tile">Waiting for active player data.</Panel>
            )}
            {augmentsUnconfirmed && (
              <p className="text-body text-lol-text">
                Live augment selections are unconfirmed for this mode.
              </p>
            )}
          </TabsPrimitive.Content>
          <TabsPrimitive.Content value="Game Flow" forceMount className={VIEW_STYLE}>
            {relativeTeam === "ORDER" || relativeTeam === "CHAOS" ? (
              <LiveTrends history={history} allyTeam={relativeTeam} active={view === "Game Flow"} />
            ) : (
              <Panel variant="tile">
                Team comparison charts become available when both sides and your team are
                identified.
              </Panel>
            )}
            <LivePulse
              events={snapshot.events}
              eventsAvailable={snapshot.eventsAvailable}
              players={snapshot.players}
              allyTeam={relativeTeam}
              clockSec={game.timeSec}
              finished={ended}
            />
            <section ref={eventFeed} tabIndex={-1} aria-label="Event feed">
              <LiveEvents
                events={snapshot.events}
                eventsAvailable={snapshot.eventsAvailable}
                players={snapshot.players}
                allyTeam={relativeTeam}
              />
            </section>
          </TabsPrimitive.Content>
          <TabsPrimitive.Content value="Scouting" forceMount className={VIEW_STYLE}>
            <LiveScouting
              players={snapshot.players}
              allyTeam={relativeTeam}
              queue={queue ?? undefined}
              active={view === "Scouting"}
              demo={demo}
            />
          </TabsPrimitive.Content>
          <TabsPrimitive.Content value="Data" forceMount className={VIEW_STYLE}>
            <LiveData snapshot={snapshot} active={view === "Data"} demo={demo} />
          </TabsPrimitive.Content>
        </Tabs>
      )}
    </div>
  );
}
