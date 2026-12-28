import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { LiveFull } from "../../shared/api";
import {
  isArenaQueue,
  isAugmentQueue,
  hasSavedStats,
  QUEUE_ID_MAYHEM_CUSTOM,
  QUEUE_LABELS,
} from "../../shared/queues";
import { FilterChip } from "../components/FilterChip";
import { ClientStatePanel } from "../components/live/ClientState";
import { LiveData } from "../components/live/LiveData";
import { LiveEvents } from "../components/live/LiveEvents";
import { LiveOrder } from "../components/live/LiveGameData";
import { LiveMe, LiveMeSummary } from "../components/live/LiveMe";
import { LivePulse } from "../components/live/LivePulse";
import { LiveScouting } from "../components/live/LiveScouting";
import { LiveTeamStrip, LiveTeamTable } from "../components/live/LiveTeams";
import { LiveTrends } from "../components/live/LiveTrends";
import { LiveUsual } from "../components/live/LiveUsual";
import { useLiveResolvers } from "../components/live/shared";
import { Panel } from "../components/Panel";
import { PageHeader } from "../components/SplashHero";
import { CHIP } from "../components/StatHeader";
import { Button } from "../components/ui/button";
import { useDevMode } from "../hooks/useDevMode";
import { useLiveFull } from "../hooks/useLiveFull";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { useWindowVisible } from "../hooks/useWindowVisible";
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

