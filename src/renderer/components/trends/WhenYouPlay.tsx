import type { TrendsData, TrendsRange } from "../../../shared/api";
import { TRENDS_RANGE_DAYS } from "../../../shared/trendsRange";
import { formatNumber, formatPlaytime, formatTimeAgo } from "../../lib/format";
import { activityGrid, activityStats, type ActivityCell, MIN_GAMES } from "../../lib/trendStats";
import { TipBody } from "../TimeSeriesChart";
import { useQualityMode } from "../QualityValue";
import { rateColor } from "../TrendRate";
import { Figure } from "../TrendsView";
import { Delta, Hover, rate, Tile, WinLoss } from "./shared";

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAY_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const BLOCKS = Array.from({ length: 12 }, (_, i) => i * 2);
const GRID =
  "grid grid-cols-[44px_repeat(12,minmax(0,1fr))_8px_minmax(0,1.2fr)] items-stretch gap-1";
// Day and hour colour: from SPREAD points under your average to SPREAD over it, faint to full green
const SPREAD = 15;
const green = (pct: number) => `color-mix(in srgb, var(--theme-win) ${pct}%, transparent)`;
const FAINT = "color-mix(in srgb, var(--theme-text) 8%, transparent)";

type Count = { games: number; wins: number };
const sum = (cells: Count[]) =>
  cells.reduce((all, c) => ({ games: all.games + c.games, wins: all.wins + c.wins }), {
    games: 0,
    wins: 0,
  });

const dateOf = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("en-GB", { month: "short", day: "numeric" });

// Win rate against the average, or why there is none
function RateCompare({ count, average }: { count: Count; average: number }) {
  const value = rate(count.wins, count.games);
  if (count.games === 0) return null;
  if (count.games < MIN_GAMES) return <span className="text-lol-text">too few games to judge</span>;
  return (
    <Delta
      value={value}
      to={average}
      what="your average"
      unit=" pp"
      digits={1}
      shown={`${average.toFixed(0)}%`}
    />
  );
}

function background({ games, wins }: Count, average: number) {
  if (games < MIN_GAMES) return FAINT;
  const t = Math.min(1, Math.max(0, (rate(wins, games) - average + SPREAD) / (2 * SPREAD)));
  return green(10 + t * 75);
}

function Cell({
  count,
  label,
  total,
  average,
  allGames,
}: {
  count: Count;
  label: string;
  total?: boolean;
  average: number;
  allGames: number;
}) {
  const quality = useQualityMode();
  const { games, wins } = count;
  const value = rate(wins, games);
  const thin = games < MIN_GAMES;
  return (
    <Hover
      tip={
        <TipBody
          title={label}
          value={games ? `${value.toFixed(0)}%` : "No games"}
          valueColor={games && !thin ? rateColor(value, games, quality) : undefined}
          compare={<RateCompare count={count} average={average} />}
          detail={
            games > 0 && (
              <>
                <WinLoss games={games} wins={wins} /> · {((games / allGames) * 100).toFixed(1)}% of
                all your games
              </>
            )
          }
        />
      }
    >
      <div
        className={`flex h-12 min-w-0 flex-col items-center justify-center rounded-tile leading-tight hover:ring-2 hover:ring-[var(--theme-text-bright)]/60 ${total ? "ring-1 ring-[var(--theme-gold)]/50" : ""}`}
        style={{ background: background(count, average) }}
      >
        {games > 0 && (
          <>
            <b
              className={`text-title font-mono tabular-nums ${thin ? "text-lol-text" : "text-lol-text-bright"}`}
            >
              {value.toFixed(0)}%
            </b>
            <span className="text-caption font-mono tabular-nums text-lol-text">
              {formatNumber(games)}
            </span>
          </>
        )}
      </div>
    </Hover>
  );
}

