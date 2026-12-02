import type { TrendsData } from "../../../shared/api";
import { formatNumber, formatTimeAgo } from "../../lib/format";
import { MIN_GAMES, winRateGrade } from "../../lib/trendStats";
import { ActivityHeatmap } from "../ActivityHeatmap";
import { Hover, rate, Tile } from "./shared";

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAY_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const BLOCKS = Array.from({ length: 12 }, (_, i) => i * 2);
const GRID =
  "grid grid-cols-[44px_repeat(12,minmax(0,1fr))_8px_minmax(0,1.2fr)] items-stretch gap-1";

type Count = { games: number; wins: number };
const sum = (cells: Count[]) =>
  cells.reduce((all, c) => ({ games: all.games + c.games, wins: all.wins + c.wins }), {
    games: 0,
    wins: 0,
  });

// Green above 55%, yellow from 48 to 55, red below; only too few games stay grey
function background({ games, wins }: Count) {
  if (games < MIN_GAMES) return "rgba(255,255,255,0.06)";
  const value = rate(wins, games);
  const color = value > 55 ? "--theme-win" : value >= 48 ? "--theme-yellow" : "--theme-loss";
  return `color-mix(in srgb, var(${color}) ${color === "--theme-yellow" ? 55 : 70}%, black)`;
}

