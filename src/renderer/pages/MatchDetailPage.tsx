import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import type { StoredLiveGame, TimelineData } from "../../shared/api";
import { minimapForGameMode } from "../../shared/queues";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { LiveGameData } from "../components/live/LiveGameData";
import { PeakStats } from "../components/live/PeakStats";
import { MatchBuild } from "../components/MatchBuild";
import { MatchCompareMine } from "../components/MatchCompareMine";
import { MatchGraphs } from "../components/MatchGraphs";
import { MatchHeading } from "../components/MatchHeading";
import { MatchHero } from "../components/MatchHero";
import { MatchPostGame } from "../components/MatchPostGame";
import MatchScoreboard from "../components/MatchScoreboard";
import { MatchOverview } from "../components/MatchOverview";
import { MatchPlayerCards } from "../components/MatchPlayerCards";
import { MatchTable } from "../components/MatchTable";
import { MatchTimeline } from "../components/MatchTimeline";
import { useChampionData } from "../hooks/useChampions";
import { useDevMode } from "../hooks/useDevMode";
import { useIpc } from "../hooks/useIpc";
import { homeOf, teamOf } from "../lib/matchPlayers";
import { parseParticipants } from "../lib/participants";
import type { MatchDetail } from "../lib/types";

type MatchView = "overview" | "graphs" | "timeline" | "build" | "live" | "compare";

