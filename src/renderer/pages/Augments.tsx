import { useListPlace } from "../hooks/useListPlace";
import { QualityModeContext } from "../components/QualityValue";
import { rateColor } from "../components/TrendRate";
import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useIpc, useScopedIpc } from "../hooks/useIpc";
import { useActiveAccount } from "../hooks/useActiveAccount";
import {
  useAugmentData,
  useChampionData,
  getAugmentName,
  getChampionName,
} from "../hooks/useChampions";
import { useActiveMode } from "../hooks/useActiveMode";
import { MODES, modeHasAugments } from "../lib/dataMode";
import { EmptyState } from "../components/EmptyState";
import { useScopedQueue } from "../lib/historyScope";
import { useViewState } from "../hooks/useViewState";
import AugmentIcon from "../components/AugmentIcon";
import ChampionIcon from "../components/ChampionIcon";
import QueueSelect from "../components/QueueSelect";
import PatchSelect from "../components/PatchSelect";
import { patchTrend } from "../lib/trendStats";
import { StatHeader } from "../components/StatHeader";
import { Segmented } from "../components/ChampionMeta";
import WinRateBar from "../components/WinRateBar";
import { SearchInput } from "../components/SearchInput";
import { QualityValue } from "../components/QualityValue";
import RiotText from "../components/RiotText";
import { Button } from "../components/ui/button";
import { formatNumber, formatPatch } from "../lib/format";
import type { HomeTimePeriod } from "../../shared/api";
import { PeriodButtons } from "../components/PeriodButtons";
import { StatTable, type StatColumn } from "../components/StatTable";
import { HoverTipsContext } from "../components/HoverTips";
import { qualityTier } from "../lib/quality";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { augmentRarities, onTheme } from "../lib/gamePalettes";
import { isAugmentQueue, qualityMode } from "../../shared/queues";

type Row = {
  id: number;
  name: string;
  desc: string;
  group: string;
  color: string;
  games: number;
  wins: number;
  trend?: number;
  kda: number;
  score: number | null;
  champions: { champion_id: number; picks: number; wins: number }[];
};
type SortKey = "games" | "winRate" | "trend" | "name";
// Fewer picks than this and a win rate is not highlighted
const HIGHLIGHT_MIN_PICKS = 25;
// Tiles shown per rarity before "Show all"
const PREVIEW = 12;
// Ranking tiles per page, four pages at most
const RANK_PAGE = 5;
const SORTS: { value: SortKey; label: string }[] = [
  { value: "games", label: "Most picked" },
  { value: "winRate", label: "Win rate" },
  { value: "trend", label: "Rising" },
  { value: "name", label: "Name" },
];
const winRate = (r: Row) => (r.games > 0 ? (r.wins / r.games) * 100 : 0);
const signed = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;
const tone = (v: number) => (v >= 0 ? "text-lol-win" : "text-lol-loss-text");
const RARITIES = [
  { key: "kSilver", label: "Silver", color: "var(--theme-rank-silver)" },
  {
    key: "kGold",
    label: "Gold",
    color: onTheme(augmentRarities.gold),
  },
  {
    key: "kPrismatic",
    label: "Prismatic",
    color: onTheme(augmentRarities.prismatic),
  },
] as const;

export function rarityOf(rarity: string | undefined) {
  return RARITIES.find((r) => r.key === rarity || r.label.toLowerCase() === rarity?.toLowerCase());
}

type LeaderRow = { row: Row; value: ReactNode; ratio: number };

