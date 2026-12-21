import { CountUp } from "./CountUp";
import { useState } from "react";
import type { ChampionData, HomeDashboardPayload, HomeTimePeriod } from "../../shared/api";
import { Hint } from "./Hint";
import { ScoreRing } from "./ScoreRing";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { getChampionName } from "../hooks/useChampions";
import { formatCompact, formatDuration, formatNumber, formatTimeAgo } from "../lib/format";

function periodLabel(period: HomeTimePeriod): string {
  if (period === "24h") return "Last 24 hours";
  if (period === "30d") return "Last 30 days";
  if (period === "full") return "All time";
  return "Last 7 days";
}

const OLDEST_AGO: Record<HomeTimePeriod, string> = {
  "24h": "24 HOURS AGO",
  "7d": "7 DAYS AGO",
  "30d": "30 DAYS AGO",
  full: "",
};

function formatPlayTime(seconds: number): string {
  if (seconds < 60) return "less than a minute";
  const minutes = Math.floor(seconds / 60);
  if (seconds < 3600) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function formatAverageGold(gold: number): string {
  return `${formatCompact(gold)} G`;
}

export function HomeHero({
  dashboard,
  loading,
  timePeriod,
  champData,
  flat = false,
  chartOnly = false,
}: {
  dashboard: HomeDashboardPayload | null;
  loading: boolean;
  timePeriod: HomeTimePeriod;
  champData: ChampionData;
  // Drops the corner glow, whose edge shows as a hard box inside a panel
  flat?: boolean;
  // Chart only: drops the totals grid under the chart
  chartOnly?: boolean;
}) {
  const totalGames = dashboard?.summary.totalGames ?? 0;
  const wins = dashboard?.summary.wins ?? 0;
  const losses = dashboard?.summary.losses ?? 0;
  const remakes = dashboard?.summary.remakes ?? 0;
  const winRate = totalGames > 0 ? ((wins / totalGames) * 100).toFixed(1) : "0";
  const recentStreak = dashboard?.summary.recentStreak ?? 0;
  const totalTimeSeconds =
    dashboard?.summary.totalTimeSeconds || dashboard?.summary.totalDuration || 0;

  const recentForm = dashboard?.summary.recentForm ?? [];
  const [hovered, setHovered] = useState<number | null>(null);
  const ribbonData = [...recentForm].reverse();

  return (
    <div
      className={`relative rounded-tile transition-opacity ${
        flat ? "" : "overflow-hidden"
      } ${loading ? "opacity-50" : ""}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-lol-border/50 pb-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div>
            <div className="mb-1 font-display text-caption font-semibold uppercase tracking-wider text-lol-text">
              {periodLabel(timePeriod)}
            </div>
            <div className="flex items-baseline gap-2.5 font-display text-display font-bold leading-none tracking-[-1px]">
              <span className="text-lol-win">
                <CountUp value={formatNumber(wins)} />
              </span>
              <span className="font-medium text-fg-subtle">–</span>
              <span className="text-lol-loss-text">
                <CountUp value={formatNumber(losses)} />
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body text-lol-text">
            <Hint
              text={
                remakes > 0
                  ? `${formatNumber(remakes)} ${remakes === 1 ? "remake" : "remakes"} not counted`
                  : null
              }
            >
              <span>{formatNumber(totalGames)} games played</span>
            </Hint>
            {totalGames > 0 && <span>{formatPlayTime(totalTimeSeconds)} played</span>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <b className="block font-display text-headline font-bold leading-none text-lol-text-bright">
              <CountUp value={`${winRate}%`} />{" "}
              <span className="text-caption tracking-[0.08em]">WIN RATE</span>
            </b>
          </div>
          {recentStreak !== 0 && (
            <span
              className={`rounded-tile border border-white/10 bg-black/20 px-2.5 py-1 font-display text-label font-bold uppercase tracking-wider ${
                recentStreak > 0
                  ? "bg-lol-win/15 text-lol-win"
                  : "bg-lol-loss/15 text-lol-loss-text"
              }`}
            >
              {recentStreak > 0 ? `W${recentStreak}` : `L${Math.abs(recentStreak)}`} STREAK
            </span>
          )}
        </div>
      </div>

      <div
        className="relative mt-6 flex h-24 gap-px border-b border-lol-border/60 pb-px"
        aria-hidden="true"
      >
        <span className="pointer-events-none absolute inset-x-0 top-[60px] border-t border-lol-border" />
        {ribbonData.map((game, i) => {
          // Bars near either end anchor the card to that edge so it never leaves the panel
          const edge =
            i < 9 ? "left-0" : i > ribbonData.length - 10 ? "right-0" : "left-1/2 -translate-x-1/2";
          const kda = (game.kills + game.assists) / Math.max(1, game.deaths);
          const ratingFraction = (game.score ?? 50) / 100;
          // Built for the hovered bar only: 250 hidden cards were most of the Profile page's DOM
          const art = champData[game.champion_id]?.key;
          const tooltip = hovered === i && (
            <span
              className={`pointer-events-none absolute bottom-full z-50 mb-3 block w-[300px] overflow-hidden rounded-card border bg-lol-card text-left ${game.win ? "border-lol-win/50" : "border-lol-loss/50"} ${edge}`}
            >
              <span className="on-art relative isolate flex items-end justify-between gap-2 px-3 pt-10 pb-2">
                {art && (
                  <img
                    src={CHAMPION_SPLASH_URL(art)}
                    alt=""
                    className="absolute inset-0 -z-10 h-full w-full object-cover object-[50%_22%] [mask-image:linear-gradient(180deg,black_45%,transparent)]"
                  />
                )}
                <span className="min-w-0">
                  <span className="block truncate font-display text-title font-bold text-lol-text-bright">
                    {getChampionName(champData, game.champion_id)}
                  </span>
                  <span
                    className={`text-caption font-bold uppercase tracking-widest ${game.win ? "text-lol-win" : "text-lol-loss-text"}`}
                  >
                    {game.win ? "Victory" : "Defeat"}
                  </span>
                </span>
                {game.score != null && <ScoreRing score={game.score} />}
              </span>
              <span className="grid grid-cols-[1.4fr_1fr_1fr] divide-x divide-line border-t border-line text-center tabular-nums">
                <span className="px-2 py-2">
                  <b className="block text-body text-lol-text-bright">
                    {game.kills} / <span className="text-lol-loss-text">{game.deaths}</span> /{" "}
                    {game.assists}
                  </b>
                  <span className="block text-caption text-lol-text">{kda.toFixed(2)} KDA</span>
                </span>
                <span className="px-2 py-2">
                  <b className="block text-body text-lol-text-bright">
                    {formatCompact(game.total_damage_dealt)}
                  </b>
                  <span className="block text-caption text-lol-text">damage</span>
                </span>
                <span className="px-2 py-2">
                  <b className="block text-body text-lol-text-bright">
                    {formatDuration(game.game_duration)}
                  </b>
                  <span className="block text-caption text-lol-text">
                    {formatTimeAgo(game.game_creation + game.game_duration * 1000)}
                  </span>
                </span>
              </span>
            </span>
          );
          return (
            <div
              key={i}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              className="relative z-10 grid min-w-px max-w-[14px] flex-1 grid-rows-[60px_36px]"
            >
              {game.win ? (
                <b
                  className="grow-y row-start-1 self-end rounded-item hover:brightness-125 bg-gradient-to-t from-lol-win/80 to-lol-win"
                  style={{
                    height: `${Math.max(6, Math.round(ratingFraction * 60))}px`,
                  }}
                />
              ) : (
                <b
                  className="grow-y-down row-start-2 self-start rounded-item hover:brightness-125 bg-gradient-to-b from-lol-loss/80 to-lol-loss"
                  style={{
                    height: `${Math.max(4, Math.round(ratingFraction * 36))}px`,
                  }}
                />
              )}
              {tooltip}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between gap-3 text-caption text-fg-subtle">
        <span>OLDEST{OLDEST_AGO[timePeriod] && ` (${OLDEST_AGO[timePeriod]})`}</span>
        <span className="text-center">WINS ABOVE AXIS / LOSSES BELOW</span>
        <span>LATEST</span>
      </div>

      {!chartOnly && (
        <div className="mt-5 grid grid-cols-1 divide-y divide-white/10 border-t border-lol-border/40 pt-1 sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
          <div className="px-3 py-3 first:pl-0">
            <span className="block text-label font-bold uppercase tracking-wider text-lol-text">
              Kills / Deaths / Assists
            </span>
            <b className="mt-1 block font-display text-section font-bold tabular-nums">
              <span className="text-lol-text-bright">
                {formatNumber(dashboard?.summary.totalKills ?? 0)}
              </span>
              <span className="text-fg-subtle"> / </span>
              <span className="text-lol-loss-text">
                {formatNumber(dashboard?.summary.totalDeaths ?? 0)}
              </span>
              <span className="text-fg-subtle"> / </span>
              <span className="text-lol-assist">
                {formatNumber(dashboard?.summary.totalAssists ?? 0)}
              </span>
            </b>
          </div>
          <div className="px-3 py-3">
            <span className="block text-label font-bold uppercase tracking-wider text-lol-text">
              AVG KDA RATIO
            </span>
            <b className="mt-1 block font-display text-section font-bold tabular-nums text-lol-text-bright">
              {(dashboard?.summary.avgKda ?? 0).toFixed(2)} : 1
            </b>
          </div>
          <div className="px-3 py-3">
            <span className="block text-label font-bold uppercase tracking-wider text-lol-text">
              AVG DAMAGE TO CHAMPS
            </span>
            <b className="mt-1 block font-display text-section font-bold tabular-nums text-lol-text-bright">
              {dashboard?.summary.statsEligibleGames
                ? formatNumber(Math.round(dashboard.summary.avgDamageDealt))
                : "—"}
            </b>
          </div>
          <div className="px-3 py-3 last:pr-0">
            <span className="block text-label font-bold uppercase tracking-wider text-lol-text">
              AVG CS / GOLD
            </span>
            <b className="mt-1 block font-display text-section font-bold tabular-nums text-lol-text-bright">
              {dashboard?.summary.statsEligibleGames
                ? `${formatNumber(Math.round(dashboard.summary.avgCs))} CS`
                : "—"}
              {dashboard?.summary.statsEligibleGames && (
                <span className="text-fg-subtle">
                  {" "}
                  • {formatAverageGold(dashboard.summary.avgGold)}
                </span>
              )}
            </b>
          </div>
        </div>
      )}
    </div>
  );
}
