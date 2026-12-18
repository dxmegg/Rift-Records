import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import type { StoredLiveGame, TimelineData } from "../../shared/api";
import { minimapForGameMode } from "../../shared/queues";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { LiveGameData } from "../components/live/LiveGameData";
import { PeakStats } from "../components/live/PeakStats";
import { Title } from "../components/live/shared";
import { MatchBuild } from "../components/MatchBuild";
import { MatchCompareMine } from "../components/MatchCompareMine";
import { MatchCompareTable } from "../components/MatchCompareTable";
import { MatchGraphs } from "../components/MatchGraphs";
import { MatchHero } from "../components/MatchHero";
import { MatchPostGame, MatchTeams } from "../components/MatchPostGame";
import MatchScoreboard from "../components/MatchScoreboard";
import { MatchSummary } from "../components/MatchSummary";
import { MatchTimeline } from "../components/MatchTimeline";
import { Panel } from "../components/Panel";
import { useChampionData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";
import { parseParticipants } from "../lib/participants";
import type { MatchDetail } from "../lib/types";

type MatchView =
  | "summary"
  | "players"
  | "graphs"
  | "timeline"
  | "build"
  | "postgame"
  | "live"
  | "compare";

export default function MatchDetailPage() {
  const navigate = useNavigate();
  const { gameId } = useParams<{ gameId: string }>();
  const location = useLocation();
  const account = typeof location.state?.account === "string" ? location.state.account : undefined;
  const parsedGameId = Number(gameId);
  const validGameId = Number.isInteger(parsedGameId) && parsedGameId > 0;
  const champData = useChampionData();
  const [view, setView] = useState<MatchView>("summary");
  const [focusId, setFocusId] = useState<number | null>(null);
  const [fullTable, setFullTable] = useState(false);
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

  const hasPostGame = !!detail?.postGame && Object.keys(detail.postGame).length > 0;
  const hasLive = !!liveQuery.data || (peaksQuery.data?.length ?? 0) > 0;
  const hasTimeline = !!timelineQuery.data && timelineQuery.data.frames.length > 0;
  const tab = (value: MatchView, label: string) => ({ value, label });
  const views = [
    tab("summary", "Summary"),
    tab("players", "Players"),
    tab("graphs", "Graphs"),
    tab("timeline", "Timeline and deaths"),
    tab("build", "Build and augments"),
    ...(hasPostGame ? [tab("postgame", "Post-game")] : []),
    ...(hasLive ? [tab("live", "Live game")] : []),
    tab("compare", "Vs my games"),
  ];
  const active = views.some((v) => v.value === view) ? view : "summary";
  const abyss = minimapForGameMode(detail?.game.game_mode) === minimapForGameMode("ARAM");
  const showAugments = players.some((p) => p.augments.length > 0);

  return (
    <div className="flex min-h-full w-full flex-col gap-5 pr-4">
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
            focus={focus}
            onFocus={setFocusId}
            account={account}
          />
          <div role="tablist" aria-label="Match view" className="flex flex-wrap gap-2">
            {views.map((v) => (
              <FilterChip
                key={v.value}
                active={v.value === active}
                onClick={() => setView(v.value)}
              >
                {v.label}
              </FilterChip>
            ))}
          </div>
          <div key={active} className="view-enter flex flex-col gap-5">
            {active === "summary" && (
              <MatchSummary
                players={players}
                focus={focus}
                durationSeconds={detail.game.game_duration}
                remake={!!detail.game.is_remake}
                timeline={timelineQuery.data}
                timelineLoading={timelineQuery.loading}
              />
            )}
            {active === "players" && (
              <>
                <MatchScoreboard detail={detail} champData={champData} puuids={puuids} />
                <div>
                  <FilterChip active={fullTable} onClick={() => setFullTable((v) => !v)}>
                    {fullTable ? "Hide full stat table" : "Full stat table"}
                  </FilterChip>
                </div>
                {fullTable && (
                  <>
                    <MatchTeams teams={detail.teams} abyss={abyss} />
                    <MatchCompareTable players={players} abyss={abyss} />
                  </>
                )}
              </>
            )}
            {active === "graphs" && <MatchGraphs players={players} abyss={abyss} />}
            {active === "timeline" &&
              (timelineQuery.error ? (
                <EmptyState text="The timeline could not be loaded." />
              ) : timelineQuery.loading && !timelineQuery.data ? (
                <EmptyState text="Loading timeline..." />
              ) : !hasTimeline ? (
                <EmptyState text="No timeline saved for this game yet. The app downloads it while the League client is open." />
              ) : (
                <MatchTimeline
                  gameId={parsedGameId}
                  players={players}
                  patch={detail.game.game_version}
                  gameMode={detail.game.game_mode}
                  playerId={focus.participantId}
                />
              ))}
            {active === "build" && (
              <MatchBuild
                focus={focus}
                patch={detail.game.game_version}
                timeline={timelineQuery.data}
                showAugments={showAugments}
              />
            )}
            {active === "postgame" && <MatchPostGame data={detail.postGame} players={players} />}
            {active === "live" && (
              <>
                <LiveGameData gameId={parsedGameId} />
                <Panel variant="tile">
                  <Title
                    aside={
                      <span className="text-body text-lol-text">
                        Recorded live while you played
                      </span>
                    }
                  >
                    Your stats at the end of this game
                  </Title>
                  <PeakStats gameId={parsedGameId} championId={detail.stats.champion_id} />
                </Panel>
              </>
            )}
            {active === "compare" && (
              <MatchCompareMine
                gameId={parsedGameId}
                participantId={focus.participantId}
                account={account}
                remake={!!detail.game.is_remake}
              />
            )}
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
