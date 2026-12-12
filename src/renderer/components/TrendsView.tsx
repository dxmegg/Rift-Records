import type { CSSProperties, ReactNode } from "react";
import { qualityMode } from "../../shared/queues";
import { qualityTier } from "../lib/quality";
import { QualityValue } from "./QualityValue";
import type { TrendsRange } from "../../shared/api";
import type { TrendsData, TrendsDay } from "../lib/types";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useViewState } from "../hooks/useViewState";
import {
  buildPeriods,
  byLength,
  sessionEffects,
  type PeriodUnit,
  type Split,
  MIN_GAMES,
} from "../lib/trendStats";
import { formatNumber } from "../lib/format";
import { Habits } from "./trends/Habits";
import { History } from "./trends/History";
import { Overview, type Takeaway } from "./trends/Overview";
import { Performance } from "./trends/Performance";
import { InfoTip, kdaOf, rate } from "./trends/shared";
import { WhenYouPlay } from "./trends/WhenYouPlay";

export type TimeRange = TrendsRange;

// `short` keeps the range on the tabs' line in a mid-width bar; a narrow bar gives it a full line
export const TIME_RANGES: { value: TimeRange; label: string; short: string }[] = [
  { value: "7d", label: "7 days", short: "7D" },
  { value: "14d", label: "14 days", short: "14D" },
  { value: "30d", label: "1 month", short: "1M" },
  { value: "90d", label: "3 months", short: "3M" },
  { value: "180d", label: "6 months", short: "6M" },
  { value: "1y", label: "1 year", short: "1Y" },
  { value: "all", label: "All time", short: "All" },
];
const WEEKDAY_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const TABS = [
  {
    id: "overview",
    title: "Overview",
    about:
      "How your win rate, score and KDA develop over the selected range, your latest games, and what stands out against your average.",
  },
  {
    id: "performance",
    title: "Performance",
    about:
      "Combat numbers across the range, your most played and best champions, duo partners, and how damage and objectives differ between wins and losses.",
  },
  {
    id: "habits",
    title: "Habits",
    about:
      "How your win rate changes with how long you have been playing in one sitting, after a win or a loss, and with the length of the match.",
  },
  {
    id: "activity",
    title: "When you play",
    about:
      "When you play and when you win: your busiest and strongest days and hours, a calendar of your games, and win rate for every day and time.",
  },
  {
    id: "history",
    title: "History",
    about: "Your latest play sessions game by game, your queues, and how each patch went.",
  },
  {
    id: "matchups",
    title: "Matchups",
    about:
      "Whether an early gold lead wins you the game, and how you do against the champions and champion classes you face.",
  },
  {
    id: "deaths",
    title: "Deaths",
    about:
      "What kills you: the enemy champions that hurt you most before your deaths, the damage types, and the minute of the game you die in. Counted from match timelines.",
  },
  {
    id: "augments",
    title: "Augments",
    about:
      "The augments you take: what you pick most, which ones win, what is rising or fading (against the period before, or the last 30 days for a year or all time), and how rare your picks are.",
  },
] as const;
type Tab = (typeof TABS)[number]["id"];

// A month or less is read by day, three months by week, longer by month
export const unitOf = (range: TimeRange): PeriodUnit =>
  range === "7d" || range === "14d" || range === "30d" ? "day" : range === "90d" ? "week" : "month";

export function Figure({
  label,
  value,
  note,
  className = "text-lol-text-bright",
  style,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  className?: string;
  // The value's colour when it comes from a scale rather than a class
  style?: CSSProperties;
}) {
  return (
    <div className="border-l border-lol-border px-3">
      <div
        className={`font-display text-section font-bold leading-tight tabular-nums ${className}`}
        style={style}
      >
        {value}
      </div>
      <div className="text-caption uppercase tracking-widest text-lol-text">
        {label}
        {note && <span className="text-body normal-case tracking-normal"> {note}</span>}
      </div>
    </div>
  );
}

