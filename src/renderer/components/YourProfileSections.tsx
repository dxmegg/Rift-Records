import { useCallback, useState, type ReactNode } from "react";
import type { MatchListItem } from "../../shared/api";
import { Link } from "react-router-dom";
import type {
  ActivityHeatmapDay,
  ChampionData,
  ChampionWeeklyWinRate,
  HomeDashboardPayload,
  HomeTimePeriod,
} from "../../shared/api";
import { Button } from "@/components/ui/button";
import { getChampionName } from "../hooks/useChampions";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { formatNumber } from "../lib/format";
import { useIpc } from "../hooks/useIpc";
import { useMatches } from "../hooks/useMatches";
import type { DashboardData } from "../lib/types";
import ActivityHeatmap, { type HeatmapUnit } from "./ActivityHeatmap";
import { HistoryStatRow } from "./HistoryStatRow";
import { HomeHero } from "./HomeHero";
import { MatchCard, MatchCardHeader } from "./MatchCard";
import { Panel } from "./Panel";
import { ProfileAugments, ProfilePlayInsights } from "./ProfileInsights";
import { SectionTitle } from "./SectionTitle";
import { SmoothChart } from "./ui/chart";
import { useScopedQueue } from "../lib/historyScope";

// The full list, with its filters, lives in the Match History tab
const RECENT_GAMES = 10;

// Stable while loading, so the memoized heatmap is not redrawn
const NO_DAYS: ActivityHeatmapDay[] = [];

// The period filter also sets what one heatmap tile covers
const HEATMAP_UNIT: Record<HomeTimePeriod, HeatmapUnit> = {
  "24h": "hour",
  "7d": "week",
  "30d": "month",
  full: "day",
};

function StatTiles({ dashboard, tiles }: { dashboard: DashboardData; tiles: "score" | "kda" }) {
  const games = dashboard.totalGames;
  const share = (count: number) => (games > 0 ? (count / games) * 100 : 0);
  const mk = dashboard.multikills;
  return (
    <HistoryStatRow
      tiles={tiles}
      gameName=""
      tagLine={null}
      profileIconId={null}
      gamesLabel=""
      wins={dashboard.wins}
      losses={games - dashboard.wins}
      winRate={share(dashboard.wins)}
      recentForm={[]}
      avgScore={dashboard.avgScore ?? null}
      teamAvgScore={dashboard.teamAvgScore ?? null}
      mvpCount={dashboard.mvps}
      mvpShare={share(dashboard.mvps)}
      aceCount={dashboard.aces}
      aceShare={share(dashboard.aces)}
      avgKills={dashboard.avgKills}
      avgDeaths={dashboard.avgDeaths}
      avgAssists={dashboard.avgAssists}
      kdaRatio={
        games > 0
          ? (dashboard.totalKills + dashboard.totalAssists) / Math.max(dashboard.totalDeaths, 1)
          : 0
      }
      killsTotal={dashboard.totalKills}
      deathsTotal={dashboard.totalDeaths}
      assistsTotal={dashboard.totalAssists}
      avgDamageDealt={dashboard.avgDamageDealt}
      damageDealtTotal={dashboard.damageDealtTotal}
      avgDamageTaken={dashboard.avgDamageTaken}
      damageTakenTotal={dashboard.damageTakenTotal}
      avgHealed={dashboard.avgDamageHealed}
      healedTotal={dashboard.damageHealedTotal}
      avgCs={dashboard.avgCs}
      csPerMin={dashboard.csPerMin}
      avgGold={dashboard.avgGold}
      goldTotal={dashboard.goldTotal}
      avgGameLengthSec={dashboard.avgGameLength}
      killParticipation={dashboard.killParticipation}
      damageShare={dashboard.damageShare}
      longestGameSeconds={dashboard.longestGameSeconds}
      deathsTrend={dashboard.deathsTrend}
      multikillsTotal={mk.doubles + mk.triples + mk.quadras + mk.pentas}
      doubles={{ count: mk.doubles, games: mk.gamesWithDoubles }}
      triples={{ count: mk.triples, games: mk.gamesWithTriples }}
      quadras={{ count: mk.quadras, games: mk.gamesWithQuadras }}
      pentas={{ count: mk.pentas, games: mk.gamesWithPentas }}
      multikillChampions={mk.topChampions}
      avgScoreWins={dashboard.avgScoreWins}
      avgScoreLosses={dashboard.avgScoreLosses}
      bestScore={dashboard.bestScore}
      worstScore={dashboard.worstScore}
    />
  );
}

