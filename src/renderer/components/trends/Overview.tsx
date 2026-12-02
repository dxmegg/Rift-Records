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
  standouts,
  winRateGrade,
  type Grade,
  type Period,
  type PeriodUnit,
} from "../../lib/trendStats";
import ChampionIcon from "../ChampionIcon";
import { type SeriesPoint } from "../TimeSeriesChart";
import { SmoothChart } from "../ui/chart";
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

// "▲ 3.2 pp above your average (56%)": the arrow and number in the colour of the direction
function Delta({
  value,
  to,
  what,
  unit,
  digits,
  shown,
}: {
  value: number;
  to: number;
  what: string;
  unit: string;
  digits: number;
  shown: string;
}) {
  const up = value >= to;
  return (
    <div>
      <b style={{ color: up ? "var(--theme-win)" : "var(--theme-loss)" }}>
        {up ? "▲" : "▼"} {Math.abs(value - to).toFixed(digits)}
        {unit}
      </b>{" "}
      {up ? "above" : "below"} {what} <span className="text-lol-text">({shown})</span>
    </div>
  );
}

function GamesDetail({ games, wins }: { games: number; wins: number }) {
  return (
    <>
      {formatNumber(games)} games · <b className="text-lol-win">{wins}W</b>–
      <b className="text-lol-loss">{games - wins}L</b>
    </>
  );
}