// Everything the box shows for a block of the grid: its result, how it compares and how often
function Detail({
  label,
  count,
  average,
  allGames,
}: {
  label: string;
  count: Count;
  average: number;
  allGames: number;
}) {
  const { games, wins } = count;
  if (games === 0) {
    return (
      <>
        <b>{label}</b>
        <div>no games</div>
      </>
    );
  }
  const value = rate(wins, games);
  const delta = value - average;
  return (
    <div className="flex min-w-[150px] flex-col items-center gap-0.5">
      <b className="text-[11px] uppercase tracking-widest text-lol-gold">{label}</b>
      <b
        className="font-display text-[26px] leading-none tabular-nums"
        style={{ color: winRateGrade(value).color }}
      >
        {value.toFixed(0)}%
      </b>
      <span>
        <b className="text-lol-win">{wins}W</b> – <b className="text-lol-loss">{games - wins}L</b> ·{" "}
        {formatNumber(games)} games
      </span>
      {games >= MIN_GAMES ? (
        <b className={delta >= 0 ? "text-lol-win" : "text-lol-loss"}>
          {delta >= 0 ? "+" : ""}
          {delta.toFixed(0)} points vs your {average.toFixed(0)}%
        </b>
      ) : (
        <span className="text-lol-text">too few games to say much</span>
      )}
      <span className="text-lol-text">
        {((games / allGames) * 100).toFixed(1)}% of all your games
      </span>
    </div>
  );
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
  const { games, wins } = count;
  return (
    <Hover tip={<Detail label={label} count={count} average={average} allGames={allGames} />}>
      <div
        className={`flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-lg hover:ring-2 hover:ring-white/60 ${total ? "border border-white/15" : ""}`}
        style={{ background: background(count) }}
      >
        {games > 0 && (
          <>
            <b className="text-[15px] tabular-nums text-white">{rate(wins, games).toFixed(0)}%</b>
            <span className="hidden text-[11px] tabular-nums text-white/80 2xl:inline">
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
    <div className="overflow-x-auto">
      <div className="flex min-w-[760px] flex-col gap-1">
        <div className={`${GRID} text-center text-[11px] text-lol-text`}>
          <span />
          {BLOCKS.map((start) => (
            <span key={start}>{span(start)}</span>
          ))}
          <span />
          <b className="text-lol-text-bright">Day</b>
        </div>
        {WEEKDAY_ORDER.map((weekday) => (
          <div key={weekday} className={GRID}>
            <b className="self-center text-[12px] text-lol-text-bright">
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
        <div className={GRID}>
          <b className="self-center text-[12px] text-lol-text-bright">Hour</b>
          {BLOCKS.map((start) => (
            <Cell
              key={start}
              count={block(null, start)}
              label={`${span(start)}:00`}
              total
              {...props}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

// A few small columns with the winner picked out in gold
function Mini({
  values,
  labels,
  winner,
  format,
}: {
  values: number[];
  labels: string[];
  winner: number;
  format: (value: number) => string;
}) {
  const top = Math.max(...values, 1);
  return (
    <div className="mt-2 flex h-9 items-end gap-1">
      {values.map((v, i) => (
        <Hover key={labels[i]} tip={`${labels[i]}: ${format(v)}`}>
          <i
            className={`min-w-0 flex-1 rounded-sm hover:brightness-125 ${i === winner ? "bg-[var(--theme-gold)]" : "bg-lol-crimson/40"}`}
            style={{ height: `${Math.max(8, (v / top) * 100)}%` }}
          />
        </Hover>
      ))}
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
    <section className="app-tile flex min-w-0 flex-col !p-4">
      <div className="text-[12px] font-bold uppercase tracking-widest text-lol-gold">{label}</div>
      <b className="truncate font-display text-[24px] leading-tight text-lol-text-bright">
        {value}
      </b>
      <div className="text-[12px] text-lol-text">{detail}</div>
      {children}
    </section>
  );
}

export function WhenYouPlay({ data }: { data: TrendsData }) {
  const { summaryStats: summary } = data;
  const days = WEEKDAY_ORDER.map((weekday) => {
    const row = data.weekdays.find((w) => w.weekday === weekday);
    return { weekday, games: row?.games ?? 0, wins: row?.wins ?? 0 };
  });
  const dayRates = days.map((d) => (d.games >= MIN_GAMES ? rate(d.wins, d.games) : 0));
  const bestDay = dayRates.indexOf(Math.max(...dayRates));
  const busiest = days.reduce((best, d, i) => (d.games > days[best].games ? i : best), 0);
  const blocks = BLOCKS.map((start) =>
    sum(data.hours.filter((h) => h.hour === start || h.hour === start + 1)),
  );
  const blockRates = blocks.map((b) => (b.games >= MIN_GAMES ? rate(b.wins, b.games) : 0));
  const bestBlock = blockRates.indexOf(Math.max(...blockRates));
  // The last 14 calendar days, each played or not
  const played = new Set(data.daily.filter((d) => d.games > 0).map((d) => d.day));
  const recent = Array.from({ length: 14 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (13 - i));
    const key = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
    return { key, played: played.has(key) };
  });
  const dayLabels = days.map((d) => WEEKDAY_FULL[d.weekday]);
  const blockLabels = BLOCKS.map((start) => `${start}–${start + 2}:00`);
  const noData = "Not enough games";

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-4">
      <Highlight
        label="Strongest day"
        value={dayRates[bestDay] > 0 ? dayLabels[bestDay] : "—"}
        detail={dayRates[bestDay] > 0 ? `${dayRates[bestDay].toFixed(0)}% win rate` : noData}
      >
        <Mini
          values={dayRates}
          labels={dayLabels}
          winner={bestDay}
          format={(v) => `${v.toFixed(0)}% win rate`}
        />
      </Highlight>
      <Highlight
        label="Peak hours"
        value={blockRates[bestBlock] > 0 ? blockLabels[bestBlock] : "—"}
        detail={
          blockRates[bestBlock] > 0 ? `${blockRates[bestBlock].toFixed(0)}% win rate` : noData
        }
      >
        <Mini
          values={blockRates}
          labels={blockLabels}
          winner={bestBlock}
          format={(v) => `${v.toFixed(0)}% win rate`}
        />
      </Highlight>
      <Highlight
        label="Most active day"
        value={days[busiest].games ? dayLabels[busiest] : "—"}
        detail={`${formatNumber(days[busiest].games)} games`}
      >
        <Mini
          values={days.map((d) => d.games)}
          labels={dayLabels}
          winner={busiest}
          format={(v) => `${formatNumber(v)} games`}
        />
      </Highlight>
      <Highlight
        label="Last played"
        value={summary.lastPlayed > 0 ? formatTimeAgo(summary.lastPlayed) : "—"}
        detail={`longest daily streak ${summary.longestActiveStreak} days`}
      >
        <div className="mt-2 flex h-9 items-end gap-1">
          {recent.map((day) => (
            <Hover key={day.key} tip={`${day.key}: ${day.played ? "played" : "not played"}`}>
              <i
                className={`min-w-0 flex-1 rounded-sm ${day.played ? "h-full bg-[var(--theme-gold)]" : "h-1/4 bg-white/10"}`}
              />
            </Hover>
          ))}
        </div>
      </Highlight>
      <Tile
        title="Activity"
        note="games per day, last 12 months · days outside the range stay empty"
        className="xl:col-span-4"
      >
        <ActivityHeatmap daily={data.daily} />
      </Tile>
      <Tile
        title="Day and hour"
        note={`2-hour blocks · green above 55%, yellow 48–55%, red below 48% · grey under ${MIN_GAMES} games`}
        className="xl:col-span-4"
      >
        <DayHour data={data.dayHourMatrix} />
      </Tile>
    </div>
  );
}
