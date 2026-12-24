import { ChampionCard, LeaderTile } from "./ChampionMeta";
import { QualityModeContext } from "./QualityValue";
import { qualityMode } from "../../shared/queues";
import { useActiveMode } from "../hooks/useActiveMode";
import { modeHasAugments } from "../lib/dataMode";
import { formatCompact } from "../lib/format";
import { useCallback, useState, type ReactNode } from "react";
import type { MatchListItem } from "../../shared/api";
import { Link, useNavigate } from "react-router-dom";
import type {
  ActivityHeatmapDay,
  ChampionData,
  ChampionStats,
  ChampionWeeklyWinRate,
  HomeDashboardPayload,
  HomeTimePeriod,
} from "../../shared/api";
import { Button } from "@/components/ui/button";
import { getChampionName } from "../hooks/useChampions";
import { formatNumber } from "../lib/format";
import { useScopedIpc } from "../hooks/useIpc";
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

// Section headline as on Champions: the subject bright, the rest muted
function Heading({ lead, rest }: { lead: string; rest: string }) {
  return (
    <h2 className="pt-3 text-section font-semibold tracking-[-0.044em] text-lol-text-bright">
      {lead} <span className="text-lol-text">{rest}</span>
    </h2>
  );
}

// The most played champions as cards, then each career total with the champions behind it
function CareerChampions({ rows, dashboard }: { rows: ChampionStats[]; dashboard: DashboardData }) {
  const navigate = useNavigate();
  const open = (id: number) => navigate(`/champions/${id}`);
  const totals: [string, number, (c: ChampionStats) => number][] = [
    ["Kills", dashboard.totalKills, (c) => c.kills],
    ["Assists", dashboard.totalAssists, (c) => c.assists],
    ["Damage", dashboard.damageDealtTotal, (c) => c.avg_damage * c.games],
    ["Gold", dashboard.goldTotal, (c) => c.avg_gold * c.games],
  ];
  const played = [...rows].sort((a, b) => b.games - a.games).slice(0, 6);
  return (
    <>
      <Heading lead="Your champions." rest="The ones you play most." />
      <div className="grid grid-cols-3 gap-3 xl:grid-cols-6">
        {played.map((c, index) => (
          <ChampionCard
            key={c.champion_id}
            champion={c}
            rank={index + 1}
            onOpen={() => open(c.champion_id)}
          />
        ))}
      </div>
      <Heading lead="Your career." rest="Every total, and who earned it." />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {totals.map(([label, total, pick]) => {
          const top = [...rows].sort((a, b) => pick(b) - pick(a)).slice(0, 5);
          const best = top[0] ? pick(top[0]) : 0;
          return (
            <LeaderTile
              key={label}
              title={`${label} · ${formatNumber(total)}`}
              rows={top.map((c) => ({
                champion: c,
                value: formatCompact(pick(c)),
                caption: `${formatNumber(c.games)} ${c.games === 1 ? "game" : "games"}`,
                ratio: best > 0 ? pick(c) / best : 0,
              }))}
              onOpen={open}
            />
          );
        })}
      </div>
    </>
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
  const [mode] = useActiveMode();
  const { matches, loading, error } = useMatches({ queue, account, timePeriod }, RECENT_GAMES);
  // One match open at a time; the combined view can list a game once per account
  const [openKey, setOpenKey] = useState<string | null>(null);
  const toggleOpen = useCallback((match: MatchListItem) => {
    const key = `${match.game_id}:${match.puuid}`;
    setOpenKey((current) => (current === key ? null : key));
  }, []);

  const { data: chart, error: chartError } = useScopedIpc<HomeDashboardPayload>(
    () => window.api.getHomeDashboard(account, timePeriod, queue),
    [account, timePeriod, queue],
  );
  const { data: activityRows, error: activityError } = useScopedIpc<ActivityHeatmapDay[]>(
    () => window.api.getActivityHeatmap(account, timePeriod, queue),
    [account, timePeriod, queue],
  );

  const { data: weeks, error: weeksError } = useScopedIpc<ChampionWeeklyWinRate[]>(
    () => window.api.getChampionWeeklyWinRate(null, account, queue, undefined, timePeriod),
    [account, timePeriod, queue],
  );

  const { data: champions, error: championsError } = useScopedIpc<ChampionStats[]>(
    () => window.api.getChampionStats(undefined, queue, account, timePeriod),
    [queue, account, timePeriod],
  );

  const hasTiles = dashboard !== null && dashboard.totalGames > 0;
  // A failed panel says so instead of vanishing or staying dimmed
  const loadError = dashboardError ?? chartError ?? activityError ?? weeksError ?? championsError;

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
      {hasTiles && champions && champions.length > 0 && (
        <QualityModeContext.Provider value={qualityMode(queue)}>
          <CareerChampions rows={champions} dashboard={dashboard} />
        </QualityModeContext.Provider>
      )}
      {(leading || hasTiles) && <Heading lead="Your numbers." rest="How you fight." />}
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

      <Heading lead="Your form." rest="How it has been going." />
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2 [&>section]:min-w-0">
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
      </div>

      <div
        className={`grid grid-cols-1 gap-3 ${hasTiles ? "xl:grid-cols-[minmax(0,0.9fr)_minmax(0,2fr)]" : ""}`}
      >
        {hasTiles && <StatTiles dashboard={dashboard} tiles="score" />}
        <div className="flex min-w-0 flex-col [&>section]:flex-1">
          <ActivityHeatmap days={activityRows ?? NO_DAYS} fluid unit={HEATMAP_UNIT[timePeriod]} />
        </div>
      </div>

      {modeHasAugments(mode) && <ProfileAugments account={account} timePeriod={timePeriod} />}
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