function Stat({
  label,
  value,
  note,
  color = "var(--theme-text-bright)",
}: {
  label: string;
  value: string;
  note?: string;
  color?: string;
}) {
  return (
    <div className="rounded-xl border border-lol-border/40 bg-black/25 px-3 py-2 text-center">
      <div className="text-[12px] font-bold uppercase tracking-widest text-lol-gold">{label}</div>
      <div className="font-display text-[20px] font-bold leading-tight" style={{ color }}>
        {value}
      </div>
      {note && <div className="text-[13px] text-lol-text">{note}</div>}
    </div>
  );
}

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

  const scoredTotal = periods.reduce((sum, p) => sum + p.scored, 0);
  const overall =
    metric === "winRate"
      ? average
      : metric === "score"
        ? scoredTotal
          ? periods.reduce((sum, p) => sum + p.scoreSum, 0) / scoredTotal
          : null
        : kdaOf(
            periods.reduce((sum, p) => sum + p.kills, 0),
            periods.reduce((sum, p) => sum + p.deaths, 0),
            periods.reduce((sum, p) => sum + p.assists, 0),
          );
  const unitText = metric === "winRate" ? " pp" : "";
  const digits = metric === "kda" ? 2 : 1;
  const points: SeriesPoint[] = periods.map((p, i) => {
    const value = valueOf(p);
    const before = i > 0 && periods[i - 1].games > 0 ? valueOf(periods[i - 1]) : null;
    const delta = (to: number, what: string) =>
      value == null ? null : (
        <Delta
          value={value}
          to={to}
          what={what}
          unit={unitText}
          digits={digits}
          shown={format(to)}
        />
      );
    return {
      compare:
        value == null ? undefined : (
          <>
            {overall != null && delta(overall, "your average")}
            {before != null && delta(before, `the previous ${unit}`)}
          </>
        ),
      label: periodLabel(p, unit),
      games: p.games,
      value,
      faded: p.games < MIN_GAMES,
      color: value == null ? undefined : gradeFor(value).color,
      detail: <GamesDetail games={p.games} wins={p.wins} />,
    };
  });
  const values = points.map((p) => p.value).filter((v): v is number => v != null);
  // The scale is narrowed to what was played, so the differences show
  const margin = metric === "winRate" ? 10 : 1;
  const yMin = values.length ? Math.max(0, Math.floor(Math.min(...values) - margin)) : 0;
  const yMax = values.length
    ? Math.min(metric === "winRate" ? 100 : 30, Math.ceil(Math.max(...values) + margin))
    : 1;

  const counted = periods.filter((p) => p.games > 0 && valueOf(p) != null).length;
  const above = periods.filter((p) => {
    const v = valueOf(p);
    return p.games > 0 && v != null && overall != null && v > overall;
  }).length;
  const busiest = periods.reduce<Period | null>(
    (top, p) => (p.games > 0 && (!top || p.games > top.games) ? p : top),
    null,
  );
  const totalGames = periods.reduce((sum, p) => sum + p.games, 0);
  const format0 = (v: number) => `${v.toFixed(0)}%`;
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
      info={
        metric === "rolling"
          ? `Win rate of the last ${ROLLING_GAMES} games after every game. Hover a point for the details.`
          : `Hover a point for the games behind it, the difference to your average and the previous ${unit}. The dashed line is your average for the whole range.`
      }
      note={
        <span className="flex flex-wrap gap-1">
          {METRICS.map((m) => (
            <button
              type="button"
              key={m.value}
              aria-pressed={metric === m.value}
              onClick={() => setMetric(m.value)}
              className={`rounded-md px-2.5 py-1 text-[14px] font-semibold transition-colors ${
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
          <SmoothChart
            points={rolling.map((p) => ({
              label: shortDate(new Date(p.time)),
              games: 0,
              value: p.rate,
              color: winRateGrade(p.rate).color,
              detail: `win rate of the ${ROLLING_GAMES} games up to here`,
              compare: (
                <Delta
                  value={p.rate}
                  to={average}
                  what="your average"
                  unit=" pp"
                  digits={1}
                  shown={`${average.toFixed(0)}%`}
                />
              ),
            }))}
            yMin={0}
            yMax={100}
            ticks={[0, 25, 50, 75, 100]}
            refValue={average}
            format={(v) => `${v.toFixed(0)}%`}
            height={CHART_HEIGHT}
            area
          />
        )
      ) : metric === "kills" ? (
        <SmoothChart
          points={linePoints}
          lines={lines}
          yMin={0}
          yMax={linesMax}
          ticks={[0, linesMax / 2, linesMax]}
          format={(v) => v.toFixed(0)}
          height={CHART_HEIGHT}
        />
      ) : (
        <SmoothChart
          points={points}
          yMin={yMin}
          yMax={yMax}
          ticks={[yMin, (yMin + yMax) / 2, yMax]}
          refValue={metric === "winRate" ? average : undefined}
          format={format}
          height={CHART_HEIGHT}
          area
        />
      )}
      <div className="mt-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-[14px] text-lol-text">
          {metric === "kills" ? (
            lines.map((line) => (
              <span key={line.label} className="inline-flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: line.color }} />
                {line.label} per game
              </span>
            ))
          ) : (
            <span className="inline-flex items-center gap-2">
              <i className="block w-5 border-t border-dashed border-[var(--theme-text)]/60" />
              {metric === "rolling"
                ? "win rate"
                : METRICS.find((m) => m.value === metric)?.label}{" "}
              over the whole range:{" "}
              <b className="text-lol-text-bright">
                {overall != null
                  ? metric === "rolling"
                    ? format0(average)
                    : format(overall)
                  : "—"}
              </b>{" "}
              ({formatNumber(totalGames)} games)
            </span>
          )}
        </div>
        {metric !== "rolling" && metric !== "kills" && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat
              label={`Best ${unit}`}
              color="var(--theme-win)"
              value={best ? format(best.value) : "—"}
              note={best ? periodLabel(best.period, unit) : undefined}
            />
            <Stat
              label={`Worst ${unit}`}
              color="var(--theme-loss)"
              value={worst ? format(worst.value) : "—"}
              note={worst ? periodLabel(worst.period, unit) : undefined}
            />
            <Stat
              label={`${unit}s above average`}
              value={`${above} of ${counted}`}
              note={overall != null ? `better than ${format(overall)}` : undefined}
            />
            <Stat
              label={`Busiest ${unit}`}
              value={busiest ? `${formatNumber(busiest.games)} games` : "—"}
              note={busiest ? periodLabel(busiest, unit) : undefined}
            />
          </div>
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
                <span className="text-[12px] uppercase tracking-wider text-lol-gold">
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

function RecentForm({ data, average }: { data: TrendsData; average: number }) {
  const { streaks } = data;
  const champData = useChampionData();
  const navigate = useNavigate();
  const games = [...streaks.recentGames].reverse();
  const wins = games.filter((game) => game.win).length;
  const winRate = rate(wins, games.length);
  const current = streaks.currentStreak;
  const scores = games.flatMap((g) => (g.score == null ? [] : [g.score]));
  const avgScore = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const picks = new Map<number, number>();
  for (const g of games) picks.set(g.championId, (picks.get(g.championId) ?? 0) + 1);
  const favourite = [...picks].sort((a, b) => b[1] - a[1])[0];
  const perChampion = new Map<number, { games: number; wins: number }>();
  for (const g of games) {
    const row = perChampion.get(g.championId) ?? { games: 0, wins: 0 };
    perChampion.set(g.championId, { games: row.games + 1, wins: row.wins + (g.win ? 1 : 0) });
  }
  // Two games is the least that says anything about a champion in a stretch this short
  const { best, worst } = standouts(
    [...perChampion].map(([id, row]) => ({ label: getChampionName(champData, id), ...row })),
    winRate,
    2,
  );
  const running = rollingWinRate(
    games.map((g) => ({ owner: "", time: g.playedAt, duration: 0, win: g.win ? 1 : 0 })),
    10,
  );

  const figure = (label: string, value: string, style?: CSSProperties, hint?: string) => (
    <div className="flex items-baseline gap-2" title={hint}>
      <b className="font-display text-[24px] tabular-nums text-lol-text-bright" style={style}>
        {value}
      </b>
      <span className="text-[14px] text-lol-text">{label}</span>
    </div>
  );
  const vsPeriod = winRate - average;

  return (
    <Tile
      title="Recent form"
      note={`last ${games.length} games`}
      info="Newest first; the gold frame is the latest game. Win rate is compared with the whole selected range. Best and worst champion need at least 2 games in this stretch."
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
          `KDA · ${kdaGrade(streaks.recentAvgKda).label}`,
          streaks.recentAvgKda.toFixed(2),
          graded(kdaGrade(streaks.recentAvgKda)),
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
      <div className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-2 text-[15px] text-lol-text">
        <span>
          <b className={vsPeriod >= 0 ? "text-lol-win" : "text-lol-loss"}>
            {vsPeriod >= 0 ? "▲" : "▼"} {Math.abs(vsPeriod).toFixed(1)} pp
          </b>{" "}
          vs the range ({average.toFixed(0)}%)
        </span>
        {best && (
          <span>
            best: <b className="text-lol-win">{best.label}</b> {best.wins}/{best.games}
          </span>
        )}
        {worst && (
          <span>
            worst: <b className="text-lol-loss">{worst.label}</b> {worst.wins}/{worst.games}
          </span>
        )}
        {running.length > 1 && (
          <span className="flex items-center gap-2">
            rolling 10
            <svg
              viewBox="0 0 100 24"
              preserveAspectRatio="none"
              className="h-8 w-40"
              aria-hidden="true"
            >
              <polyline
                fill="none"
                stroke="var(--theme-accent)"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                points={running
                  .map((p, i) => `${(i / (running.length - 1)) * 100},${24 - (p.rate / 100) * 24}`)
                  .join(" ")}
              />
            </svg>
            <b className="text-lol-text-bright">{running[running.length - 1].rate.toFixed(0)}%</b>
          </span>
        )}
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
                  className={`w-full py-0.5 text-center font-display text-[12px] font-bold tracking-[0.2em] text-white ${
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
      <RecentForm data={data} average={average} />
    </div>
  );
}
