import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import type { StoredLiveGame, TimelineData } from "../../shared/api";
import { minimapForGameMode } from "../../shared/queues";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { LiveGameData } from "../components/live/LiveGameData";
import { SegmentedControl } from "../components/SegmentedControl";
import { PeakStats } from "../components/live/PeakStats";
import { MatchBuild } from "../components/MatchBuild";
import { MatchCompareMine } from "../components/MatchCompareMine";
import { MatchGraphs } from "../components/MatchGraphs";
import { MatchExtras } from "../components/MatchExtras";
import { MatchHeading } from "../components/MatchHeading";
import { MatchHero } from "../components/MatchHero";
import { MatchPostGame } from "../components/MatchPostGame";
import MatchScoreboard from "../components/MatchScoreboard";
import { MatchOverview } from "../components/MatchOverview";
import { MatchPlayerCards } from "../components/MatchPlayerCards";
import { MatchTable } from "../components/MatchTable";
import { MatchTimeline } from "../components/MatchTimeline";
import { useChampionData } from "../hooks/useChampions";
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
    <div className="flex min-h-full w-full flex-col gap-5">
      {detail && focus ? (
        <>
          <MatchHero
            detail={detail}
            players={players}
            home={home}
            focus={focus}
            account={account}
            onBack={() => navigate(-1)}
          >
            <MatchPlayerCards players={players} home={home} focus={focus} onFocus={setFocusId} />
          </MatchHero>
          <div
            className={`grid grid-cols-1 items-start gap-5 ${
              arena || active === "timeline"
                ? ""
                : "min-[2050px]:grid-cols-[minmax(1000px,5fr)_minmax(0,4fr)]"
            }`}
          >
            <section className="flex min-w-0 flex-col gap-3">
              <h2 className="font-display text-name font-semibold text-lol-text-bright">
                Scoreboard.
                <span className="ml-2.5 text-[16px] font-medium text-lol-text/70">
                  {arena ? "Arena teams" : "Column leaders are highlighted"}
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
                />
              )}
            </section>
            <div className="flex min-w-0 flex-col gap-5 [&>[role=group]]:flex-wrap [&>[role=group]>button]:px-2.5">
              <SegmentedControl
                label="Match view"
                size="lg"
                value={active}
                onChange={(v) => v && setView(v)}
                options={views}
              />
              <div key={active} className="view-enter @container flex flex-col gap-8">
                {active === "overview" && (
                  <MatchOverview
                    players={players}
                    home={home}
                    focus={focus}
                    durationSeconds={detail.game.game_duration}
                    timeline={timelineQuery.data}
                    timelineLoading={timelineQuery.loading}
                    objectives={detail.teams}
                    bans={detail.bans}
                  >
                    <MatchExtras detail={detail} />
                    <MatchPostGame
                      data={detail.postGame}
                      accountXp={detail.accountXp}
                      players={players}
                    />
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
        <>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="w-fit rounded-item border border-line bg-lol-card px-3.5 py-1.5 text-nav font-medium text-lol-text-bright transition-colors hover:bg-card-active"
          >
            ← Back
          </button>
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
        </>
      )}
      {validGameId && !loading && error && (
        <div>
          <FilterChip onClick={() => void refetch()}>Try again</FilterChip>
        </div>
      )}
    </div>
  );
}