function DayHour({ data }: { data: TrendsData["dayHourMatrix"] }) {
  const block = (weekday: number | null, start: number | null) =>
    sum(
      data.filter(
        (c) =>
          (weekday == null || c.weekday === weekday) &&
          (start == null || c.hour === start || c.hour === start + 1),
      ),
    );
  const all = sum(data);
  const average = rate(all.wins, all.games);
  const span = (start: number) => `${start}–${start + 2}`;
  const props = { average, allGames: Math.max(all.games, 1) };
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto scroll-themed">
        <div className="flex min-w-[760px] flex-col gap-1">
          <div className={`${GRID} text-center text-body text-lol-text`}>
            <span />
            {BLOCKS.map((start) => (
              <span key={start}>{span(start)}</span>
            ))}
            <span />
            <b className="text-lol-gold">All day</b>
          </div>
          {WEEKDAY_ORDER.map((weekday) => (
            <div key={weekday} className={GRID}>
              <b className="self-center text-body text-lol-text-bright">
                {WEEKDAY_FULL[weekday].slice(0, 3)}
              </b>
              {BLOCKS.map((start) => (
                <Cell
                  key={start}
                  count={block(weekday, start)}
                  label={`${WEEKDAY_FULL[weekday]} ${span(start)}:00`}
                  {...props}
                />
              ))}
              <span />
              <Cell
                count={block(weekday, null)}
                label={`all ${WEEKDAY_FULL[weekday]}s`}
                total
                {...props}
              />
            </div>
          ))}
          <div className={`${GRID} mt-2`}>
            <b className="self-center text-body text-lol-gold">All</b>
            {BLOCKS.map((start) => (
              <Cell
                key={start}
                count={block(null, start)}
                label={`every day ${span(start)}:00`}
                total
                {...props}
              />
            ))}
            <span />
            <Cell count={all} label="every game of the range" total {...props} />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-body text-lol-text">
        <span>win rate (your average {average.toFixed(0)}%)</span>
        <span className="font-mono tabular-nums">{Math.round(average - SPREAD)}% or less</span>
        <i
          className="block h-3 w-40 rounded-full"
          style={{ background: `linear-gradient(to right, ${green(10)}, ${green(85)})` }}
          aria-hidden="true"
        />
        <span className="font-mono tabular-nums">{Math.round(average + SPREAD)}% or more</span>
        <i className="ml-2 block h-3 w-5 rounded-tile" style={{ background: FAINT }} />
        <span>under {MIN_GAMES} games</span>
      </div>
    </div>
  );
}

type Column = { label: string; short: string; games: number; wins: number };