// Weeks start on local Monday; the database sends that date as UTC midnight
const weekLabel = (t: number) =>
  new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function WinRateTrend({ weeks }: { weeks: ChampionWeeklyWinRate[] | null }) {
  // The database sends the newest week first, at most 24 of them
  const ordered = [...(weeks ?? [])].reverse();
  const games = ordered.reduce((sum, w) => sum + w.games, 0);
  return (
    <Panel variant="tile" className="flex flex-col">
      <SectionTitle
        aside={
          games > 0 && (
            <span className="text-body text-lol-text">
              {formatNumber(games)} {games === 1 ? "game" : "games"} · last {ordered.length}{" "}
              {ordered.length === 1 ? "week" : "weeks"} played · dashed line is 50%
            </span>
          )
        }
      >
        Win rate trend
      </SectionTitle>
      {games === 0 ? (
        <p className="py-8 text-center text-body text-lol-text">
          {weeks ? "No games in this selection." : "Loading…"}
        </p>
      ) : (
        <SmoothChart
          points={ordered.map((w) => ({
            label: weekLabel(w.weekStart),
            long: `Week of ${weekLabel(w.weekStart)}`,
            games: w.games,
            value: (w.wins / w.games) * 100,
            detail: `${w.wins}W ${w.games - w.wins}L · ${w.games} ${w.games === 1 ? "game" : "games"}`,
          }))}
          yMin={0}
          yMax={100}
          ticks={[0, 25, 50, 75, 100]}
          refValue={50}
          format={(v) => `${v.toFixed(0)}%`}
          tipFormat={(v) => `${v.toFixed(1)}%`}
          height={220}
          area
        />
      )}
    </Panel>
  );
}

const PERIOD_LABEL: Record<HomeTimePeriod, string> = {
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  full: "Career total",
};

