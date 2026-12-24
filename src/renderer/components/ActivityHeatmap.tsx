import { memo } from "react";

interface ActivityHeatmapProps {
  days: Array<{ day: string; games: number }>;
  colorPrimary?: string;
  colorMuted?: string;
  // Stretches the 26 week columns across the card instead of fixed 12px cells
  fluid?: boolean;
  // What one tile stands for; coarser units sum the daily rows into a fixed tile count
  unit?: HeatmapUnit;
}

const mix = (pct: number) => `color-mix(in srgb, var(--theme-crimson) ${pct}%, transparent)`;
// Steps picked with a contrast check: each next step is about 1.4-2x brighter, in both modes
const CELL_COLORS = ["rgba(255,255,255,0.05)", mix(35), mix(55), mix(76), mix(100)];

// Shared: toLocaleDateString builds a new formatter per call, and the grid makes 182 of them
const SHORT_DATE = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric" });

function formatDate(day: string): string {
  return SHORT_DATE.format(new Date(`${day}T00:00:00`));
}

interface HighlightPeriod {
  games: number;
  start: string;
  end: string;
}

function dayDate(day: string): Date {
  return new Date(`${day}T00:00:00`);
}

function dayKey(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function weekStart(day: string): string {
  const date = dayDate(day);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return dayKey(date);
}

function monthEnd(day: string): string {
  const date = dayDate(day);
  date.setMonth(date.getMonth() + 1, 0);
  return dayKey(date);
}

function periodHighlights(
  periods: Map<string, { games: number; start: string; end: string }>,
): { best: HighlightPeriod; worst?: HighlightPeriod } | null {
  const nonZero = [...periods.values()].filter((period) => period.games > 0);
  if (nonZero.length === 0) return null;
  const best = nonZero.reduce((current, period) =>
    period.games > current.games ? period : current,
  );
  const worst =
    nonZero.length > 1
      ? nonZero.reduce((current, period) => (period.games < current.games ? period : current))
      : undefined;
  return { best, worst };
}

function getHighlights(days: ActivityHeatmapProps["days"]) {
  const weeks = new Map<string, HighlightPeriod>();
  const months = new Map<string, HighlightPeriod>();
  const dayPeriods = new Map<string, HighlightPeriod>();

  for (const day of days) {
    if (day.games <= 0) continue;
    const week = weekStart(day.day);
    const month = day.day.slice(0, 7);
    const weekPeriod = weeks.get(week) ?? {
      games: 0,
      start: week,
      end: day.day,
    };
    weekPeriod.games += day.games;
    const weekEnd = dayDate(week);
    weekEnd.setDate(weekEnd.getDate() + 6);
    weekPeriod.end = dayKey(weekEnd);
    weeks.set(week, weekPeriod);

    const monthPeriod = months.get(month) ?? {
      games: 0,
      start: `${month}-01`,
      end: monthEnd(day.day),
    };
    monthPeriod.games += day.games;
    months.set(month, monthPeriod);
    dayPeriods.set(day.day, { games: day.games, start: day.day, end: day.day });
  }

  return {
    week: periodHighlights(weeks),
    day: periodHighlights(dayPeriods),
    month: periodHighlights(months),
  };
}

function HighlightColumn({
  label,
  highlight,
  colorPrimary,
}: {
  label: string;
  highlight: { best: HighlightPeriod; worst?: HighlightPeriod } | null;
  colorPrimary: string;
}) {
  if (!highlight) return null;
  const rows = [
    { label: "Best", period: highlight.best, accent: true },
    ...(highlight.worst ? [{ label: "Worst", period: highlight.worst, accent: false }] : []),
  ];
  return (
    <div className="rounded-card bg-white/[0.04] px-3.5 py-3">
      <div className="mb-2 font-display text-label font-bold uppercase tracking-widest text-lol-text">
        {label}
      </div>
      <div className="space-y-2.5">
        {rows.map((row) => (
          <div key={row.label}>
            <div className="text-label uppercase tracking-wider text-fg-subtle">
              {row.label}{" "}
              <span
                className="font-display text-section font-bold"
                style={{ color: row.accent ? colorPrimary : undefined }}
              >
                {row.period.games}
              </span>
            </div>
            <div className="text-caption text-lol-text">
              {formatDate(row.period.start)}
              {row.period.start !== row.period.end && ` – ${formatDate(row.period.end)}`}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export type HeatmapUnit = "hour" | "day" | "week" | "month";

const UNIT_RANGE: Record<HeatmapUnit, string> = {
  hour: "24 hours",
  day: "26 weeks",
  week: "26 weeks",
  month: "24 months",
};

function tileKey(day: string, unit: HeatmapUnit): string {
  if (unit === "week") return weekStart(day);
  if (unit === "month") return day.slice(0, 7);
  return day;
}

// Coarser units sum the daily rows into a fixed number of tiles ending today
function buildTiles(days: ActivityHeatmapProps["days"], unit: Exclude<HeatmapUnit, "day">) {
  if (unit === "hour") {
    // Rows are ISO timestamps of single games here, not day counts
    const perHour = new Map<number, number>();
    for (const { day, games } of days) {
      const hour = new Date(day);
      hour.setMinutes(0, 0, 0);
      perHour.set(hour.getTime(), (perHour.get(hour.getTime()) ?? 0) + games);
    }
    const now = new Date();
    now.setMinutes(0, 0, 0);
    return Array.from({ length: 24 }, (_, i) => {
      const start = new Date(now.getTime() - (23 - i) * 60 * 60 * 1000);
      return {
        key: String(start.getTime()),
        label: `${formatDate(dayKey(start))} ${start.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
        games: perHour.get(start.getTime()) ?? 0,
      };
    });
  }
  const totals = new Map<string, number>();
  for (const { day, games } of days) {
    const key = tileKey(day, unit);
    totals.set(key, (totals.get(key) ?? 0) + games);
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (unit === "week") {
    const monday = dayDate(weekStart(dayKey(today)));
    return Array.from({ length: 26 }, (_, i) => {
      const start = new Date(monday);
      start.setDate(monday.getDate() - (25 - i) * 7);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      const key = dayKey(start);
      return {
        key,
        label: `${formatDate(key)} – ${formatDate(dayKey(end))}`,
        games: totals.get(key) ?? 0,
      };
    });
  }
  return Array.from({ length: 24 }, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth() - (23 - i), 1);
    const key = dayKey(date).slice(0, 7);
    return {
      key,
      label: date.toLocaleDateString("en-GB", {
        month: "long",
        year: "numeric",
      }),
      games: totals.get(key) ?? 0,
    };
  });
}

function HistoryActivityHeatmap({
  days,
  colorPrimary = "var(--theme-crimson)",
  colorMuted = "rgba(255,255,255,0.05)",
  fluid = false,
  unit = "day",
}: ActivityHeatmapProps) {
  const gamesByDay = new Map(days.map((day) => [day.day, day.games]));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  monday.setDate(monday.getDate() - 25 * 7);
  const cells =
    unit === "day"
      ? Array.from({ length: 26 * 7 }, (_, index) => {
          const date = new Date(monday);
          date.setDate(monday.getDate() + index);
          const day = dayKey(date);
          return {
            key: day,
            label: formatDate(day),
            games: gamesByDay.get(day) ?? 0,
          };
        })
      : buildTiles(days, unit);
  const total = cells.reduce((sum, cell) => sum + cell.games, 0);
  const maxGames = Math.max(...cells.map((cell) => cell.games), 1);
  // Single days use fixed game-count steps; summed tiles scale against the busiest one
  const levelOf = (games: number) => {
    if (games === 0) return 0;
    if (unit !== "day") return Math.min(4, Math.ceil((games / maxGames) * 4));
    return games >= 7 ? 4 : games >= 4 ? 3 : games >= 2 ? 2 : 1;
  };
  const cellColors = CELL_COLORS.map((color, index) => (index === 0 ? colorMuted : color));
  // Best and worst periods are per day, week and month; hourly rows can't feed them
  const highlights = unit === "hour" ? { week: null, day: null, month: null } : getHighlights(days);
  const title = fluid ? "Activity" : "Weekly activity";
  const range = UNIT_RANGE[unit];

  if (total === 0) {
    return (
      <section className="rounded-tile border border-lol-border/60 bg-lol-card/40 p-4">
        <h2 className="mb-3 flex items-center gap-2 text-caption font-bold uppercase tracking-wider text-lol-text-bright">
          <span className="h-1.5 w-1.5 rotate-45 bg-lol-crimson" aria-hidden="true" />
          {title}
        </h2>
        <p className="py-5 text-center text-caption text-fg-subtle">
          No activity in the last {range}
        </p>
      </section>
    );
  }

  const gridClass = !fluid
    ? "grid grid-flow-col grid-cols-[repeat(26,12px)] grid-rows-[repeat(7,12px)] gap-[3px] overflow-x-auto"
    : unit === "day"
      ? "grid flex-1 grid-flow-col grid-cols-[repeat(26,minmax(0,1fr))] grid-rows-[repeat(7,minmax(18px,1fr))] gap-[3px]"
      : "grid grid-flow-col auto-cols-fr grid-rows-[64px] gap-[3px]";

  const grid = (
    <div className={gridClass}>
      {cells.map((cell) => (
        <div
          key={cell.key}
          title={
            cell.games > 0 ? `${cell.games} games · ${cell.label}` : `No games · ${cell.label}`
          }
          className={`rounded-item transition-[filter] hover:brightness-[1.15] ${
            fluid ? "h-full w-full" : "h-3 w-3 shrink-0"
          } ${unit === "day" && cell.games === maxGames ? "ring-2 ring-inset ring-lol-gold" : ""}`}
          style={{ backgroundColor: cellColors[levelOf(cell.games)] }}
        />
      ))}
    </div>
  );

  return (
    <section
      className={
        fluid
          ? "app-tile flex flex-col"
          : "rounded-tile border border-lol-border/60 bg-lol-card/40 p-4"
      }
    >
      {fluid ? (
        <div className="mb-4 flex h-8 items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-caption font-bold uppercase tracking-widest text-lol-crimson-bright">
            {title}
          </h2>
          <span className="text-body text-lol-text">
            <b className="font-display text-lol-text-bright">{total}</b> games in the last {range}
          </span>
        </div>
      ) : (
        <>
          <h2 className="mb-3 flex items-center gap-2 text-caption font-bold uppercase tracking-wider text-lol-text-bright">
            <span
              className="h-1.5 w-1.5 rotate-45"
              style={{ backgroundColor: colorPrimary }}
              aria-hidden="true"
            />
            {title}
          </h2>
          <p className="mb-3 text-caption text-fg-subtle">
            {total} games in the last {range}
          </p>
        </>
      )}
      {fluid && unit === "day" ? (
        <div className="grid flex-1 grid-cols-[auto_minmax(0,1fr)] grid-rows-[auto_1fr] gap-x-2 gap-y-1 text-caption text-fg-subtle">
          <span />
          <div className="grid grid-cols-[repeat(26,minmax(0,1fr))] gap-[3px]" aria-hidden="true">
            {Array.from({ length: 26 }, (_, week) => {
              const month = cells[week * 7].key.slice(0, 7);
              const starts = week === 0 || cells[(week - 1) * 7].key.slice(0, 7) !== month;
              return (
                <span key={week} className="whitespace-nowrap">
                  {starts && week < 25
                    ? dayDate(`${month}-01`).toLocaleDateString("en-GB", { month: "short" })
                    : ""}
                </span>
              );
            })}
          </div>
          <div className="grid grid-rows-[repeat(7,minmax(18px,1fr))] gap-[3px]" aria-hidden="true">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => (
              <span key={name} className="flex items-center">
                {name}
              </span>
            ))}
          </div>
          {grid}
        </div>
      ) : (
        grid
      )}
      <div className="mt-3 flex items-center gap-1.5 text-caption text-fg-subtle">
        <span>Less</span>
        {cellColors.map((color, index) => (
          <span
            key={index}
            className="h-3 w-3 rounded-item"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
        ))}
        <span>More</span>
      </div>
      {(highlights.week || highlights.day || highlights.month) && (
        <div className="mt-auto grid grid-cols-3 gap-3 pt-5">
          <HighlightColumn label="Week" highlight={highlights.week} colorPrimary={colorPrimary} />
          <HighlightColumn label="Day" highlight={highlights.day} colorPrimary={colorPrimary} />
          <HighlightColumn label="Month" highlight={highlights.month} colorPrimary={colorPrimary} />
        </div>
      )}
    </section>
  );
}

export default memo(HistoryActivityHeatmap);