export function TrendsView({
  data,
  error,
  onRetry,
  timeRange,
  setTimeRange,
  matchups,
  augments,
  deaths,
  queue,
}: {
  data: TrendsData | null;
  error: string | null;
  onRetry: () => Promise<void>;
  timeRange: TimeRange;
  setTimeRange: (timeRange: TimeRange) => void;
  // The panels over all saved games, shown on their own tab
  matchups: ReactNode;
  deaths: ReactNode;
  // Only in the modes that have augments; null hides the tab
  augments: ReactNode | null;
  // Picks the quality thresholds; all queues get none, as they mix modes
  queue: number | undefined;
}) {
  const champions = useChampionData();
  const [storedTab, setTab] = useViewState<Tab>("trends.tab", "overview");
  const tabs = TABS.filter((t) => t.id !== "augments" || augments != null);
  const tab = tabs.some((t) => t.id === storedTab) ? storedTab : "overview";
  const rangeLabel = TIME_RANGES.find((r) => r.value === timeRange)?.label.toLowerCase() ?? "";
  const ready = !!data && data.daily.length > 0 && !error;
  const total = (pick: (d: TrendsDay) => number) =>
    ready ? data.daily.reduce((sum, d) => sum + pick(d), 0) : 0;
  const games = total((d) => d.games);
  const wins = total((d) => d.wins);
  const scored = total((d) => d.scored_games);
  const average = rate(wins, games);
  const kdaNow = kdaOf(
    total((d) => d.kills),
    total((d) => d.deaths),
    total((d) => d.assists),
  );
  const scoreNow = scored ? total((d) => d.score_sum ?? 0) / scored : null;

  // Compared with the stretch of the same length just before this one
  const before = ready && data.previous?.games ? data.previous : null;
  const versus = (now: number, then: number | null | undefined, digits: number) => {
    if (then == null) return undefined;
    const delta = now - then;
    // Change pill: the arrow says better or worse against the stretch before
    return (
      <span className={delta >= 0 ? "text-quality-good" : "text-quality-poor"}>
        {delta >= 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(digits)}
      </span>
    );
  };

  const bar = (
    <div className="app-tile @container flex shrink-0 flex-col gap-1.5 !px-3 !py-2">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-headline font-bold text-lol-text-bright">Trends</h1>
        <Figure label="matches" value={ready ? formatNumber(games) : "—"} />
        <Figure
          label="win rate"
          value={ready ? `${average.toFixed(1)}%` : "—"}
          note={versus(average, before ? rate(before.wins, before.games) : null, 1)}
          className={average >= 50 ? "text-lol-win" : "text-lol-loss-text"}
        />
        <Figure
          label="kda"
          value={
            ready ? (
              <QualityValue tier={qualityTier("kda", kdaNow, qualityMode(queue))}>
                {kdaNow.toFixed(2)}
              </QualityValue>
            ) : (
              "—"
            )
          }
          note={versus(
            kdaNow,
            before ? kdaOf(before.kills, before.deaths, before.assists) : null,
            2,
          )}
        />
        <Figure
          label="score"
          value={
            scoreNow != null ? (
              <QualityValue tier={qualityTier("score", scoreNow, null)}>
                {scoreNow.toFixed(0)}
              </QualityValue>
            ) : (
              "—"
            )
          }
          note={scoreNow != null ? versus(scoreNow, before?.score, 1) : undefined}
        />
        <Figure
          label="played"
          value={ready ? `${Math.round(total((d) => d.duration_sum) / 3600)}h` : "—"}
          note={ready ? `${(games / data.daily.length).toFixed(1)} a day` : undefined}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <nav className="flex flex-wrap gap-0.5" aria-label="Trend tabs">
          {tabs.map((t) => (
            <button
              type="button"
              key={t.id}
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-tile px-2.5 py-1 font-display text-title @min-[1250px]:px-3 font-bold uppercase tracking-wider transition-colors ${
                tab === t.id
                  ? "bg-card-active text-lol-text-bright ring-1 ring-inset ring-line-hover"
                  : "text-lol-text-bright hover:bg-white/[0.08]"
              }`}
            >
              {t.title}
            </button>
          ))}
        </nav>
        <InfoTip>{TABS.find((t) => t.id === tab)?.about}</InfoTip>
        <div
          className="ml-auto inline-flex flex-wrap gap-1 @max-[979px]:ml-0 @max-[979px]:w-full rounded-tile border-2 border-[color-mix(in_srgb,var(--theme-crimson)_45%,var(--theme-border))] bg-[var(--theme-card)] p-0.5"
          role="group"
          aria-label="Time range"
        >
          {TIME_RANGES.map((range) => (
            <button
              type="button"
              key={range.value}
              aria-pressed={timeRange === range.value}
              aria-label={range.label}
              title={range.label}
              onClick={() => setTimeRange(range.value)}
              className={`rounded-tile px-2.5 py-1 font-display text-body @max-[979px]:flex-1 font-bold transition-colors ${
                timeRange === range.value
                  ? "bg-card-active text-lol-text-bright ring-1 ring-inset ring-line-hover"
                  : "text-lol-text-bright hover:bg-white/[0.08]"
              }`}
            >
              <span className="hidden @max-[979px]:inline @min-[1250px]:inline">{range.label}</span>
              <span className="@max-[979px]:hidden @min-[1250px]:hidden">{range.short}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  // The bar stays put; only the tab's content scrolls beneath it
  const frame = (body: ReactNode) => (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-3">
      {bar}
      <div className="flex min-h-0 flex-1 flex-col gap-3 scroll-themed overflow-y-auto pr-1">
        {body}
      </div>
    </div>
  );

  // The matchup panels run their own queries, so a period without games must not hide them
  if (tab === "matchups") return frame(matchups);
  if (tab === "deaths") return frame(deaths);
  if (tab === "augments") return frame(augments);

  if (!ready) {
    return frame(
      <>
        <div className="app-tile text-center">
          <p className="text-body font-semibold text-lol-text-bright">
            {error
              ? "Failed to load trends."
              : data
                ? "No trend data for this scope"
                : "Loading trends…"}
          </p>
          {error && (
            <>
              <p className="mt-1 text-caption text-lol-text">{error}</p>
              <button
                type="button"
                onClick={() => void onRetry()}
                className="mt-4 rounded-tile border border-lol-border px-3 py-1.5 text-caption font-semibold text-lol-text transition-colors hover:border-line-hover hover:text-lol-text-bright"
              >
                Retry
              </button>
            </>
          )}
        </div>
      </>,
    );
  }

  const unit = unitOf(timeRange);
  const minGames = Math.max(MIN_GAMES, Math.round(games * 0.03));
  const sessions = sessionEffects(data.timeline);
  const pick = (splits: Split[], side: "best" | "worst") => {
    const enough = splits.filter((s) => s.games >= minGames);
    const sorted = [...enough].sort((a, b) => rate(b.wins, b.games) - rate(a.wins, a.games));
    return side === "best" ? sorted[0] : sorted[sorted.length - 1];
  };
  // Two hours in a row, as the peak hours elsewhere on the page
  const hourPairs = Array.from({ length: 24 }, (_, start) => {
    const cells = data.hours.filter((h) => h.hour === start || h.hour === (start + 1) % 24);
    return {
      label: `${start}:00–${(start + 2) % 24}:00`,
      games: cells.reduce((sum, c) => sum + c.games, 0),
      wins: cells.reduce((sum, c) => sum + c.wins, 0),
    };
  });
  const champion = pick(
    data.championMost.map((c) => ({
      label: getChampionName(champions, c.championId),
      games: c.games,
      wins: c.wins,
    })),
    "best",
  );
  const takeaways: Takeaway[] = (
    [
      ["Best champion", champion],
      [
        "Worst day",
        pick(
          data.weekdays.map((w) => ({
            label: WEEKDAY_FULL[w.weekday],
            games: w.games,
            wins: w.wins,
          })),
          "worst",
        ),
      ],
      ["Best in a sitting", pick(sessions.slots, "best")],
      ["Best hours", pick(hourPairs, "best")],
      ["After a loss", sessions.after[1]],
      ["Best game length", pick(byLength(data.timeline), "best")],
    ] as const
  ).flatMap(([kind, split]) =>
    split && split.games > 0
      ? [
          {
            kind,
            title: kind === "After a loss" ? "the next game" : split.label,
            games: split.games,
            value: rate(split.wins, split.games),
            delta: rate(split.wins, split.games) - average,
          },
        ]
      : [],
  );

  return frame(
    <>
      {tab === "overview" && (
        <Overview
          data={data}
          periods={buildPeriods(data.daily, unit)}
          unit={unit}
          takeaways={takeaways}
          minGames={minGames}
          average={average}
        />
      )}
      {tab === "performance" && <Performance data={data} games={games} average={average} />}
      {tab === "habits" && <Habits data={data} average={average} />}
      {tab === "activity" && <WhenYouPlay data={data} range={timeRange} />}
      {tab === "history" && <History data={data} rangeLabel={rangeLabel} />}
    </>,
  );
}