// Four art tiles with the summed numbers; the art is the player's most played champions, in order
function TotalsTiles({ dashboard, period }: { dashboard: DashboardData; period: HomeTimePeriod }) {
  const tiles = [
    { label: "Kills", value: dashboard.totalKills, art: "Jinx" },
    { label: "Assists", value: dashboard.totalAssists, art: "Thresh" },
    { label: "Damage", value: dashboard.damageDealtTotal, art: "Jhin" },
    { label: "Gold", value: dashboard.goldTotal, art: "Lux" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {tiles.map((tile) => {
        const key = tile.art;
        return (
          <div
            key={tile.label}
            className="on-art relative flex h-[clamp(150px,calc(var(--cw,1200px)*0.148),270px)] min-w-0 flex-col justify-between overflow-hidden rounded-panel border border-line bg-lol-card p-[var(--theme-space-panel)]"
          >
            {key && (
              <img
                src={CHAMPION_SPLASH_URL(key)}
                alt=""
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover object-[50%_15%]"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            )}
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.05),rgba(0,0,0,0.78))]" />
            <span className="relative self-start rounded-item border border-line bg-black/55 px-3 py-1 text-caption font-semibold text-lol-text-bright backdrop-blur">
              {tile.label}
            </span>
            <div className="relative">
              <div className="text-[clamp(26px,2.4vw,48px)] font-[615] leading-none tracking-[-0.045em] tabular-nums text-lol-text-bright">
                {formatNumber(tile.value)}
              </div>
              <div className="mt-1 text-body text-lol-text">{PERIOD_LABEL[period]}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function YourProfileSections({
  account,
  timePeriod,
  champData,
  dashboard,
  dashboardError,
  leading,
}: {
  // "all" aggregates every tracked account; otherwise a single puuid
  account: string;
  timePeriod: HomeTimePeriod;
  champData: ChampionData;
  dashboard: DashboardData | null;
  dashboardError: string | null;
  // Panel placed first in the KDA and Multikills row
  leading?: ReactNode;
}) {
  const queue = useScopedQueue(undefined);
  const { matches, loading, error } = useMatches({ queue, account, timePeriod }, RECENT_GAMES);
  // One match open at a time; the combined view can list a game once per account
  const [openKey, setOpenKey] = useState<string | null>(null);
  const toggleOpen = useCallback((match: MatchListItem) => {
    const key = `${match.game_id}:${match.puuid}`;
    setOpenKey((current) => (current === key ? null : key));
  }, []);

  const { data: chart, error: chartError } = useIpc<HomeDashboardPayload>(
    () => window.api.getHomeDashboard(account, timePeriod, queue),
    [account, timePeriod, queue],
  );
  const { data: activityRows, error: activityError } = useIpc<ActivityHeatmapDay[]>(
    () => window.api.getActivityHeatmap(account, timePeriod, queue),
    [account, timePeriod, queue],
  );

  const { data: weeks, error: weeksError } = useIpc<ChampionWeeklyWinRate[]>(
    () => window.api.getChampionWeeklyWinRate(null, account, queue, undefined, timePeriod),
    [account, timePeriod, queue],
  );

  const hasTiles = dashboard !== null && dashboard.totalGames > 0;
  // A failed panel says so instead of vanishing or staying dimmed
  const loadError = dashboardError ?? chartError ?? activityError ?? weeksError;

  return (
    <div className="flex flex-col gap-5">
      {loadError && (
        <p
          role="alert"
          className="rounded-tile border border-lol-crimson/40 bg-lol-crimson/10 p-3 text-body text-lol-crimson-bright"
        >
          Some statistics could not be loaded: {loadError}
        </p>
      )}
      {hasTiles && <TotalsTiles dashboard={dashboard} period={timePeriod} />}
      {(leading || hasTiles) && (
        <div
          className={`grid grid-cols-1 gap-3 ${hasTiles ? "xl:min-h-[330px]" : ""} ${
            leading && hasTiles
              ? "xl:grid-cols-[1fr_1.35fr_1.2fr]"
              : hasTiles
                ? "xl:grid-cols-[1.35fr_1.2fr]"
                : ""
          }`}
        >
          {leading}
          {hasTiles && <StatTiles dashboard={dashboard} tiles="kda" />}
        </div>
      )}

      <Panel variant="tile" accent="var(--color-lol-win)">
        <HomeHero
          dashboard={chart}
          loading={!chart && !chartError}
          timePeriod={timePeriod}
          champData={champData}
          flat
          chartOnly
        />
      </Panel>

      {!weeksError && <WinRateTrend weeks={weeks} />}

      <div
        className={`grid grid-cols-1 gap-3 ${hasTiles ? "xl:grid-cols-[minmax(0,0.9fr)_minmax(0,2fr)]" : ""}`}
      >
        {hasTiles && <StatTiles dashboard={dashboard} tiles="score" />}
        <div className="flex min-w-0 flex-col [&>section]:flex-1">
          <ActivityHeatmap days={activityRows ?? NO_DAYS} fluid unit={HEATMAP_UNIT[timePeriod]} />
        </div>
      </div>

      <ProfileAugments account={account} timePeriod={timePeriod} />
      <ProfilePlayInsights account={account} timePeriod={timePeriod} />

      <Panel variant="featured">
        <SectionTitle
          aside={
            <Button
              asChild
              variant="ghost"
              className="h-auto p-0 text-title font-semibold text-lol-text hover:bg-transparent hover:text-lol-crimson"
            >
              <Link to="/match-history">Match History →</Link>
            </Button>
          }
        >
          Recent games
        </SectionTitle>
        {loading && matches.length === 0 && (
          <p className="py-8 text-center text-body text-lol-text">Loading matches…</p>
        )}
        {!loading && error && matches.length === 0 && (
          <p className="py-8 text-center text-body text-lol-loss-text">
            Unable to load matches: {error.message}
          </p>
        )}
        {!loading && !error && matches.length === 0 && (
          <p className="py-8 text-center text-body text-lol-text">No games in this selection.</p>
        )}

        {/* Narrower than the Match History tab: MatchCard's own container query picks the two-row layout */}
        {matches.length > 0 && (
          <div className="overflow-x-auto pb-1">
            <div className="@container min-w-[790px]">
              <MatchCardHeader />
              <div className="flex flex-col gap-2">
                {matches.map((match, index) => (
                  <MatchCard
                    // The combined view can list one game once per tracked account
                    key={`${match.game_id}-${index}`}
                    match={match}
                    championName={getChampionName(champData, match.champion_id)}
                    onToggle={toggleOpen}
                    open={openKey === `${match.game_id}:${match.puuid}`}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