export default function MatchDetailPage() {
  const navigate = useNavigate();
  const { gameId } = useParams<{ gameId: string }>();
  const location = useLocation();
  const account = typeof location.state?.account === "string" ? location.state.account : undefined;
  const parsedGameId = Number(gameId);
  const validGameId = Number.isInteger(parsedGameId) && parsedGameId > 0;
  const champData = useChampionData();
  const [devMode] = useDevMode();
  const [view, setView] = useState<MatchView>("overview");
  const [focusId, setFocusId] = useState<number | null>(null);
  const [puuids, setPuuids] = useState<string[] | null>(null);
  const {
    data: detail,
    loading,
    error,
    refetch,
  } = useIpc<MatchDetail>(
    () =>
      validGameId
        ? window.api.getMatchDetail(parsedGameId, account)
        : Promise.reject(new Error("Invalid match id")),
    [parsedGameId, validGameId, account],
  );
  const timelineQuery = useIpc<TimelineData | null>(
    () => (validGameId ? window.api.getTimeline(parsedGameId) : Promise.resolve(null)),
    [parsedGameId, validGameId],
  );
  const liveQuery = useIpc<StoredLiveGame | null>(
    () => (validGameId ? window.api.getGameLiveData(parsedGameId) : Promise.resolve(null)),
    [parsedGameId, validGameId],
  );

  // Peaks are stored apart from the live snapshot, so either one makes the view worth showing
  const peaksQuery = useIpc<unknown[]>(
    () => (validGameId ? window.api.getGameStatPeaks(parsedGameId) : Promise.resolve([])),
    [parsedGameId, validGameId],
  );

  useEffect(() => {
    // Without the list nobody is marked as you; the match itself still shows
    window.api.getAllSummonerPuuids().then(setPuuids, () => setPuuids(null));
  }, []);
  useEffect(() => setFocusId(null), [parsedGameId]);

  const players = useMemo(
    () => (detail ? parseParticipants(detail.participants, puuids) : []),
    [detail, puuids],
  );
  const viewer = detail?.viewPuuid ?? detail?.game.puuid;
  const focus =
    players.find((p) => p.participantId === focusId) ??
    players.find((p) => p.puuid && p.puuid === viewer) ??
    players.find((p) => p.isSelf) ??
    players[0];

  const home = homeOf(players, viewer);
  const hasLive = !!liveQuery.data || (peaksQuery.data?.length ?? 0) > 0;
  const hasTimeline = !!timelineQuery.data && timelineQuery.data.frames.length > 0;
  // A view with nothing to show is left out of the buttons
  const tab = (value: MatchView, label: string) => ({ value, label });
  const views = [
    tab("overview", "Overview"),
    tab("graphs", "Graphs"),
    ...(hasTimeline ? [tab("timeline", "Timeline and deaths")] : []),
    tab("build", "Build and augments"),
    ...(hasLive ? [tab("live", "Live game")] : []),
    tab("compare", "Vs my games"),
  ];
  const active = views.some((v) => v.value === view) ? view : "overview";
  const abyss = minimapForGameMode(detail?.game.game_mode) === minimapForGameMode("ARAM");
  const showAugments = players.some((p) => p.augments.length > 0);
  const arena = new Set(players.map(teamOf)).size > 2;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[2000px] flex-col gap-5 pr-4">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="w-fit rounded-tile border border-lol-border/60 bg-lol-card/40 px-3.5 py-2 text-caption font-bold uppercase tracking-wider text-lol-text transition-colors hover:border-lol-crimson/60 hover:text-lol-text-bright"
      >
        ← Back
      </button>

      {detail && focus ? (
        <>
          <MatchHero
            detail={detail}
            players={players}
            home={home}
            focus={focus}
            account={account}
          />
          <MatchPlayerCards players={players} home={home} focus={focus} onFocus={setFocusId} />
          <div
            className={`grid grid-cols-1 items-start gap-5 ${
              arena ? "" : "min-[1800px]:grid-cols-[minmax(940px,5fr)_minmax(0,4fr)]"
            }`}
          >
            <section className="flex min-w-0 flex-col gap-3">
              <h2 className="font-display text-[20px] font-semibold text-lol-text-bright">
                Scoreboard.
                <span className="ml-2.5 text-[16px] font-medium text-lol-text/70">
                  {arena ? "Arena teams" : "The best of each column is lit"}
                </span>
              </h2>
              {arena ? (
                <MatchScoreboard detail={detail} champData={champData} puuids={puuids} />
              ) : (
                <MatchTable
                  players={players}
                  home={home}
                  focus={focus}
                  onFocus={setFocusId}
                  patch={detail.game.game_version}
                  showAugments={showAugments}
                  labels={["Your team", "Opponents"]}
                  sideBySide
                />
              )}
            </section>
            <div className="flex min-w-0 flex-col gap-5">
              <div
                role="tablist"
                aria-label="Match view"
                className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-card border border-lol-border bg-lol-card p-[3px]"
              >
                {views.map((v) => (
                  <button
                    key={v.value}
                    type="button"
                    role="tab"
                    aria-selected={v.value === active}
                    onClick={() => setView(v.value)}
                    className={`relative rounded-tile px-3.5 py-2 text-body transition-colors ${
                      v.value === active
                        ? "bg-lol-card-hover text-lol-text-bright after:absolute after:inset-x-3.5 after:bottom-0.5 after:h-0.5 after:rounded-full after:bg-lol-crimson"
                        : "text-lol-text hover:bg-white/[0.05] hover:text-lol-text-bright"
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              <div key={active} className="view-enter @container flex flex-col gap-8">
                {active === "overview" && (
                  <MatchOverview
                    players={players}
                    home={home}
                    focus={focus}
                    durationSeconds={detail.game.game_duration}
                    timeline={timelineQuery.data}
                    timelineLoading={timelineQuery.loading}
                  >
                    {devMode && <MatchPostGame data={detail.postGame} players={players} />}
                  </MatchOverview>
                )}
                {active === "graphs" && (
                  <MatchGraphs players={players} home={home} focus={focus} abyss={abyss} />
                )}
                {active === "timeline" && (
                  <MatchTimeline
                    gameId={parsedGameId}
                    players={players}
                    gameMode={detail.game.game_mode}
                    playerId={focus.participantId}
                  />
                )}
                {active === "build" && (
                  <MatchBuild
                    focus={focus}
                    patch={detail.game.game_version}
                    timeline={timelineQuery.data}
                    timelineLoading={timelineQuery.loading}
                    showAugments={showAugments}
                  />
                )}
                {active === "live" && (
                  <>
                    <LiveGameData gameId={parsedGameId} />
                    <section className="flex flex-col gap-3">
                      <MatchHeading
                        title="Your stats at the end of this game."
                        note="Recorded live while you played"
                      />
                      <div className="rounded-card border border-lol-border bg-lol-card p-5">
                        <PeakStats gameId={parsedGameId} championId={detail.stats.champion_id} />
                      </div>
                    </section>
                  </>
                )}
                {active === "compare" && (
                  <MatchCompareMine
                    gameId={parsedGameId}
                    focus={focus}
                    lobby={players.length}
                    account={account}
                    remake={!!detail.game.is_remake}
                  />
                )}
              </div>
            </div>
          </div>
        </>
      ) : (
        <EmptyState
          variant="roomy"
          text={
            !validGameId
              ? "This match link is invalid."
              : loading
                ? "Loading match..."
                : error
                  ? `Could not load this match: ${error}`
                  : "This match is not stored."
          }
        />
      )}
      {validGameId && !loading && error && (
        <div>
          <FilterChip onClick={() => void refetch()}>Try again</FilterChip>
        </div>
      )}
    </div>
  );
}
