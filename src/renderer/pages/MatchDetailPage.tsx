import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import type { StoredLiveGame, TimelineData } from "../../shared/api";
import { minimapForGameMode } from "../../shared/queues";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { LiveGameData } from "../components/live/LiveGameData";
import { PeakStats } from "../components/live/PeakStats";
import { MatchBuild } from "../components/MatchBuild";
import { MatchAnnotationsEdit } from "../components/MatchAnnotationsEdit";
import { MatchCompareMine } from "../components/MatchCompareMine";
import { MatchGraphs } from "../components/MatchGraphs";
import { MatchExtras } from "../components/MatchExtras";
import { MatchHeading } from "../components/MatchHeading";
import { MatchHero } from "../components/MatchHero";
import { MatchPanel, MatchTabs } from "../components/MatchLayout";
import { MatchPostGame } from "../components/MatchPostGame";
import { MatchShareCard } from "../components/MatchShareCard";
import MatchScoreboard from "../components/MatchScoreboard";
import { MatchOverview } from "../components/MatchOverview";
import { MatchPlayerCards } from "../components/MatchPlayerCards";
import { MatchTable } from "../components/MatchTable";
import { MatchTimeline } from "../components/MatchTimeline";
import { ShareImage } from "../components/ShareImage";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useScopedIpc } from "../hooks/useIpc";
import { formatDuration } from "../lib/format";
import { matchMoments, type MatchMoment } from "../lib/matchMoments";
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
  const [selectedMoment, setSelectedMoment] = useState<{
    gameId: number;
    playerId: number;
    moment: MatchMoment;
  } | null>(null);
  const [puuids, setPuuids] = useState<string[] | null>(null);
  const {
    data: detail,
    loading,
    error,
    refetch,
  } = useScopedIpc<MatchDetail | null>(
    () =>
      validGameId
        ? window.api.getMatchDetail(parsedGameId, account)
        : Promise.reject(new Error("Invalid match id")),
    [gameId, account],
  );
  const timelineQuery = useScopedIpc<TimelineData | null>(
    () => (validGameId ? window.api.getTimeline(parsedGameId) : Promise.resolve(null)),
    [gameId],
  );
  const hasLiveData = detail?.hasLiveData === true;
  const hasLiveStatPeaks = detail?.hasLiveStatPeaks === true;
  const liveQuery = useScopedIpc<StoredLiveGame | null>(
    () => window.api.getGameLiveData(parsedGameId),
    [gameId],
    true,
    { enabled: view === "live" && hasLiveData },
  );
  const peaksQuery = useScopedIpc(() => window.api.getGameStatPeaks(parsedGameId), [gameId], true, {
    enabled: view === "live" && hasLiveStatPeaks,
  });

  useEffect(() => {
    // Without the list nobody is marked as you; the match itself still shows
    window.api.getAllSummonerPuuids().then(setPuuids, () => setPuuids(null));
  }, []);
  useEffect(() => {
    setFocusId(null);
    setSelectedMoment(null);
  }, [parsedGameId]);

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
  const hasLive = hasLiveData || hasLiveStatPeaks;
  const timeline = timelineQuery.data;
  const hasTimeline = !!timeline && (timeline.frames.length > 0 || timeline.events.length > 0);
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
  const sharePlayer = home ?? focus;
  const classic = minimapForGameMode(detail?.game.game_mode) === minimapForGameMode("CLASSIC");
  const moments = useMemo(
    () =>
      active === "overview" && hasTimeline && timeline && focus
        ? matchMoments(
            timeline.events,
            focus.participantId,
            getChampionName(champData, focus.championId),
            classic,
          )
        : [],
    [active, hasTimeline, timeline, focus, champData, classic],
  );
  const moment =
    selectedMoment?.gameId === parsedGameId && selectedMoment.playerId === focus?.participantId
      ? selectedMoment.moment
      : undefined;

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
            actions={
              <>
                <MatchAnnotationsEdit key={parsedGameId} gameId={parsedGameId} />
                {sharePlayer && (
                  <ShareImage savePng key={parsedGameId}>
                    {() => (
                      <MatchShareCard
                        championId={sharePlayer.championId}
                        queueId={detail.game.queue_id}
                        patch={detail.game.game_version}
                        duration={detail.game.game_duration}
                        result={
                          detail.game.is_remake ? "Remake" : sharePlayer.win ? "Victory" : "Defeat"
                        }
                        kda={[sharePlayer.kills, sharePlayer.deaths, sharePlayer.assists]}
                        items={sharePlayer.items.filter((id) => id > 0)}
                        augments={sharePlayer.augments.filter((id) => id > 0)}
                      />
                    )}
                  </ShareImage>
                )}
              </>
            }
          >
            <MatchPlayerCards
              players={players}
              home={home}
              focus={focus}
              onFocus={setFocusId}
              remake={!!detail.game.is_remake}
            />
          </MatchHero>
          {timelineQuery.error && (
            <div role="alert" className="flex items-center gap-2 text-sm text-lol-text">
              Could not load the timeline.{" "}
              <FilterChip onClick={timelineQuery.refetch}>Retry</FilterChip>
            </div>
          )}
          {!timelineQuery.loading && !timelineQuery.error && !hasTimeline && (
            <p className="text-sm text-lol-text">Timeline unavailable for this match.</p>
          )}
          <div
            className={`grid grid-cols-1 items-start gap-5 ${
              arena || active === "timeline"
                ? ""
                : "min-[2050px]:grid-cols-[minmax(1000px,5fr)_minmax(0,4fr)]"
            }`}
          >
            <section className="flex min-w-0 flex-col gap-3">
              <MatchHeading
                title="Scoreboard."
                note={arena ? "Arena teams" : "Column leaders are highlighted"}
              />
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
                  remake={!!detail.game.is_remake}
                />
              )}
            </section>
            <div className="flex min-w-0 flex-col gap-5">
              <MatchTabs
                label="Match view"
                value={active}
                onChange={(next) => {
                  setSelectedMoment(null);
                  setView(next);
                }}
                options={views}
              />
              <div key={active} className="view-enter @container flex flex-col gap-8">
                {active === "overview" && moments.length > 0 && (
                  <section aria-label="Key moments" className="flex flex-col gap-2">
                    <MatchHeading title="Key moments" />
                    <div className="flex flex-wrap gap-2">
                      {moments.map((entry) => (
                        <FilterChip
                          key={entry.label}
                          onClick={() => {
                            setSelectedMoment({
                              gameId: parsedGameId,
                              playerId: focus.participantId,
                              moment: entry,
                            });
                            setView("timeline");
                          }}
                        >
                          <span className="tabular-nums">
                            {formatDuration(Math.floor(entry.ms / 1000))}
                          </span>
                          {entry.label}
                        </FilterChip>
                      ))}
                    </div>
                  </section>
                )}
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
                {active === "timeline" && timelineQuery.data && (
                  <MatchTimeline
                    key={parsedGameId}
                    data={timelineQuery.data}
                    players={players}
                    gameMode={detail.game.game_mode}
                    playerId={focus.participantId}
                    viewerTeamId={home?.teamId ?? focus.teamId}
                    moment={moment}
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
                    {liveQuery.loading && <EmptyState text="Loading the live recording..." />}
                    {liveQuery.error && (
                      <div role="alert" className="flex items-center gap-2 text-body text-lol-text">
                        Could not load the live recording.{" "}
                        <FilterChip onClick={liveQuery.refetch}>Retry</FilterChip>
                      </div>
                    )}
                    {hasLiveData &&
                      !liveQuery.isFetching &&
                      !liveQuery.error &&
                      !liveQuery.data && (
                        <EmptyState text="No live recording is stored for this match." />
                      )}
                    {liveQuery.data && <LiveGameData key={parsedGameId} data={liveQuery.data} />}
                    <section className="flex flex-col gap-3">
                      <MatchHeading
                        title="Your stats at the end of this game."
                        note="Recorded live while you played"
                      />
                      <MatchPanel>
                        {peaksQuery.error ? (
                          <p role="status" className="text-body text-lol-text">
                            Could not load recorded stats.{" "}
                            <FilterChip onClick={peaksQuery.refetch}>Retry</FilterChip>
                          </p>
                        ) : (
                          <PeakStats
                            key={parsedGameId}
                            gameId={parsedGameId}
                            championId={detail.stats?.champion_id}
                            recordedPeaks={peaksQuery.loading ? null : (peaksQuery.data ?? [])}
                          />
                        )}
                      </MatchPanel>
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
