import { LoadingSkeleton } from "./LoadingSkeleton";
import { StatHeader } from "./StatHeader";
import { WinRate } from "./TrendRate";
import { FilterChip } from "./FilterChip";
import { useRef, type CSSProperties, type ReactNode } from "react";
import { qualityMode } from "../../shared/queues";
import { qualityTier } from "../lib/quality";
import { QualityValue } from "./QualityValue";
import type { TrendsRange } from "../../shared/api";
import type { TrendsData, TrendsDay } from "../lib/types";
import { getChampionName, useChampionData } from "../hooks/useChampions";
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
import { InfoTip, kdaOf, rate, TrendsState } from "./trends/shared";
import { WhenYouPlay } from "./trends/WhenYouPlay";

export type TimeRange = TrendsRange;

// `short` keeps the range on the tabs' line in a mid-width bar; a narrow bar gives it a full line
export const TIME_RANGES: { value: TimeRange; label: string; short: string }[] = [
  { value: "7d", label: "7 days", short: "7d" },
  { value: "14d", label: "14 days", short: "14d" },
  { value: "30d", label: "1 month", short: "1M" },
  { value: "90d", label: "3 months", short: "3M" },
  { value: "180d", label: "6 months", short: "6M" },
  { value: "1y", label: "1 year", short: "1Y" },
  { value: "all", label: "All time", short: "Full" },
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
    id: "patches",
    title: "Compare patches",
    about:
      "Compare all saved games on two patches with the same account, mode and champion filters.",
  },
  {
    id: "accounts",
    title: "Compare accounts",
    about:
      "Compare two of your saved accounts with the same filters and see how many games they share.",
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
      "The augments you take: what you pick most, what you take together, what is rising or fading (against the period before, or the last 30 days for a year or all time), and how rare your picks are.",
  },
] as const;
export type TrendsTab = (typeof TABS)[number]["id"];

// A month or less is read by day, three months by week, longer by month
export const unitOf = (range: TimeRange): PeriodUnit =>
  range === "7d" || range === "14d" || range === "30d" ? "day" : range === "90d" ? "week" : "month";

export function Figure({
  label,
  value,
  note,
  className = "text-lol-text-bright",
  style,
  art,
}: {
  // Splash behind the right side of the tile
  art?: string;
  label: string;
  value: ReactNode;
  note?: ReactNode;
  className?: string;
  // The value's colour when it comes from a scale rather than a class
  style?: CSSProperties;
}) {
  return (
    <div
      className={`relative isolate flex min-h-28 flex-col justify-center overflow-hidden rounded-panel bg-lol-card p-5 ${art ? "on-art" : ""}`}
    >
      {art && (
        <img
          alt=""
          src={art}
          className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover object-[70%_20%] opacity-40 [mask-image:linear-gradient(90deg,transparent,black)]"
        />
      )}
      <div
        className={`font-display text-lead font-bold leading-tight tabular-nums ${className}`}
        style={style}
      >
        {value}
      </div>
      <div className="text-body text-lol-text">{label}</div>
      {note && <div className="text-body text-lol-text">{note}</div>}
    </div>
  );
}