// The sample is static. Its clock can run independently without touching the live reader.
function SampleClock({ seconds, paused }: { seconds: number; paused: boolean }) {
  const [elapsed, setElapsed] = useState(0);
  const visible = useWindowVisible();
  useEffect(() => {
    if (paused || !visible) return;
    const timer = window.setInterval(() => setElapsed((t) => t + 1), 1000);
    return () => window.clearInterval(timer);
  }, [paused, visible]);
  return <time>{fmtClock(seconds + elapsed)}</time>;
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
  const visible = useWindowVisible();
  useEffect(() => {
    if (!running || !visible) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [running, visible]);
  const elapsed = fixed ? 0 : Math.min(2.5, Math.max(0, now - snapshot.fetchedAt) / 1000);
  return <time>{fmtClock((snapshot.game?.timeSec ?? 0) + elapsed)}</time>;
}

export default function Live() {
  const [paused, setPaused] = useState(false);
  const [demo, setDemo] = useState(false);
  const [samplePaused, setSamplePaused] = useState(false);
  const [devMode] = useDevMode();
  // The picked view, and the ones opened so far: they stay mounted, and a new game starts over
  const [picked, setPicked] = useState({ key: "", view: "Overview", seen: [] as string[] });
  const live = useLiveFull({ paused, demo });
  const { snapshot, status, history, peaks, generation } = live;
  const game = snapshot?.game;
  const { session } = useLiveGame(!demo && !snapshot);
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
    ? "Sample game"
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
  // Howling Abyss: the reported creep score is rounded to tens and says little
  const showCs = game?.mapNumber !== 12;
  const augmentsHidden =
    isAugmentQueue(queue) ||
    queue === QUEUE_ID_MAYHEM_CUSTOM ||
    game?.mode.startsWith("KIWI") ||
    game?.mode === "CHERRY";

  const { championId } = useLiveResolvers();
  const myChampionId = me ? championId(me) : null;

  const sections: Array<{ name: string; body: (open: boolean) => ReactNode }> = snapshot
    ? [
        ...(me && myChampionId !== null && queue != null && hasSavedStats(queue)
          ? [
              {
                name: "Your usual",
                body: () => (
                  <LiveUsual championId={myChampionId} name={me.championName} queueId={queue} />
                ),
              },
            ]
          : []),
        {
          name: "Game flow",
          body: (open) => (
            <div className="flex flex-col gap-3">
              {relativeTeam === "ORDER" || relativeTeam === "CHAOS" ? (
                <LiveTrends history={history} allyTeam={relativeTeam} active={open} cs={showCs} />
              ) : twoSides ? (
                <Panel variant="tile">
                  Team comparison charts become available when both sides and your team are
                  identified.
                </Panel>
              ) : null}
              {(["now", "highlights"] as const).map((part) => (
                <LivePulse
                  key={part}
                  part={part}
                  events={snapshot.events}
                  eventsAvailable={snapshot.eventsAvailable}
                  players={snapshot.players}
                  allyTeam={relativeTeam}
                  clockSec={game?.timeSec ?? 0}
                  finished={ended}
                />
              ))}
            </div>
          ),
        },
        {
          name: "Event feed",
          body: () => (
            <LiveEvents
              events={snapshot.events}
              eventsAvailable={snapshot.eventsAvailable}
              players={snapshot.players}
              allyTeam={relativeTeam}
              mapNumber={game?.mapNumber}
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
                body: (open: boolean) => <LiveData snapshot={snapshot} active={open} demo={demo} />,
              },
            ]
          : []),
      ]
    : [];
  const current = picked.key === String(viewKey) ? picked : { view: "Overview", seen: [] };
  const view = sections.some(({ name }) => name === current.view) ? current.view : "Overview";
  const seen: string[] = current.seen;
  const show = (name: string) =>
    setPicked({ key: String(viewKey), view: name, seen: [...new Set([...seen, name])] });
  const augmentNote = augmentsHidden
    ? "League's live data does not include augment picks."
    : undefined;

  const endedAction =
    saved === "saved" && live.gameId !== null ? (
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
    );

  const sampleControl = devMode && (
    <FilterChip
      onClick={() => {
        setDemo(!demo);
        setSamplePaused(false);
      }}
    >
      {demo ? "Exit sample data" : "Sample data"}
    </FilterChip>
  );

  return (
    <div data-surface="operate" className="@container flex w-full min-w-0 flex-col gap-3">
      <PageHeader
        titleStyle={game ? "compact" : "live"}
        artKey="Ahri"
        title="Live Game"
        championId={myChampionId}
        chips={
          <>
            {mode && (
              <span className={CHIP}>
                <span className="h-1.5 w-1.5 rounded-full bg-lavender" />
                {mode}
              </span>
            )}
            <span className={CHIP} role="status">
              {statusText}
            </span>
          </>
        }
        actions={!game ? sampleControl : undefined}
      >
        {game && snapshot && (
          <div className="flex w-full flex-wrap items-center gap-x-8 gap-y-2">
            <p className="text-[length:var(--rr-context)] font-semibold text-lol-text-bright">
              {mapLabel(game.mapNumber, game.mapName)}
              {game.mapTerrain && game.mapTerrain !== "Default" ? ` · ${game.mapTerrain}` : ""}
            </p>
            <dl className="flex flex-wrap gap-x-8 gap-y-2 border-l border-line pl-7">
              <div>
                <dd className="text-[clamp(24px,1.8vw,36px)] font-semibold leading-none tabular-nums text-lol-text-bright">
                  {demo ? (
                    <SampleClock seconds={game.timeSec} paused={samplePaused} />
                  ) : (
                    <GameClock
                      snapshot={snapshot}
                      running={status === "live" && !paused}
                      fixed={ended}
                    />
                  )}
                </dd>
                <dt className="mt-1 text-caption text-lol-text">Game time</dt>
              </div>
              {scoreTeams.length === 2 && (
                <div>
                  <dd className="text-[clamp(24px,1.8vw,36px)] font-semibold leading-none tabular-nums text-lol-text-bright">
                    {scoreTeams[0]?.kills ?? "—"}–{scoreTeams[1]?.kills ?? "—"}
                  </dd>
                  <dt className="mt-1 text-caption text-lol-text">
                    {ally ? "Kills · Your team–Enemy" : "Kills · Blue–Red"}
                  </dt>
                </div>
              )}
            </dl>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <span className="text-caption text-lol-text">
                Updated {new Date(snapshot.fetchedAt).toLocaleTimeString()}
              </span>
              {demo && (
                <FilterChip active onClick={() => setSamplePaused(!samplePaused)}>
                  {samplePaused ? "Resume clock" : "Pause clock"}
                </FilterChip>
              )}
              {!demo && !ended && (
                <FilterChip active onClick={() => setPaused(!paused)}>
                  {paused ? "Resume updates" : "Pause updates"}
                </FilterChip>
              )}
              {sampleControl}
            </div>
          </div>
        )}
      </PageHeader>

      {live.failed && (
        <Panel variant="tile">
          <p className="text-body text-lol-text" role="alert">
            Could not read the game data. Trying again every few seconds.
          </p>
        </Panel>
      )}

      {ended && game && <Panel variant="tile">{endedAction}</Panel>}

      {!snapshot || !game ? (
        <ClientStatePanel
          session={session}
          client={client}
          phase={phase}
          action={ended ? endedAction : undefined}
        />
      ) : (
        // Keyed by game. Your stats stay in their own column on a wide window; on a narrow one
        // both columns dissolve so the teams come right after your summary
        <div
          key={viewKey}
          className={`flex flex-col gap-3 @min-[1000px]:grid @min-[1000px]:grid-cols-[clamp(340px,32%,540px)_minmax(0,1fr)] @min-[1000px]:has-[[data-full-stats]]:items-start ${view === "Overview" ? "" : "@min-[1000px]:items-start"}`}
        >
          <div
            className="order-2 flex w-fit flex-wrap gap-1 rounded-tile border border-line bg-lol-card/95 p-1 @min-[1000px]:-order-1 @min-[1000px]:col-span-2"
            role="group"
            aria-label="Live game view"
          >
            {["Overview", ...sections.map((section) => section.name)].map((name) => (
              <FilterChip
                key={name}
                active={view === name}
                className={`!px-4 !py-2 !text-body ${view === name ? "" : "!border-transparent !bg-transparent"}`}
                onClick={() => show(name)}
              >
                {name}
              </FilterChip>
            ))}
          </div>
          <div className="contents min-w-0 @min-[1000px]:flex @min-[1000px]:flex-col @min-[1000px]:gap-3 @min-[1000px]:self-stretch">
            <div className="@container order-1 min-w-0">
              <LiveMeSummary
                me={snapshot.me}
                player={me}
                clockSec={game.timeSec}
                teamKills={ally?.kills ?? null}
                queueId={game.queueId}
                showCs={showCs}
              />
            </div>
            <div
              className={`@container order-3 min-w-0 empty:hidden ${view === "Overview" ? "@min-[1000px]:flex-1 @min-[1000px]:[&>*]:h-full" : ""}`}
            >
              {snapshot.me ? (
                <LiveMe
                  me={snapshot.me}
                  player={me}
                  peaks={peaks}
                  gameId={game.gameId}
                  queueId={game.queueId}
                  vision={game.mapNumber === 11}
                  note={augmentNote}
                />
              ) : (
                augmentNote && <p className="text-body text-lol-text">{augmentNote}</p>
              )}
            </div>
          </div>
          <div className="@container order-2 flex min-w-0 flex-col gap-3">
            <div className={view === "Overview" ? "flex flex-1 flex-col gap-3" : "hidden"}>
              {ally && enemy && (
                <LiveTeamStrip
                  ally={ally}
                  enemy={enemy}
                  map={game.mapNumber}
                  eventsReported={snapshot.eventsAvailable ?? snapshot.events.length > 0}
                />
              )}
              <div className="grid flex-1 gap-3 @min-[1150px]:grid-cols-2">
                {orderedTeams.map((team) => (
                  <LiveTeamTable
                    key={team.team}
                    team={team}
                    ally={relativeTeam ? team === ally : null}
                    clockSec={game.timeSec}
                    vision={game.mapNumber === 11}
                    cs={showCs}
                  />
                ))}
              </div>
              {!teams.length && <Panel variant="tile">Waiting for the player list.</Panel>}
            </div>
            {sections
              .filter(({ name }) => seen.includes(name))
              .map(({ name, body }) => (
                <div key={name} hidden={view !== name} className="space-y-4">
                  <FoldBody open={view === name}>{body(view === name)}</FoldBody>
                </div>
              ))}
          </div>
          {view === "Overview" && (
            <div className="order-4 min-w-0 empty:hidden @min-[1000px]:col-span-2">
              <LiveOrder log={live.log} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