// Columns standing on the tile's bottom edge, the winner in gold; hover tells the full story
function Mini({
  rows,
  winner,
  mode,
  average,
}: {
  rows: Column[];
  winner: number;
  mode: "rate" | "games";
  average: number;
}) {
  const quality = useQualityMode();
  const valueOf = (row: Column) =>
    mode === "games" ? row.games : row.games >= MIN_GAMES ? rate(row.wins, row.games) : 0;
  const top = Math.max(...rows.map(valueOf), 1);
  return (
    <div className="mt-3 flex flex-1 flex-col">
      <div className="flex min-h-24 flex-1 items-end gap-1">
        {rows.map((row, i) => {
          const value = valueOf(row);
          const thin = mode === "rate" && row.games < MIN_GAMES;
          return (
            <Hover
              key={row.label}
              tip={
                <TipBody
                  title={row.label}
                  value={
                    mode === "games"
                      ? `${formatNumber(row.games)} games`
                      : row.games
                        ? `${rate(row.wins, row.games).toFixed(0)}%`
                        : "No games"
                  }
                  valueColor={
                    mode === "rate" && !thin
                      ? rateColor(rate(row.wins, row.games), row.games, quality)
                      : undefined
                  }
                  compare={
                    mode === "rate" ? <RateCompare count={row} average={average} /> : undefined
                  }
                  detail={row.games > 0 && <WinLoss games={row.games} wins={row.wins} />}
                />
              }
            >
              <div className="flex h-full min-w-0 flex-1 items-end">
                <i
                  className={`grow-y block mx-auto w-[70%] rounded-item hover:brightness-125 ${i === winner ? "bg-lavender" : thin ? "bg-lol-border" : "bg-lavender/50"}`}
                  style={{ height: `${Math.max(4, (value / top) * 100)}%` }}
                />
              </div>
            </Hover>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1 text-center text-caption text-lol-text">
        {rows.map((row, i) => (
          <span key={row.label} className="min-w-0 flex-1 whitespace-nowrap">
            {/* More than 12 columns: every other label, or they no longer fit a narrow tile */}
            {rows.length > 12 && i % 2 ? "" : row.short}
          </span>
        ))}
      </div>
    </div>
  );
}

function Highlight({
  label,
  value,
  detail,
  children,
}: {
  label: string;
  value: string;
  detail: string;
  children: React.ReactNode;
}) {
  return (
    <section className="app-tile flex min-w-0 flex-col !p-5">
      <div className="text-card font-semibold text-lol-text-bright">{label}</div>
      <b className="truncate font-display text-hero-stat leading-tight text-lol-text-bright">
        {value}
      </b>
      <div className="text-title text-lol-text">{detail}</div>
      {children}
    </section>
  );
}

// One square per day, week or month of the range, brighter for more games
function ActivityMap({ data, days }: { data: TrendsData; days: number | null }) {
  const quality = useQualityMode();
  const grid = activityGrid(data.daily, days, new Date());
  const cells = grid.rows.flatMap((r) => r.cells).filter((c): c is ActivityCell => c != null);
  const max = Math.max(...cells.map((c) => c.games), 1);
  const average = rate(
    cells.reduce((s, c) => s + c.wins, 0),
    cells.reduce((s, c) => s + c.games, 0),
  );
  const width = grid.columns?.length ?? grid.rows[0].cells.length;
  const labelled = grid.unit === "month";
  const columns = `${labelled ? "48px " : ""}repeat(${width}, minmax(0, 1fr))`;
  const height = grid.columns == null ? "h-24" : grid.unit === "month" ? "h-16" : "h-14";
  const fill = (games: number) =>
    games
      ? `color-mix(in srgb, var(--theme-crimson) ${20 + (games / max) * 75}%, transparent)`
      : FAINT;
  return (
    <div className="flex flex-col gap-1">
      {grid.columns && (
        <div
          className="grid gap-1 text-center text-body text-lol-text"
          style={{ gridTemplateColumns: columns }}
        >
          {labelled && <span />}
          {grid.columns.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
      )}
      {grid.rows.map((row, r) => (
        <div key={r} className="grid gap-1" style={{ gridTemplateColumns: columns }}>
          {labelled && <b className="self-center text-body text-lol-text-bright">{row.label}</b>}
          {row.cells.map((cell, i) =>
            cell == null ? (
              <span key={i} />
            ) : (
              <Hover
                key={cell.key}
                tip={
                  <TipBody
                    title={cell.label}
                    value={cell.games ? `${formatNumber(cell.games)} games` : "No games"}
                    compare={
                      cell.games > 0 && (
                        <>
                          <b
                            style={{
                              color:
                                cell.games >= MIN_GAMES
                                  ? rateColor(rate(cell.wins, cell.games), cell.games, quality)
                                  : undefined,
                            }}
                          >
                            {rate(cell.wins, cell.games).toFixed(0)}% win rate
                          </b>
                          <RateCompare count={cell} average={average} />
                        </>
                      )
                    }
                    detail={
                      cell.games > 0 && (
                        <>
                          <WinLoss games={cell.games} wins={cell.wins} /> ·{" "}
                          {formatPlaytime(cell.seconds)} played
                        </>
                      )
                    }
                  />
                }
              >
                <div
                  className={`flex ${height} min-w-0 flex-col justify-between rounded-tile px-2 py-1.5 hover:ring-2 hover:ring-[var(--theme-text-bright)]/60`}
                  style={{ background: fill(cell.games) }}
                >
                  <span className="text-caption leading-tight text-lol-text">
                    {grid.unit === "month" ? "" : cell.short}
                  </span>
                  <b className="self-end font-display text-section leading-none tabular-nums text-lol-text-bright">
                    {cell.games || ""}
                  </b>
                </div>
              </Hover>
            ),
          )}
        </div>
      ))}
    </div>
  );
}

function ActivityFigures({ data, days }: { data: TrendsData; days: number | null }) {
  const stats = activityStats(data.daily, days, new Date());
  const { busiest, longestBreak } = stats;
  return (
    <div className="mt-3 grid grid-cols-2 xl:grid-cols-3 [&>div]:min-h-0 [&>div]:justify-start [&>div]:px-1 [&>div]:py-2 [&_.font-display]:text-title">
      <Figure
        label="Most games in a day"
        value={busiest ? formatNumber(busiest.games) : "—"}
        note={busiest ? dateOf(busiest.day) : undefined}
      />
      <Figure
        label="Active days"
        value={formatNumber(stats.activeDays)}
        note={`of ${formatNumber(stats.spanDays)}`}
      />
      <Figure
        label="Games per active day"
        value={stats.perActiveDay ? stats.perActiveDay.toFixed(1) : "—"}
      />
      <Figure
        label="Longest break"
        value={longestBreak ? `${longestBreak.days}d` : "—"}
        note={
          longestBreak
            ? longestBreak.days === 1
              ? dateOf(longestBreak.from)
              : `${dateOf(longestBreak.from)} – ${dateOf(longestBreak.to)}`
            : "no day off"
        }
      />
      <Figure label="Time played" value={formatPlaytime(stats.seconds)} />
      <Figure label="Days in a row" value={`${data.summaryStats.longestActiveStreak}d`} />
    </div>
  );
}

export function WhenYouPlay({ data, range }: { data: TrendsData; range: TrendsRange }) {
  const { summaryStats: summary } = data;
  const days = WEEKDAY_ORDER.map((weekday) => {
    const row = data.weekdays.find((w) => w.weekday === weekday);
    return {
      label: WEEKDAY_FULL[weekday],
      short: WEEKDAY_FULL[weekday].slice(0, 2),
      games: row?.games ?? 0,
      wins: row?.wins ?? 0,
    };
  });
  const total = sum(days);
  const average = rate(total.wins, total.games);
  const rateOf = (c: Count) => (c.games >= MIN_GAMES ? rate(c.wins, c.games) : 0);
  const bestOf = (rows: Count[]) => {
    const rates = rows.map(rateOf);
    return rates.indexOf(Math.max(...rates));
  };
  const bestDay = bestOf(days);
  const busiest = days.reduce((best, d, i) => (d.games > days[best].games ? i : best), 0);
  const blocks = BLOCKS.map((start) => ({
    label: `${start}–${start + 2}:00`,
    short: String(start),
    ...sum(data.hours.filter((h) => h.hour === start || h.hour === start + 1)),
  }));
  const bestBlock = bestOf(blocks);
  // The last 14 calendar days as columns of games, fewer when the range is shorter
  const rangeDays = TRENDS_RANGE_DAYS[range];
  const recentDays = rangeDays == null ? 14 : Math.min(14, rangeDays + 1);
  const byDay = new Map(data.daily.map((d) => [d.day, d]));
  const recent = Array.from({ length: recentDays }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (recentDays - 1 - i));
    const key = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
    return {
      label: date.toLocaleDateString("en-GB", { weekday: "long", month: "short", day: "numeric" }),
      short: String(date.getDate()),
      games: byDay.get(key)?.games ?? 0,
      wins: byDay.get(key)?.wins ?? 0,
    };
  });
  const noData = "Not enough games";

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
      <Highlight
        label="Strongest day"
        value={rateOf(days[bestDay]) > 0 ? days[bestDay].label : "—"}
        detail={
          rateOf(days[bestDay]) > 0
            ? `${rateOf(days[bestDay]).toFixed(0)}% win rate · ${formatNumber(days[bestDay].games)} games`
            : noData
        }
      >
        <Mini rows={days} winner={bestDay} mode="rate" average={average} />
      </Highlight>
      <Highlight
        label="Peak hours"
        value={rateOf(blocks[bestBlock]) > 0 ? blocks[bestBlock].label : "—"}
        detail={
          rateOf(blocks[bestBlock]) > 0
            ? `${rateOf(blocks[bestBlock]).toFixed(0)}% win rate · ${formatNumber(blocks[bestBlock].games)} games`
            : noData
        }
      >
        <Mini rows={blocks} winner={bestBlock} mode="rate" average={average} />
      </Highlight>
      <Highlight
        label="Most active day"
        value={days[busiest].games ? days[busiest].label : "—"}
        detail={`${formatNumber(days[busiest].games)} games`}
      >
        <Mini rows={days} winner={busiest} mode="games" average={average} />
      </Highlight>
      <Highlight
        label="Last played"
        value={summary.lastPlayed > 0 ? formatTimeAgo(summary.lastPlayed) : "—"}
        detail={`games in the last ${recentDays} days`}
      >
        <Mini rows={recent} winner={-1} mode="games" average={average} />
      </Highlight>
      <Tile
        title="Activity"
        info="Every square is a day, a week or a month of the selected range, depending on its length; the more games, the brighter. Hover a square for its games, win rate and time played."
        className="md:col-span-2 xl:col-span-4"
      >
        <ActivityMap data={data} days={rangeDays} />
        <ActivityFigures data={data} days={rangeDays} />
      </Tile>
      <Tile
        title="Day and hour"
        info={`Win rate in 2-hour blocks of each weekday. The greener the block, the higher the win rate: the scale runs from ${SPREAD} points below your average win rate of the range to ${SPREAD} points above it. Blocks under ${MIN_GAMES} games stay grey, too few to judge. The small number is the games played. The "All day" column and the "All" row sum the week and the hours.`}
        className="md:col-span-2 xl:col-span-4"
      >
        <DayHour data={data.dayHourMatrix} />
      </Tile>
    </div>
  );
}