export function TrendsView({
  data,
  error,
  onRetry,
  refreshing,
  timeRange,
  setTimeRange,
  storedTab,
  setTab,
  patches,
  accounts,
  matchups,
  augments,
  deaths,
  queue,
}: {
  data: TrendsData | null;
  error: string | null;
  onRetry: () => Promise<void>;
  refreshing?: boolean;
  timeRange: TimeRange;
  setTimeRange: (timeRange: TimeRange) => void;
  storedTab: TrendsTab;
  setTab: (tab: TrendsTab) => void;
  patches: ReactNode;
  accounts: ReactNode;
  // The panels over all saved games, shown on their own tab
  matchups: ReactNode;
  deaths: ReactNode;
  // Only in the modes that have augments; null hides the tab
  augments: ReactNode | null;
  // Picks the quality thresholds; all queues get none, as they mix modes
  queue: number | undefined;
}) {
  const champions = useChampionData();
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

  const content = useRef<HTMLDivElement>(null);
  const showTop = () => {
    const section = content.current;
    const scroller = section?.closest("main");
    if (section && scroller) {
      const offset = section.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      if (offset < 0) scroller.scrollTop += offset;
    }
  };
  const bar = (
    <div className="sticky top-0 z-20 flex flex-wrap items-center gap-1 [&_button]:py-1.5 [&_button]:text-body rounded-panel bg-lol-card p-2">
      <nav className="flex flex-wrap gap-1" aria-label="Trend tabs">
        {tabs.map((t) => (
          <FilterChip
            key={t.id}
            active={tab === t.id}
            onClick={() => {
              showTop();
              setTab(t.id);
            }}
          >
            {t.title}
          </FilterChip>
        ))}
      </nav>
      <InfoTip>{TABS.find((t) => t.id === tab)?.about}</InfoTip>
      {tab !== "patches" && (
        <div className="ml-auto flex flex-wrap gap-1" role="group" aria-label="Time range">
          {TIME_RANGES.map((range) => (
            <FilterChip
              key={range.value}
              active={timeRange === range.value}
              title={range.label}
              onClick={() => {
                showTop();
                setTimeRange(range.value);
              }}
            >
              <span aria-hidden="true">{range.short}</span>
              <span className="sr-only">{range.label}</span>
            </FilterChip>
          ))}
        </div>
      )}
    </div>
  );

  // The other tabs read their own data; these show the previous scope's until the reply arrives
  const stale =
    refreshing && ["overview", "performance", "habits", "activity", "history"].includes(tab);
  const frame = (body: ReactNode) => (
    <div
      data-surface="operate"
      className="flex w-full flex-col gap-6 [&>section:first-child_dl]:mt-2"
    >
      <StatHeader
        large
        title="Trends"
        artKey="Lux"
        stats={
          tab === "patches" || tab === "accounts"
            ? []
            : [
                { label: "Matches", value: ready ? formatNumber(games) : "—" },
                {
                  label: "Win rate",
                  value: ready ? average.toFixed(1) + "%" : "—",
                  display: ready ? (
                    <WinRate rate={average} games={games} mode={qualityMode(queue)} />
                  ) : undefined,
                  sub: versus(average, before ? rate(before.wins, before.games) : null, 1),
                },
                {
                  label: "KDA",
                  value: ready ? kdaNow.toFixed(2) : "—",
                  display: ready ? (
                    <QualityValue tier={qualityTier("kda", kdaNow, qualityMode(queue))}>
                      {kdaNow.toFixed(2)}
                    </QualityValue>
                  ) : undefined,
                  sub: versus(
                    kdaNow,
                    before ? kdaOf(before.kills, before.deaths, before.assists) : null,
                    2,
                  ),
                },
                {
                  label: "Rift Rating",
                  value: scoreNow?.toFixed(0) ?? "—",
                  display:
                    scoreNow != null ? (
                      <QualityValue tier={qualityTier("score", scoreNow, null)}>
                        {scoreNow.toFixed(0)}
                      </QualityValue>
                    ) : undefined,
                  sub: scoreNow != null ? versus(scoreNow, before?.score, 1) : undefined,
                },
                {
                  label: "Time played",
                  value: ready ? Math.round(total((d) => d.duration_sum) / 3600) + "h" : "—",
                },
                {
                  label: "Games / active day",
                  value: ready ? (games / data.daily.length).toFixed(1) : "—",
                },
              ]
        }
      />
      <div ref={content} className="flex flex-col gap-5">
        {bar}
        <div
          className="flex flex-col gap-5"
          data-stale-data={stale}
          aria-busy={stale}
          inert={stale}
        >
          {body}
        </div>
      </div>
    </div>
  );

  if (tab === "matchups") return frame(matchups);
  if (tab === "patches") return frame(patches);
  if (tab === "accounts") return frame(accounts);
  if (tab === "deaths") return frame(deaths);
  if (tab === "augments") return frame(augments);

  if (!ready) {
    return frame(
      !data && !error ? (
        <LoadingSkeleton layout="chart" />
      ) : (
        <TrendsState
          text={error ? "Failed to load trends." : data ? "No trend data for this scope" : ""}
          error={error}
          onRetry={onRetry}
        />
      ),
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