// One record: the leader large, places two to five below with a bar against the leader
function AugmentLeaderTile({
  title,
  rows,
  empty,
  patch,
  onPick,
}: {
  title: string;
  rows: LeaderRow[];
  empty?: string;
  patch: string | undefined;
  onPick: (id: number) => void;
}) {
  const [first, ...rest] = rows;
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-panel border border-line bg-lol-card p-[var(--theme-space-panel)]">
      <h3 className="text-section font-semibold tracking-[-0.044em] text-lol-text-bright">
        {title}
      </h3>
      {!first ? (
        <p className="py-6 text-center text-caption text-fg-subtle">
          {empty ?? `No augments with ${HIGHLIGHT_MIN_PICKS}+ picks`}
        </p>
      ) : (
        <>
          <button
            type="button"
            onClick={() => onPick(first.row.id)}
            className="flex min-w-0 items-center gap-3 text-left"
          >
            <span
              className="shrink-0 overflow-hidden rounded-full border-2"
              style={{ borderColor: first.row.color }}
            >
              <AugmentIcon augmentId={first.row.id} size={56} patch={patch} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-name font-semibold text-lol-text-bright">
                {first.row.name}
              </span>
              <span className="block truncate text-caption" style={{ color: first.row.color }}>
                {first.row.group} · {formatNumber(first.row.games)} picks
              </span>
              <span className="mt-1 block text-[clamp(23px,calc(var(--cw,1200px)*0.0182),37px)] font-semibold leading-none tracking-[-0.03em] tabular-nums text-lol-text-bright">
                {first.value}
              </span>
            </span>
          </button>
          <div className="mt-auto flex flex-col gap-1 border-t border-line pt-3">
            {rest.map((r, i) => (
              <button
                key={r.row.id}
                type="button"
                onClick={() => onPick(r.row.id)}
                className="flex min-h-[39px] min-w-0 items-center gap-2 rounded-inner text-left text-caption text-lol-text transition-colors hover:text-lol-text-bright"
              >
                <span className="w-3 tabular-nums">{i + 2}</span>
                <span
                  className="shrink-0 overflow-hidden rounded-full border"
                  style={{ borderColor: r.row.color }}
                >
                  <AugmentIcon augmentId={r.row.id} size={32} patch={patch} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lol-text-bright">{r.row.name}</span>
                  <span className="mt-1 block h-[3px] overflow-hidden rounded-full bg-white/10">
                    <i
                      className="block h-full rounded-item bg-lavender/70"
                      style={{ width: `${r.ratio * 100}%` }}
                    />
                  </span>
                </span>
                <span className="shrink-0 text-right text-[clamp(14px,1vw,20px)] font-semibold tabular-nums text-lol-text-bright">
                  {r.value}
                  {title !== "Most picked" && (
                    <span className="block text-label font-normal text-lol-text">
                      {formatNumber(r.row.games)} picks
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function Augments() {
  const navigate = useNavigate();
  const [patch, setPatch] = useViewState<string | undefined>("augments.patch", undefined);
  const [queue, setQueue] = useViewState<number | undefined>("augments.queue", undefined);
  const scopedQueue = useScopedQueue(queue);
  const [dataMode] = useActiveMode();
  const mode = qualityMode(scopedQueue);
  const [timePeriod, setTimePeriod] = useViewState<HomeTimePeriod>("augments.timePeriod", "full");
  const [group, setGroup] = useViewState("augments.group", "All");
  const [minGames, setMinGames] = useViewState("augments.minGames", 0);
  const [search, setSearch] = useViewState("augments.search", "");
  const [sort, setSort] = useViewState<SortKey>("augments.sort", "games");
  const [open, setOpen] = useState<string[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [rankBy, setRankBy] = useState<"games" | "winRate">("games");
  const [rankPage, setRankPage] = useState(0);
  const [activeAccountRaw] = useActiveAccount();
  const account = activeAccountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccountRaw;
  const augmentData = useAugmentData(patch);
  const champData = useChampionData();
  const { data, loading, error, refetch } = useScopedIpc(
    () => window.api.getAugmentStatsDetailed(patch, scopedQueue, account, timePeriod),
    [patch, scopedQueue, account, timePeriod],
  );
  const { data: patchOptions } = useIpc<{ patches: string[] }>(
    () => window.api.getMatchFilterOptions(),
    [],
  );
  const patches = patchOptions?.patches ?? [];
  const currentPatch = patch ?? patches[0];
  const previousPatch =
    currentPatch == null ? undefined : patches[patches.indexOf(currentPatch) + 1];
  const { data: previousData, error: previousError } = useScopedIpc(
    () =>
      previousPatch
        ? window.api.getAugmentStatsDetailed(previousPatch, scopedQueue, account, timePeriod)
        : Promise.resolve(null),
    [previousPatch, scopedQueue, account, timePeriod],
  );

  // With all patches selected the table is all-time, but the trend still compares two patches
  const { data: newestData, error: newestError } = useScopedIpc(
    () =>
      !patch && currentPatch
        ? window.api.getAugmentStatsDetailed(currentPatch, scopedQueue, account, timePeriod)
        : Promise.resolve(null),
    [patch, currentPatch, scopedQueue, account, timePeriod],
  );

  const rows = useMemo<Row[]>(() => {
    const previous = new Map(
      (previousError ? null : previousData)?.augments.map((row) => [row.augment_id, row]),
    );
    const newest = new Map(
      (patch ? data : newestError ? null : newestData)?.augments.map((row) => [
        row.augment_id,
        row,
      ]),
    );
    return (data?.augments ?? []).map((row) => {
      const rarity = rarityOf(augmentData[row.augment_id]?.rarity);
      return {
        id: row.augment_id,
        name: getAugmentName(augmentData, row.augment_id),
        group: rarity?.label ?? "Unknown",
        color: rarity?.color ?? "var(--theme-slate)",
        desc: augmentData[row.augment_id]?.desc ?? "",
        games: row.picks,
        wins: row.wins,
        trend: patchTrend(newest.get(row.augment_id), previous.get(row.augment_id)),
        kda: (row.kills + row.assists) / Math.max(row.deaths, 1),
        score: row.avgScore,
        champions: row.champions,
      };
    });
  }, [data, previousData, previousError, newestData, newestError, augmentData, patch]);

  const totals = useMemo(() => {
    const games = rows.reduce((sum, r) => sum + r.games, 0);
    const wins = rows.reduce((sum, r) => sum + r.wins, 0);
    const enough = rows.filter((r) => r.games >= HIGHLIGHT_MIN_PICKS);
    const best = (list: Row[], score: (r: Row) => number) =>
      list.reduce<Row | null>((a, b) => (!a || score(b) > score(a) ? b : a), null);
    return {
      games,
      average: games ? (wins / games) * 100 : 0,
      popular: best(rows, (r) => r.games),
      strongest: best(enough, winRate),
      weakest: best(enough, (r) => -winRate(r)),
      rising: best(
        enough.filter((r) => (r.trend ?? 0) > 0),
        (r) => r.trend ?? 0,
      ),
    };
  }, [rows]);
  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    const value = (r: Row) =>
      sort === "games" ? r.games : sort === "winRate" ? winRate(r) : (r.trend ?? -Infinity);
    return rows
      .filter(
        (r) =>
          (group === "All" || r.group === group) &&
          r.games >= minGames &&
          (!query || r.name.toLowerCase().includes(query)),
      )
      .sort((a, b) =>
        sort === "name" ? a.name.localeCompare(b.name) : value(b) - value(a) || b.games - a.games,
      );
  }, [rows, group, minGames, search, sort]);
  const sections = [...RARITIES].reverse().map((r) => r.label);
  const known = new Set<string>(sections);
  const sectionRows = [...sections, "Unknown"]
    .map((label) => ({
      label,
      color: rarityOf(label)?.color,
      list: visible.filter((r) => (known.has(r.group) ? r.group : "Unknown") === label),
    }))
    .filter((s) => s.list.length > 0);
  // A record tile may pick an augment the filters hide
  const selected = rows.find((r) => r.id === picked) ?? visible[0] ?? null;
  const hasRows = rows.length > 0;
  const rated = (r: Row) => (
    <QualityValue tier={qualityTier("winRate", winRate(r), mode, r.games)} games={r.games}>
      {winRate(r).toFixed(1)}%
    </QualityValue>
  );
  // Top five by one measure, each with its share of the leader's value for the bar
  const top = (
    list: Row[],
    measure: (r: Row) => number,
    show: (r: Row) => ReactNode,
  ): LeaderRow[] => {
    const best = [...list].sort((x, y) => measure(y) - measure(x) || y.games - x.games).slice(0, 5);
    const lead = best[0] ? Math.abs(measure(best[0])) : 0;
    return best.map((row) => ({
      row,
      value: show(row),
      ratio: lead > 0 ? Math.max(0.04, Math.abs(measure(row)) / lead) : 1,
    }));
  };
  const enough = rows.filter((r) => r.games >= HIGHLIGHT_MIN_PICKS);
  const leaderTiles = [
    {
      title: "Most picked",
      rows: top(
        rows,
        (r) => r.games,
        (r) => formatNumber(r.games),
      ),
    },
    { title: "Best win rate", rows: top(enough, winRate, rated) },
    { title: "Worst win rate", rows: top(enough, (r) => -winRate(r), rated) },
    {
      title: "Rising since last patch",
      empty: enough.some((r) => r.trend != null)
        ? "No augment is rising"
        : "Not enough games to compare patches",
      rows: top(
        enough.filter((r) => (r.trend ?? 0) > 0),
        (r) => r.trend ?? 0,
        (r) => <span className={tone(r.trend ?? 0)}>{signed(r.trend ?? 0)}</span>,
      ),
    },
  ];
  const ranked = (rankBy === "games" ? [...rows] : [...enough])
    .sort((a, b) =>
      rankBy === "games" ? b.games - a.games : winRate(b) - winRate(a) || b.games - a.games,
    )
    .slice(0, RANK_PAGE * 4);
  const rankPages = Math.max(1, Math.ceil(ranked.length / RANK_PAGE));
  // A narrower patch or queue can leave the stored page past the end
  const rankAt = Math.min(rankPage, rankPages - 1);
  const rankShown = ranked.slice(rankAt * RANK_PAGE, (rankAt + 1) * RANK_PAGE);
  const place = useListPlace(
    "augments",
    JSON.stringify([account, scopedQueue, patch, timePeriod, minGames, search, sort, group]),
    data != null,
  );
  // The table has its own rarity buttons, so it takes the other filters only
  const query = search.trim().toLowerCase();
  const tableRows = rows.filter(
    (r) => r.games >= minGames && (!query || r.name.toLowerCase().includes(query)),
  );
  const openAugment = (id: number) => navigate(`/augments/${id}`);
  const columns: StatColumn<Row>[] = [
    {
      key: "name",
      label: "Augment",
      left: true,
      value: (r) => r.name,
      render: (r) => (
        <span className="flex items-center gap-2 font-semibold text-lol-text-bright">
          <AugmentIcon augmentId={r.id} size={32} patch={patch} />
          {r.name}
        </span>
      ),
    },
    {
      key: "rarity",
      label: "Rarity",
      left: true,
      value: (r) => RARITIES.findIndex((x) => x.label === r.group),
      render: (r) => <span style={{ color: r.color }}>{r.group}</span>,
    },
    { key: "games", label: "Games", value: (r) => r.games, render: (r) => formatNumber(r.games) },
    { key: "winRate", label: "Win rate", value: winRate, render: rated },
    { key: "kda", label: "KDA", value: (r) => r.kda, render: (r) => r.kda.toFixed(2) },
    {
      key: "score",
      label: "Rating",
      value: (r) => r.score,
      render: (r) => r.score?.toFixed(0) ?? "—",
    },
    {
      key: "trend",
      label: "Trend",
      value: (r) => r.trend,
      render: (r) =>
        r.trend == null ? "—" : <span className={tone(r.trend)}>{signed(r.trend)}</span>,
    },
  ];
  if (!modeHasAugments(dataMode))
    return (
      <EmptyState
        variant="roomy"
        text={`${MODES[dataMode].label} has no augments. Switch to ARAM Mayhem, Arena or All matches.`}
      />
    );
  return (
    <HoverTipsContext.Provider value={false}>
      <QualityModeContext.Provider value={mode}>
        <div ref={place.ref} className="flex min-h-full w-full flex-col gap-6">
          <StatHeader
            title="Augments"
            variant="inline"
            subtitle="Compare effects and win rates by tier."
            artKey="Senna"
            busy={loading}
            stats={[
              { label: "Augments", value: loading ? "—" : formatNumber(rows.length) },
              { label: "Picks", value: loading ? "—" : formatNumber(totals.games) },
              {
                label: "Average win rate",
                value: loading || totals.games === 0 ? "—" : `${totals.average.toFixed(1)}%`,
              },
              {
                label: "Patch",
                value: formatPatch(patch ?? currentPatch ?? "All"),
                sub: previousPatch ? `trend vs ${formatPatch(previousPatch)}` : undefined,
              },
            ]}
          />
          {!loading && totals.games > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-section font-semibold tracking-[-0.044em] text-lol-text-bright">
                  Augment rankings
                </h2>
                <div className="flex items-center gap-1 rounded-tile border border-line bg-lol-card p-1">
                  {(
                    [
                      ["games", "Most played"],
                      ["winRate", "Win rate"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={rankBy === key}
                      onClick={() => {
                        setRankBy(key);
                        setRankPage(0);
                      }}
                      className={`rounded-item px-3 py-1 text-caption font-semibold transition-colors ${
                        rankBy === key
                          ? "bg-button text-on-button"
                          : "text-lol-text hover:text-lol-text-bright"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="ml-auto flex items-center gap-2">
                  {[-1, 1].map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      aria-label={dir < 0 ? "Previous augments" : "Next augments"}
                      disabled={dir < 0 ? rankAt === 0 : rankAt >= rankPages - 1}
                      onClick={() => setRankPage(rankAt + dir)}
                      className="flex h-9 w-9 items-center justify-center rounded-item border border-line bg-black/45 text-section text-lol-text-bright backdrop-blur transition-colors hover:bg-card-active disabled:opacity-40"
                    >
                      {dir < 0 ? "‹" : "›"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 min-[75rem]:grid-cols-5">
                {rankShown.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => navigate(`/augments/${r.id}`)}
                    style={{
                      background: `linear-gradient(180deg, color-mix(in srgb, ${r.color} 16%, var(--theme-card)) 0%, var(--theme-card) 70%)`,
                    }}
                    className="flex min-w-0 flex-col items-center gap-3 rounded-panel border border-line p-[var(--theme-space-panel)] text-center outline-none transition-colors hover:border-line-hover focus-visible:ring-2 focus-visible:ring-lavender"
                  >
                    <span className="text-caption font-medium" style={{ color: r.color }}>
                      {formatNumber(r.games)} games · {r.group}
                    </span>
                    <span
                      className="overflow-hidden rounded-full border-2 shadow-lg"
                      style={{ borderColor: r.color }}
                    >
                      <AugmentIcon augmentId={r.id} size={80} patch={patch} />
                    </span>
                    <span className="max-w-full break-words text-[clamp(15px,1.12vw,22px)] font-semibold leading-tight tracking-[-0.044em] text-lol-text-bright">
                      {r.name}
                    </span>
                    <span className="line-clamp-2 min-h-[2.8em] text-body text-lol-text-bright">
                      <RiotText markup={r.desc || "No description available."} />
                    </span>
                    <span className="mt-auto flex items-baseline gap-2">
                      <span className="text-[clamp(24px,calc(var(--cw,1200px)*0.022),40px)] font-semibold leading-none tabular-nums text-lol-text-bright">
                        {winRate(r).toFixed(1)}%
                      </span>
                      <span className="text-caption text-lol-text">win rate</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
          {!loading && totals.games > 0 && (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 min-[77rem]:grid-cols-4">
                {leaderTiles.map((t) => (
                  <AugmentLeaderTile
                    key={t.title}
                    title={t.title}
                    rows={t.rows}
                    empty={t.empty}
                    patch={patch}
                    onPick={setPicked}
                  />
                ))}
              </div>
              <p className="text-caption text-lol-text">
                Best, worst and rising need {HIGHLIGHT_MIN_PICKS}+ picks; rising also needs 10+
                picks on both compared patches.
              </p>
            </div>
          )}
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[clamp(26px,2.1vw,44px)] font-semibold tracking-[-0.044em] text-lol-text-bright">
                Every augment. <span className="text-lol-text">Pick one to look closer.</span>
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <QueueSelect
                  value={queue}
                  onChange={setQueue}
                  filter={(id) => isAugmentQueue(id)}
                />
                <PatchSelect value={patch} onChange={setPatch} />
                <PeriodButtons value={timePeriod} onChange={setTimePeriod} />
                <SearchInput
                  className="h-10 w-52 !rounded-item !px-4 !font-normal !tracking-normal"
                  placeholder="Search augments"
                  aria-label="Search augments"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                items={[
                  { name: "All", count: rows.length },
                  ...RARITIES.map((r) => ({
                    name: r.label,
                    color: r.color,
                    count: rows.filter((row) => row.group === r.label).length,
                  })),
                ]}
                value={group}
                onChange={setGroup}
              />
              <Segmented
                label="Min picks"
                items={[0, 10, 25, 50].map((n) => ({
                  name: String(n),
                  label: n ? `${n}+` : "Any",
                }))}
                value={String(minGames)}
                onChange={(v) => setMinGames(Number(v))}
              />
              <Segmented
                label="Sort"
                items={SORTS.map((o) => ({ name: o.value, label: o.label }))}
                value={sort}
                onChange={(v) => setSort(v as SortKey)}
              />
            </div>
            {!loading && error && (
              <div className="flex flex-wrap items-center gap-2 text-body text-lol-text">
                <p role="status">
                  {hasRows
                    ? "Could not refresh augments. Showing last loaded results."
                    : "Could not load augments."}
                </p>
                <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
                  Retry
                </Button>
              </div>
            )}
            {loading || visible.length === 0 ? (
              (loading || !error || hasRows) && (
                <div className="py-10 text-center text-body text-lol-text" role="status">
                  {loading
                    ? "Loading…"
                    : hasRows
                      ? "No augments match these filters."
                      : "No augments recorded for this selection."}
                </div>
              )
            ) : (
              <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_clamp(285px,calc(var(--cw,1200px)*0.245),445px)]">
                <div className="flex min-w-0 flex-col gap-5">
                  {sectionRows.map((s) => {
                    const all = open.includes(s.label);
                    return (
                      <div key={s.label} className="flex flex-col gap-2">
                        <div
                          className="flex items-baseline gap-3 border-b pb-2"
                          style={{ borderColor: s.color ?? "var(--theme-slate)" }}
                        >
                          <h3 className="flex items-center gap-2 text-section font-bold text-lol-text-bright">
                            <span
                              className="h-3 w-3 rounded-full"
                              style={{ backgroundColor: s.color ?? "var(--theme-slate)" }}
                            />
                            {s.label} <span className="text-lol-text">{s.list.length}</span>
                          </h3>
                          <span className="ml-auto text-caption tabular-nums text-lol-text">
                            {formatNumber(s.list.reduce((n, r) => n + r.games, 0))} picks · avg{" "}
                            {(
                              (s.list.reduce((n, r) => n + r.wins, 0) /
                                Math.max(
                                  1,
                                  s.list.reduce((n, r) => n + r.games, 0),
                                )) *
                              100
                            ).toFixed(1)}
                            %
                          </span>
                        </div>
                        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,285px),1fr))] xl:grid-cols-3 gap-3 compact:gap-1.5">
                          {(all ? s.list : s.list.slice(0, PREVIEW)).map((r) => (
                            <button
                              type="button"
                              key={r.id}
                              onClick={() => setPicked(r.id)}
                              onDoubleClick={() => navigate(`/augments/${r.id}`)}
                              style={{
                                contentVisibility: "auto",
                                containIntrinsicSize: "auto 78px",
                              }}
                              className={`group flex min-w-0 animate-in fade-in-0 flex-col gap-3 overflow-hidden rounded-panel border border-line bg-lol-card p-[15px] compact:gap-1.5 compact:p-2.5 text-left duration-300 hover:border-line-hover ${
                                selected?.id === r.id ? "!border-white/45 bg-card-active" : ""
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-3">
                                <span
                                  className="shrink-0 overflow-hidden rounded-full border transition-transform group-hover:scale-105"
                                  style={{ borderColor: r.color }}
                                >
                                  <AugmentIcon augmentId={r.id} size={40} patch={patch} />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-start gap-2">
                                    <span className="line-clamp-2 min-w-0 flex-1 text-body font-semibold leading-tight text-lol-text-bright">
                                      {r.name}
                                    </span>
                                    {r.trend != null && (
                                      <span
                                        className={`shrink-0 text-caption font-semibold tabular-nums ${tone(r.trend)}`}
                                      >
                                        {r.trend >= 0 ? "▲" : "▼"} {Math.abs(r.trend).toFixed(1)}
                                      </span>
                                    )}
                                  </span>
                                  <span className="block text-caption text-lol-text">
                                    {formatNumber(r.games)} picks · {rated(r)}
                                  </span>
                                </span>
                              </span>
                              <span className="h-1 overflow-hidden rounded-full bg-white/10">
                                <i
                                  className="block h-full"
                                  style={{
                                    width: `${winRate(r)}%`,
                                    backgroundColor: rateColor(winRate(r), r.games, mode),
                                  }}
                                />
                              </span>
                            </button>
                          ))}
                        </div>
                        {s.list.length > PREVIEW && (
                          <button
                            type="button"
                            className="rounded-inner border border-dashed border-line py-2 text-caption font-semibold text-lol-text transition-colors hover:border-line-hover hover:text-lol-text-bright"
                            onClick={() =>
                              setOpen((o) =>
                                all ? o.filter((l) => l !== s.label) : [...o, s.label],
                              )
                            }
                          >
                            {all ? "Show fewer" : `Show all ${s.list.length}`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                {selected && (
                  <aside className="flex min-w-0 flex-col gap-4 overflow-hidden rounded-panel border border-line bg-lol-card pb-4 xl:sticky xl:top-0">
                    <div className="flex items-center gap-3 px-4 pt-4">
                      <span
                        className="shrink-0 overflow-hidden rounded-full border-2"
                        style={{ borderColor: selected.color }}
                      >
                        <AugmentIcon augmentId={selected.id} size={64} patch={patch} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[clamp(22px,1.7vw,34px)] font-semibold tracking-[-0.04em] leading-tight text-lol-text-bright [overflow-wrap:anywhere]">
                          {selected.name}
                        </div>
                        <div
                          className="text-caption font-semibold"
                          style={{ color: selected.color }}
                        >
                          {selected.group}
                        </div>
                      </div>
                    </div>
                    <div className="px-4 text-[clamp(14px,1.04vw,19px)] leading-normal text-lol-text">
                      <RiotText markup={selected.desc || "No description available."} />
                    </div>
                    <div className="grid grid-cols-2 border-y border-line">
                      {[
                        {
                          label: "Picks",
                          value: formatNumber(selected.games),
                          cls: "text-lol-text-bright",
                        },
                        {
                          label: "Win rate",
                          value: `${winRate(selected).toFixed(1)}%`,
                          cls: "text-lol-text-bright",
                        },
                        {
                          label: "Vs average",
                          value: signed(winRate(selected) - totals.average),
                          cls: tone(winRate(selected) - totals.average),
                        },
                        {
                          label: "Trend",
                          value: selected.trend == null ? "—" : signed(selected.trend),
                          cls: selected.trend == null ? "text-fg-subtle" : tone(selected.trend),
                        },
                      ].map((cell, i) => (
                        <div
                          key={cell.label}
                          className={`px-4 py-3 ${i % 2 === 1 ? "border-l border-line" : ""} ${i > 1 ? "border-t border-line" : ""}`}
                        >
                          <div className="text-caption font-medium text-lol-text">{cell.label}</div>
                          <div
                            className={`mt-1 text-section font-semibold tracking-[-0.044em] leading-none tabular-nums ${cell.cls}`}
                          >
                            {cell.value}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="px-4">
                      <div className="relative h-2 overflow-hidden rounded-full bg-lol-loss/25">
                        <i
                          className="block h-full bg-lol-win"
                          style={{ width: `${winRate(selected)}%` }}
                        />
                        <span
                          className="absolute inset-y-0 w-0.5 bg-white/70"
                          style={{ left: `${totals.average}%` }}
                        />
                      </div>
                      <div className="mt-1 text-caption text-lol-text">
                        Win rate against the average of all augments (white mark)
                      </div>
                    </div>
                    {selected.champions.length > 0 && (
                      <div className="px-4">
                        <div className="mb-2 text-caption font-medium text-lol-text">Mostly on</div>
                        <div className="flex flex-col gap-1.5">
                          {selected.champions.slice(0, 6).map((c) => (
                            <button
                              type="button"
                              key={c.champion_id}
                              onClick={() => navigate(`/champions/${c.champion_id}`)}
                              className="flex items-center gap-2.5 rounded-inner border border-line bg-black/25 px-2.5 py-1.5 text-left transition-colors hover:border-line-hover"
                            >
                              <ChampionIcon
                                championId={c.champion_id}
                                size={38}
                                className="rounded-tile"
                              />
                              <span className="min-w-0 flex-1 truncate text-body font-semibold text-lol-text-bright">
                                {getChampionName(champData, c.champion_id)}
                              </span>
                              <span className="shrink-0 text-caption tabular-nums text-lol-text">
                                {formatNumber(c.picks)}x
                              </span>
                              <WinRateBar wins={c.wins} total={c.picks} />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="px-4 pb-4">
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        onClick={() => navigate(`/augments/${selected.id}`)}
                      >
                        Open augment page
                      </Button>
                    </div>
                  </aside>
                )}
              </div>
            )}
          </section>
          {!loading && tableRows.length > 0 && (
            <StatTable
              storageKey="augments"
              title="All augments"
              rows={tableRows}
              groups={RARITIES.map((r) => r.label)}
              columns={columns}
              onOpen={openAugment}
            />
          )}
        </div>
      </QualityModeContext.Provider>
    </HoverTipsContext.Provider>
  );
}
