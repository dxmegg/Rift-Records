import type { CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import type { TrendsData } from "../../../shared/api";
import { getChampionName, useChampionData } from "../../hooks/useChampions";
import { useViewState } from "../../hooks/useViewState";
import { formatNumber } from "../../lib/format";
import {
  kdaGrade,
  MIN_GAMES,
  rollingWinRate,
  scoreGrade,
  winRateGrade,
  type Grade,
  type Period,
  type PeriodUnit,
} from "../../lib/trendStats";
import ChampionIcon from "../ChampionIcon";
import { TimeSeriesChart, type SeriesPoint } from "../TimeSeriesChart";
import { Empty, Hover, kdaOf, rate, ROW, Tile } from "./shared";

const shortDate = (date: Date) =>
  date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const periodLabel = (period: Period, unit: PeriodUnit) =>
  unit !== "month"
    ? shortDate(period.start)
    : period.start.toLocaleDateString("en-US", { month: "short", year: "2-digit" });

type Metric = "winRate" | "rolling" | "score" | "kda" | "kills";
const ROLLING_GAMES = 20;
const METRICS: { value: Metric; label: string }[] = [
  { value: "winRate", label: "Win rate" },
  { value: "rolling", label: `Last ${ROLLING_GAMES} games` },
  { value: "score", label: "Score" },
  { value: "kda", label: "KDA" },
  { value: "kills", label: "K / D / A" },
];
const CHART_HEIGHT = 290;

// Text in the colour of its grade; the very top of a scale glows
const graded = ({ color, glow }: Grade): CSSProperties => ({
  color,
  textShadow: glow ? `0 0 10px ${color}` : undefined,
});

function OverTime({
  periods,
  unit,
  data,
  average,
}: {
  periods: Period[];
  unit: PeriodUnit;
  data: TrendsData;
  average: number;
}) {
  const [metric, setMetric] = useViewState<Metric>("trends.metric", "winRate");
  const valueOf = (p: Period): number | null => {
    if (metric === "winRate") return rate(p.wins, p.games);
    if (metric === "score") return p.scored ? p.scoreSum / p.scored : null;
    return kdaOf(p.kills, p.deaths, p.assists);
  };
  const format = (v: number) =>
    metric === "winRate" ? `${v.toFixed(0)}%` : v.toFixed(metric === "score" ? 1 : 2);
  const gradeFor = metric === "winRate" ? winRateGrade : metric === "score" ? scoreGrade : kdaGrade;

  const extreme = (direction: 1 | -1) =>
    periods.reduce<{ period: Period; value: number } | null>((found, period) => {
      const value = valueOf(period);
      if (value == null || period.games < MIN_GAMES) return found;
      return !found || (value - found.value) * direction > 0 ? { period, value } : found;
    }, null);
  const best = extreme(1);
  const worst = extreme(-1);

  const points: SeriesPoint[] = periods.map((p) => {
    const value = valueOf(p);
    return {
      label: periodLabel(p, unit),
      games: p.games,
      value,
      faded: p.games < MIN_GAMES,
      color: value == null ? undefined : gradeFor(value).color,
      detail: `${p.games} games · ${p.wins}W–${p.games - p.wins}L`,
    };
  });
  const values = points.map((p) => p.value).filter((v): v is number => v != null);
  // The scale is narrowed to what was played, so the differences show
  const margin = metric === "winRate" ? 10 : 1;
  const yMin = values.length ? Math.max(0, Math.floor(Math.min(...values) - margin)) : 0;
  const yMax = values.length
    ? Math.min(metric === "winRate" ? 100 : 30, Math.ceil(Math.max(...values) + margin))
    : 1;

  const perGame = (pick: (p: Period) => number) => periods.map((p) => pick(p) / p.games);
  const lines = [
    { label: "Kills", color: "var(--theme-win)", values: perGame((p) => p.kills) },
    { label: "Deaths", color: "var(--theme-loss)", values: perGame((p) => p.deaths) },
    { label: "Assists", color: "var(--theme-assist)", values: perGame((p) => p.assists) },
  ];
  const linesMax = Math.max(5, Math.ceil(Math.max(0, ...lines.flatMap((l) => l.values)) / 5) * 5);
  const linePoints: SeriesPoint[] = periods.map((p, i) => ({
    ...points[i],
    detail: (
      <>
        {lines.map((line) => (
          <div key={line.label} style={{ color: line.color }}>
            {line.label} {line.values[i].toFixed(1)}
          </div>
        ))}
        <div>{points[i].detail}</div>
      </>
    ),
  }));
  const rolling = rollingWinRate(data.timeline, ROLLING_GAMES);

  return (
    <Tile
      title="Over time"
      className="xl:col-span-7"
      note={
        <span className="flex flex-wrap gap-1">
          {METRICS.map((m) => (
            <button
              type="button"
              key={m.value}
              aria-pressed={metric === m.value}
              onClick={() => setMetric(m.value)}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                metric === m.value
                  ? "bg-lol-crimson text-white"
                  : "text-lol-text hover:text-lol-text-bright"
              }`}
            >
              {m.label}
            </button>
          ))}
        </span>
      }
    >
      {periods.length === 0 ? (
        <Empty />
      ) : metric === "rolling" ? (
        rolling.length < 2 ? (
          <Empty text={`Needs more than ${ROLLING_GAMES} games in this period`} />
        ) : (
          <TimeSeriesChart
            points={rolling.map((p) => ({
              label: shortDate(new Date(p.time)),
              games: 0,
              value: p.rate,
              detail: `last ${ROLLING_GAMES} games`,
            }))}
            yMin={0}
            yMax={100}
            ticks={[0, 25, 50, 75, 100]}
            refValue={average}
            refLabel={`average ${average.toFixed(0)}%`}
            format={(v) => `${v.toFixed(0)}%`}
            height={CHART_HEIGHT}
            area
          />
        )
      ) : metric === "kills" ? (
        <TimeSeriesChart
          points={linePoints}
          lines={lines}
          yMin={0}
          yMax={linesMax}
          ticks={[0, linesMax / 2, linesMax]}
          format={(v) => v.toFixed(0)}
          height={CHART_HEIGHT}
        />
      ) : (
        <TimeSeriesChart
          points={points}
          yMin={yMin}
          yMax={yMax}
          ticks={[yMin, (yMin + yMax) / 2, yMax]}
          refValue={metric === "winRate" ? average : undefined}
          refLabel={metric === "winRate" ? `average ${average.toFixed(0)}%` : undefined}
          format={format}
          height={CHART_HEIGHT}
          area
        />
      )}
      <div className="mt-1 flex flex-wrap justify-center gap-4 text-[11px] text-lol-text">
        {metric === "kills" &&
          lines.map((line) => (
            <span key={line.label} className="inline-flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full" style={{ backgroundColor: line.color }} />
              {line.label} per game
            </span>
          ))}
        {metric === "rolling" ? (
          <span>win rate of the last {ROLLING_GAMES} games after every game</span>
        ) : (
          <>
            {best && (
              <span>
                best {unit}:{" "}
                <b className="text-lol-text-bright">{periodLabel(best.period, unit)}</b>{" "}
                {format(best.value)}
              </span>
            )}
            {worst && (
              <span>
                worst {unit}:{" "}
                <b className="text-lol-text-bright">{periodLabel(worst.period, unit)}</b>{" "}
                {format(worst.value)}
              </span>
            )}
            <span>hover a point for the games behind it</span>
          </>
        )}
      </div>
    </Tile>
  );
}

export type Takeaway = {
  kind: string;
  title: string;
  games: number;
  value: number;
  delta: number;
};

// The page's findings in words, so nobody has to read every chart to get them
function Takeaways({ items, average }: { items: Takeaway[]; average: number }) {
  return (
    <Tile
      title="What stands out"
      note={`compared with your ${average.toFixed(0)}%`}
      className="xl:col-span-5"
    >
      {items.length === 0 ? (
        <Empty />
      ) : (
        <div className="grid flex-1 grid-cols-2 gap-2">
          {items.map((item) => {
            const good = item.delta >= 0;
            return (
              <div
                key={item.kind}
                className={`flex min-w-0 flex-col justify-center px-3 py-2 ${ROW}`}
                style={{ boxShadow: `inset 5px 0 0 var(${good ? "--theme-win" : "--theme-loss"})` }}
              >
                <span className="text-[11px] uppercase tracking-wider text-lol-gold">
                  {item.kind}
                </span>
                <b className="truncate font-display text-[16px] text-lol-text-bright">
                  {item.title}
                </b>
                <div className="flex items-baseline justify-between gap-2">
                  <b
                    className="font-display text-[24px] tabular-nums"
                    style={graded(winRateGrade(item.value))}
                  >
                    {item.value.toFixed(0)}%
                  </b>
                  <b
                    className={`text-[14px] tabular-nums ${good ? "text-lol-win" : "text-lol-loss"}`}
                  >
                    {item.delta > 0 ? "+" : ""}
                    {item.delta.toFixed(0)}
                  </b>
                </div>
                <span className="text-[12px] text-lol-text">{formatNumber(item.games)} games</span>
              </div>
            );
          })}
        </div>
      )}
    </Tile>
  );
}

function RecentForm({ data }: { data: TrendsData }) {
  const { streaks } = data;
  const champData = useChampionData();
  const navigate = useNavigate();
  const games = [...streaks.last20Games].reverse();
  const wins = games.filter((game) => game.win).length;
  const winRate = rate(wins, games.length);
  const current = streaks.currentStreak;
  const scores = games.flatMap((g) => (g.score == null ? [] : [g.score]));
  const avgScore = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const picks = new Map<number, number>();
  for (const g of games) picks.set(g.championId, (picks.get(g.championId) ?? 0) + 1);
  const favourite = [...picks].sort((a, b) => b[1] - a[1])[0];

  const figure = (label: string, value: string, style?: CSSProperties, hint?: string) => (
    <div className="flex items-baseline gap-2" title={hint}>
      <b className="font-display text-[24px] tabular-nums text-lol-text-bright" style={style}>
        {value}
      </b>
      <span className="text-[12px] text-lol-text">{label}</span>
    </div>
  );

  return (
    <Tile
      title="Recent form"
      note={`last ${games.length} games · newest first (gold frame)`}
      className="xl:col-span-12"
    >
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
        <b className="font-display text-[24px]">
          <span className="text-lol-win">{wins}W</span>{" "}
          <span className="text-lol-loss">{games.length - wins}L</span>
        </b>
        {figure("win rate", `${winRate.toFixed(0)}%`, graded(winRateGrade(winRate)))}
        {figure(
          "avg score",
          avgScore == null ? "—" : avgScore.toFixed(1),
          avgScore == null ? undefined : graded(scoreGrade(avgScore)),
          avgScore == null ? undefined : scoreGrade(avgScore).label,
        )}
        {figure(
          `KDA · ${kdaGrade(streaks.last20AvgKda).label}`,
          streaks.last20AvgKda.toFixed(2),
          graded(kdaGrade(streaks.last20AvgKda)),
        )}
        {figure(
          "current streak",
          current.type ? `${current.count}${current.type}` : "—",
          { color: current.type === "L" ? "var(--theme-loss)" : "var(--theme-win)" },
          `Longest: ${streaks.maxWinStreak} wins, ${streaks.maxLossStreak} losses`,
        )}
        {favourite &&
          figure(`most picked ×${favourite[1]}`, getChampionName(champData, favourite[0]))}
        <div className="flex h-2.5 min-w-[120px] flex-1 overflow-hidden rounded-full bg-lol-loss">
          <div className="bg-lol-win" style={{ width: `${winRate}%` }} />
        </div>
      </div>
      <div
        className="mt-4 grid grid-cols-5 gap-2.5 xl:grid-cols-10"
        role="group"
        aria-label="Latest games"
      >
        {games.map((game, index) => {
          const name = getChampionName(champData, game.championId);
          const result = game.win ? "Victory" : "Defeat";
          const kda = kdaOf(game.kills, game.deaths, game.assists);
          const line = `${game.kills}/${game.deaths}/${game.assists}`;
          const date = new Date(game.playedAt).toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
          });
          return (
            // The combined view can list one game once per tracked account
            <Hover
              key={`${game.gameId}-${index}`}
              tip={
                <>
                  <b>{name}</b> · {result}
                  <div>
                    {kda.toFixed(2)} KDA · {kdaGrade(kda).label}
                  </div>
                  <div className="text-lol-text">{date} · click to open</div>
                </>
              }
            >
              <button
                type="button"
                aria-label={`${name}, ${result}, ${line}, ${date}`}
                onClick={() => navigate(`/match/${game.gameId}`)}
                className={`flex min-w-0 flex-col items-center overflow-hidden rounded-xl border-2 pb-2.5 transition-[filter] hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson/60 ${
                  game.win ? "bg-lol-win/10" : "bg-lol-loss/10"
                } ${index === 0 ? "border-[var(--theme-gold)]" : "border-transparent"}`}
              >
                <span
                  className={`w-full py-0.5 text-center font-display text-[11px] font-bold tracking-[0.2em] text-white ${
                    game.win ? "bg-lol-win" : "bg-lol-loss"
                  }`}
                >
                  {game.win ? "WIN" : "LOSS"}
                </span>
                <span className="mt-2.5">
                  <ChampionIcon championId={game.championId} size={44} />
                </span>
                <span className="mt-1.5 w-full truncate px-1 text-center text-[12px] text-lol-text-bright">
                  {name}
                </span>
                <b className="mt-1 text-[13px] tabular-nums text-lol-text-bright">{line}</b>
                <b className="text-[12px] tabular-nums" style={graded(kdaGrade(kda))}>
                  {kda.toFixed(2)} KDA
                </b>
                <b
                  className="mt-1 text-[15px] tabular-nums"
                  style={game.score == null ? undefined : graded(scoreGrade(game.score))}
                >
                  {game.score == null ? "—" : `★ ${game.score.toFixed(1)}`}
                </b>
                <span className="mt-1 h-1.5 w-4/5 overflow-hidden rounded-full bg-white/[0.08]">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${(game.score ?? 0) * 10}%`,
                      backgroundColor: scoreGrade(game.score ?? 0).color,
                    }}
                  />
                </span>
              </button>
            </Hover>
          );
        })}
      </div>
    </Tile>
  );
}

export function Overview({
  data,
  periods,
  unit,
  takeaways,
  average,
}: {
  data: TrendsData;
  periods: Period[];
  unit: PeriodUnit;
  takeaways: Takeaway[];
  average: number;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
      <OverTime periods={periods} unit={unit} data={data} average={average} />
      <Takeaways items={takeaways} average={average} />
      <RecentForm data={data} />
    </div>
  );
}
