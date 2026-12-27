import { useCallback, useMemo, useState } from "react";
import { rateBarColor } from "../components/TrendRate";
import { QualityModeContext } from "../components/QualityValue";
import { qualityMode } from "../../shared/queues";
import { kdaValue, qualityTier, scoreClass } from "../lib/quality";
import { QualityValue } from "../components/QualityValue";
import { ListOrdered } from "lucide-react";
import { useNavigate } from "react-router-dom";
import type { ChampionStats, HomeTimePeriod } from "../../shared/api";
import ChampionIcon from "../components/ChampionIcon";
import ScrollMore from "../components/ScrollMore";
import { useListPlace } from "../hooks/useListPlace";
import { StatHeader } from "../components/StatHeader";
import { Title } from "../components/live/shared";
import { ChampionCombobox } from "../components/ChampionCombobox";
import QueueSelect from "../components/QueueSelect";
import { HoverTipsContext } from "../components/HoverTips";
import PatchSelect from "../components/PatchSelect";
import { Button } from "../components/ui/button";
import {
  ChampionCard,
  LeadCards,
  LeaderTile,
  MetaBoard,
  Segmented,
  SortBar,
  type LeaderRow,
  type MetaView,
} from "../components/ChampionMeta";
import { getAccountsWithData, getChampionName, useChampionData } from "../hooks/useChampions";
import { useScopedQueue } from "../lib/historyScope";
import { useIpc, useScopedIpc } from "../hooks/useIpc";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useViewState } from "../hooks/useViewState";
import { formatNumber } from "../lib/format";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";

type ColumnKey =
  | "champion"
  | "games"
  | "wins"
  | "losses"
  | "wr"
  | "kda_detail"
  | "kda"
  | "csmin"
  | "score"
  | "mvp"
  | "dmg"
  | "gold"
  | "mk";

const COLUMNS: Array<{
  key: ColumnKey | null;
  label: string;
  align: "text-left" | "text-right" | "text-center";
}> = [
  { key: null, label: "#", align: "text-center" },
  { key: "champion", label: "Champion", align: "text-left" },
  { key: "games", label: "Games", align: "text-right" },
  { key: "wins", label: "W", align: "text-right" },
  { key: "losses", label: "L", align: "text-right" },
  { key: "wr", label: "Win rate", align: "text-right" },
  { key: "kda_detail", label: "K/D/A", align: "text-right" },
  { key: "kda", label: "KDA", align: "text-right" },
  { key: "csmin", label: "CS/min", align: "text-right" },
  { key: "score", label: "Rating", align: "text-right" },
  { key: "mvp", label: "MVP / ACE", align: "text-right" },
  { key: "dmg", label: "Avg dmg", align: "text-right" },
  { key: "gold", label: "Avg gold", align: "text-right" },
  { key: "mk", label: "Multikills", align: "text-right" },
];

// Wide columns for the larger type; win rate holds pill + bar on one line
const CHAMP_GRID =
  "grid min-w-[1174px] grid-cols-[minmax(36px,.46fr)_minmax(160px,1.9fr)_minmax(56px,.84fr)_repeat(2,minmax(44px,.56fr))_minmax(150px,1.75fr)_minmax(132px,1.82fr)_minmax(58px,.8fr)_minmax(62px,.82fr)_minmax(58px,.78fr)_minmax(84px,1.02fr)_repeat(2,minmax(80px,1.13fr))_minmax(128px,1.62fr)] items-center";

export default function Champions() {
  const champData = useChampionData();
  const navigate = useNavigate();
  const openChampion = useCallback((id: number) => void navigate(`/champions/${id}`), [navigate]);
  const [patch, setPatch] = useViewState<string | undefined>("champions.patch", undefined);
  const [queue, setQueue] = useViewState<number | undefined>("champions.queue", undefined);
  const scopedQueue = useScopedQueue(queue);
  const [activeAccountRaw] = useActiveAccount();
  const account = activeAccountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccountRaw;
  const { data: accounts } = useIpc(getAccountsWithData, [], false);
  const selectedAccount = accounts?.find((item) => item.puuid === account);
  const accountLabel =
    account === "all"
      ? "All accounts"
      : selectedAccount?.gameName
        ? `${selectedAccount.gameName}${selectedAccount.tagLine ? `#${selectedAccount.tagLine}` : ""}`
        : "Selected account";

  const [timePeriod, setTimePeriod] = useViewState<HomeTimePeriod>("champions.timePeriod", "full");
  const periodLabel = timePeriod === "full" ? "All time" : `Last ${timePeriod}`;

  const { data, loading, error, refetch, isPlaceholderData } = useScopedIpc(
    () => window.api.getChampionStats(patch, scopedQueue, account, timePeriod),
    [patch, scopedQueue, account, timePeriod],
    true,
    { resource: "champions", keepPreviousData: true },
  );

  const [championFilter, setChampionFilter] = useViewState<number | null>(
    "champions.championFilter",
    null,
  );
  const [searchText, setSearchText] = useViewState("champions.query", "");
  const [searchReset, setSearchReset] = useState(0);
  const [view, setView] = useViewState<"cards" | "table">("champions.view", "cards");
  const [role, setRole] = useViewState("champions.role", "All");
  const [metaView, setMetaView] = useViewState<MetaView>("champions.metaView", "quadrants");
  const [sortKey, setSortKey] = useViewState<ColumnKey>("champions.tableSortKey", "games");
  const [sortDir, setSortDir] = useViewState<"asc" | "desc">("champions.tableSortDir", "desc");

  const place = useListPlace(
    "champions",
    JSON.stringify([
      championFilter,
      role,
      view,
      searchText,
      sortKey,
      sortDir,
      patch,
      scopedQueue,
      account,
      timePeriod,
    ]),
    data != null && !isPlaceholderData,
  );

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = searchText.trim().toLowerCase();
    return data.filter((c) => {
      if (championFilter != null && c.champion_id !== championFilter) return false;
      if (role !== "All" && champData[c.champion_id]?.class !== role) return false;
      if (q && championFilter == null) {
        const name = getChampionName(champData, c.champion_id).toLowerCase();
        if (!name.includes(q)) return false;
      }
      return true;
    });
  }, [data, championFilter, searchText, champData, role]);

  const sorted = useMemo(() => {
    const valueOf = (r: ChampionStats, key: ColumnKey): number | string => {
      switch (key) {
        case "champion":
          return getChampionName(champData, r.champion_id);
        case "games":
          return r.games;
        case "wins":
          return r.wins;
        case "losses":
          return r.games - r.wins;
        case "wr":
          return r.games > 0 ? r.wins / r.games : 0;
        case "kda_detail":
          return r.avg_kills; // the first number in the cell, so the order can be read off
        case "kda":
          return r.deaths > 0 ? (r.kills + r.assists) / r.deaths : r.kills + r.assists;
        case "csmin":
          return r.avg_cs_per_min ?? -1;
        case "score":
          return r.avg_score ?? -1;
        case "mvp":
          return r.mvps + r.aces;
        case "dmg":
          return r.avg_damage;
        case "gold":
          return r.avg_gold;
        case "mk":
          return r.double_kills + r.triple_kills + r.quadra_kills + r.penta_kills;
      }
    };

    // Cards put a score or damage figure up front: under 5 games must not top the list
    const floor = view === "cards" && (sortKey === "score" || sortKey === "dmg") ? 5 : 0;
    const copy = [...filtered];
    copy.sort((a, b) => {
      const thin = Number(a.games < floor) - Number(b.games < floor);
      if (thin !== 0) return thin;
      const va = valueOf(a, sortKey);
      const vb = valueOf(b, sortKey);
      if (va === vb) return 0;
      const cmp = va > vb ? 1 : -1;
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [filtered, champData, sortKey, sortDir, view]);

  const handleSort = (key: ColumnKey) => {
    if (key === sortKey) {
      setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "champion" ? "asc" : "desc");
    }
  };

  const totalGames = filtered.reduce((sum, champion) => sum + champion.games, 0);
  const totalWins = filtered.reduce((sum, champion) => sum + champion.wins, 0);
  const wrOf = (c: ChampionStats) => (c.games > 0 ? (c.wins / c.games) * 100 : 0);
  const kdaOf = (c: ChampionStats) => (c.kills + c.assists) / Math.max(1, c.deaths);
  // Top three by one measure, among champions with enough games for the measure to mean something
  const top = (
    measure: (c: ChampionStats) => number,
    show: (c: ChampionStats) => string,
    caption: (c: ChampionStats) => string,
    minGames = 1,
    skip: (c: ChampionStats) => boolean = () => false,
  ): LeaderRow[] =>
    filtered
      .filter((c) => c.games >= minGames && !skip(c))
      .sort((a, b) => measure(b) - measure(a) || b.games - a.games)
      .slice(0, 5)
      .map((c, _i, all) => {
        const lead = Math.abs(measure(all[0]));
        return {
          champion: c,
          value: show(c),
          caption: caption(c),
          ratio: lead > 0 ? Math.abs(measure(c)) / lead : 1,
        };
      });
  const games = (c: ChampionStats) => `${formatNumber(c.games)} games`;
  const leaderTiles: { title: string; rows: LeaderRow[]; empty?: string }[] = [
    {
      title: "Most played",
      rows: top(
        (c) => c.games,
        (c) => formatNumber(c.games),
        (c) => `${totalGames > 0 ? ((c.games / totalGames) * 100).toFixed(1) : 0}% of shown games`,
      ),
    },
    {
      title: "Best win rate",
      rows: top(wrOf, (c) => `${wrOf(c).toFixed(1)}%`, games, 10),
      empty: "No champion has 10+ games",
    },
    {
      title: "Best average rating",
      rows: top(
        (c) => c.avg_score ?? -1,
        (c) => (c.avg_score ?? 0).toFixed(0),
        games,
        10,
        (c) => c.avg_score == null,
      ),
      empty: "No champion has 10+ rated games",
    },
    {
      title: "Most MVP / ACE",
      rows: top(
        (c) => c.mvps + c.aces,
        (c) => formatNumber(c.mvps + c.aces),
        games,
      ),
    },
    {
      title: "Best KDA",
      rows: top(
        (c) => kdaOf(c),
        (c) => kdaOf(c).toFixed(2),
        games,
        10,
      ),
      empty: "No champion has 10+ games",
    },
    {
      title: "Most damage",
      rows: top(
        (c) => c.avg_damage,
        (c) => formatNumber(c.avg_damage),
        (c) => `avg per game · ${games(c)}`,
        5,
      ),
      empty: "No champion has 5+ games",
    },
    {
      title: "Worst win rate",
      rows: top(
        (c) => -wrOf(c),
        (c) => `${wrOf(c).toFixed(1)}%`,
        games,
        10,
      ),
      empty: "No champion has 10+ games",
    },
    {
      title: "Most deaths",
      rows: top(
        (c) => c.deaths,
        (c) => formatNumber(c.deaths),
        (c) => `${c.avg_deaths.toFixed(1)} per game · ${games(c)}`,
      ),
    },
  ];
  // Headline champions as art cards: the first place of four records above
  const leadCards = ["Most played", "Best win rate", "Most damage", "Best KDA"].flatMap((title) => {
    const tile = leaderTiles.find((t) => t.title === title);
    const first = tile?.rows[0];
    return first
      ? [
          {
            label: title === "Most damage" ? "Highest damage" : title,
            champion: first.champion,
            value: title === "Most played" ? `${first.value} games` : first.value,
            sub: first.caption ?? "",
          },
        ]
      : [];
  });

  // Ids from 1000 up are other modes' variants of the same champions
  const roster = Object.keys(champData)
    .map(Number)
    .filter((id) => id < 1000);
  const roles = [
    "All",
    ...[...new Set((data ?? []).map((c) => champData[c.champion_id]?.class))]
      .filter((c): c is string => !!c)
      .sort(),
  ];
  const CARD_SORTS: { value: ColumnKey; label: string }[] = [
    { value: "games", label: "Most played" },
    { value: "wr", label: "Win rate" },
    { value: "kda", label: "KDA" },
    { value: "score", label: "Rating" },
    { value: "dmg", label: "Avg damage" },
    { value: "champion", label: "Name" },
  ];
  const kpis = [
    {
      label: "Champions shown",
      value: formatNumber(filtered.length),
      caption: data && roster.length > 0 ? <span>of {roster.length} champions</span> : undefined,
    },
    {
      label: "Total games",
      value: formatNumber(totalGames),
      caption: "matching the current filters",
    },
    {
      label: "Average win rate",
      value: totalGames > 0 ? `${((totalWins / totalGames) * 100).toFixed(1)}%` : "—",
      caption: `over ${formatNumber(totalGames)} games shown`,
    },
  ];
  const emptyTableMessage = loading
    ? "Updating champion statistics…"
    : data?.length === 0
      ? "No champion games recorded for this selection."
      : "No champions match your filters";

  return (
    <HoverTipsContext.Provider value={false}>
      <QualityModeContext.Provider value={qualityMode(scopedQueue)}>
        <div
          ref={place.ref}
          className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)] [&>*]:shrink-0 [&>section:first-child_dl]:mt-4 [&>section:first-child_dl]:py-6"
        >
          <StatHeader
            title="Champions"
            titleSpacing="normal"
            subtitle={`${accountLabel} · ${periodLabel}`}
            artKey="Katarina"
            busy={loading}
            large
            aboveStats={
              data && leadCards.length > 0 ? (
                <LeadCards cards={leadCards} onOpen={(id) => navigate(`/champions/${id}`)} />
              ) : undefined
            }
            stats={kpis.map((k) => ({
              label: k.label,
              value: data ? k.value : "—",
              sub: k.caption,
            }))}
          />
          <div className="flex flex-wrap items-center gap-2 [&_button[aria-pressed]]:h-[27px] [&_button[aria-pressed]]:text-[14px] [&_button[aria-pressed]]:font-[540]">
            <div className="min-w-64 max-w-[23rem] flex-1 [&_input]:h-[34px] [&_input]:w-full [&_input]:rounded-item [&_input]:border-line [&_input]:bg-white/[0.04] [&_input]:px-[14px] [&_input]:text-[15px]">
              <ChampionCombobox
                key={searchReset}
                value={championFilter}
                onChange={setChampionFilter}
                onQueryChange={setSearchText}
                initialQuery={searchText}
                placeholder="Search champion"
              />
            </div>
            <QueueSelect value={queue} onChange={setQueue} />
            <div className="[&_button]:h-[34px] [&_button]:px-[14px] [&_button]:text-[13px]">
              <PatchSelect value={patch} onChange={setPatch} />
            </div>
            <Segmented
              items={(["24h", "7d", "30d", "full"] as const).map((p) => ({
                name: p,
                label: p === "full" ? "Full" : p,
              }))}
              value={timePeriod}
              onChange={(v) => setTimePeriod(v as HomeTimePeriod)}
            />
            <button
              type="button"
              onClick={() => navigate("/champions/all")}
              className="ml-auto inline-flex h-[34px] items-center gap-2 rounded-item bg-button px-4 text-[14px] font-[540] tracking-[-0.012em] text-on-button transition-colors hover:bg-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender"
            >
              <ListOrdered size={14} />
              All champions summary
            </button>
          </div>

          {data && data.length > 1 && (
            <section className="flex flex-col gap-4">
              <h2 className="mt-4 text-lead font-semibold tracking-[-0.045em] text-lol-text-bright">
                Your meta <span className="text-lol-text">at a glance.</span>
              </h2>
              <MetaBoard
                rows={filtered}
                view={metaView}
                onView={setMetaView}
                onOpen={(id) => navigate(`/champions/${id}`)}
              />
            </section>
          )}
          <div className={data ? "flex flex-col gap-4" : "hidden"}>
            <h2 className="mt-4 text-lead font-semibold tracking-[-0.045em] text-lol-text-bright">
              Your records. <span className="text-lol-text">Who leads in what.</span>
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              {leaderTiles.map((t) => (
                <LeaderTile
                  key={t.title}
                  title={t.title}
                  rows={t.rows}
                  empty={t.empty}
                  onOpen={(id) => navigate(`/champions/${id}`)}
                />
              ))}
            </div>
            <p className="text-caption text-lol-text">
              Win rate, KDA and rating records need 10+ games, damage 5+ games; bars compare each
              place with the leader.
            </p>
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="mt-4 text-lead font-semibold tracking-[-0.045em] text-lol-text-bright">
              Every champion. <span className="text-lol-text">Pick one to look closer.</span>
            </h2>
            <span className="text-caption tabular-nums text-lol-text">
              {formatNumber(sorted.length)} shown
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              items={roles.map((r) => ({
                name: r,
                count:
                  r === "All"
                    ? (data ?? []).length
                    : (data ?? []).filter((c) => champData[c.champion_id]?.class === r).length,
              }))}
              value={role}
              onChange={setRole}
            />
            <SortBar
              keys={view === "cards" ? CARD_SORTS : null}
              sortKey={sortKey}
              onKey={(v) => {
                setSortKey(v);
                setSortDir(v === "champion" ? "asc" : "desc");
              }}
              desc={sortDir === "desc"}
              onDir={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
              view={view}
              onView={setView}
            />
          </div>
          {loading && !data ? (
            <LoadingSkeleton layout={view === "cards" ? "cards" : "rows"} />
          ) : view === "cards" ? (
            <div
              className="flex flex-col gap-3"
              data-stale-data={isPlaceholderData}
              aria-busy={isPlaceholderData}
              inert={isPlaceholderData}
            >
              {error && (
                <div className="flex flex-wrap items-center gap-2 text-body text-lol-text">
                  <p role="status">
                    {data
                      ? "Could not refresh champions. Showing last loaded results."
                      : "Could not load champion statistics."}
                  </p>
                  <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
                    Retry
                  </Button>
                </div>
              )}
              {sorted.length === 0 ? (
                !(error && !data) && (
                  <p role="status" className="py-8 text-center text-body text-lol-text">
                    {emptyTableMessage}
                  </p>
                )
              ) : (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4 min-[90rem]:grid-cols-6 min-[110rem]:grid-cols-7">
                  {sorted.slice(0, place.shown).map((r, i) => (
                    <ChampionCard
                      key={r.champion_id}
                      champion={r}
                      rank={i + 1}
                      sortedBy={sortKey}
                      onOpen={openChampion}
                    />
                  ))}
                </div>
              )}
              {sorted.length > place.shown && <ScrollMore onMore={place.showMore} />}
            </div>
          ) : (
            <div
              className="app-tile min-w-0"
              data-stale-data={isPlaceholderData}
              aria-busy={isPlaceholderData}
              inert={isPlaceholderData}
            >
              <Title
                aside={
                  <span className="text-body text-lol-text">Click a champion for the details</span>
                }
              >
                All champions
              </Title>
              {error && (
                <div className="mb-3 flex flex-wrap items-center gap-2 text-body text-lol-text">
                  <p role="status">
                    {data
                      ? "Could not refresh champions. Showing last loaded results."
                      : "Could not load champion statistics."}
                  </p>
                  <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
                    Retry
                  </Button>
                </div>
              )}
              <div className="@container">
                <div
                  role="table"
                  // Scales the table down in narrow windows instead of cutting columns off
                  className="tbl ct !text-[16px] @max-[1175px]:[zoom:0.88] @max-[1035px]:[zoom:0.78] @max-[1175px]:overflow-x-auto"
                >
                  {/* Stays in view while the rows scroll; only possible when nothing scrolls sideways */}
                  <div
                    role="rowgroup"
                    className="sticky -top-6 z-10 bg-[var(--theme-bg-elevated)] pt-3 @max-[1175px]:static"
                  >
                    <div role="row" className={CHAMP_GRID}>
                      {COLUMNS.map(({ key, label, align }) => (
                        <div
                          key={label}
                          role="columnheader"
                          data-k={key ?? undefined}
                          aria-sort={
                            key === sortKey
                              ? sortDir === "asc"
                                ? "ascending"
                                : "descending"
                              : undefined
                          }
                          className={`text-label font-semibold text-fg-subtle ${align}`}
                        >
                          {key ? (
                            <button
                              type="button"
                              onClick={() => handleSort(key)}
                              className="block w-full cursor-pointer select-none rounded-item px-2.5 pb-3 [text-align:inherit] hover:text-lol-text-bright focus-visible:text-lol-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                            >
                              {label}
                              {key === sortKey && (
                                <span aria-hidden="true" className="ml-1">
                                  {sortDir === "asc" ? "▴" : "▾"}
                                </span>
                              )}
                            </button>
                          ) : (
                            <span className="block px-2.5 pb-3">{label}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div role="rowgroup" className="flex flex-col gap-1.5">
                    {error && !data ? null : sorted.length === 0 ? (
                      <div role="row" className={CHAMP_GRID}>
                        <div role="cell" className="col-span-full px-2.5 py-2 text-left">
                          <p role="status">{emptyTableMessage}</p>
                          {!loading && !!data?.length && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="mt-2"
                              onClick={() => {
                                setChampionFilter(null);
                                setSearchText("");
                                // The search box keeps its own text, so it is redrawn
                                setSearchReset((n) => n + 1);
                              }}
                            >
                              Clear search
                            </Button>
                          )}
                        </div>
                      </div>
                    ) : (
                      sorted.slice(0, place.shown).map((r, i) => {
                        const wr = r.games > 0 ? (r.wins / r.games) * 100 : 0;
                        const kda = r.deaths > 0 ? (r.kills + r.assists) / r.deaths : null;
                        return (
                          <div
                            key={r.champion_id}
                            role="row"
                            className={`${CHAMP_GRID} cursor-pointer tabular-nums transition-colors rounded-card border border-transparent bg-black/25 hover:border-lavender/30 hover:bg-white/[0.06]`}
                            tabIndex={0}
                            data-champion-id={r.champion_id}
                            onClick={() => navigate(`/champions/${r.champion_id}`)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") navigate(`/champions/${r.champion_id}`);
                            }}
                          >
                            <div
                              role="cell"
                              className={`px-2.5 py-[18px] ${COLUMNS[0].align} ${
                                i < 3 ? "font-bold text-lol-text-bright" : "text-fg-subtle"
                              }`}
                            >
                              {i + 1}
                            </div>
                            <div role="cell" className={`px-2.5 py-[18px] ${COLUMNS[1].align}`}>
                              <div className="nm">
                                <ChampionIcon
                                  championId={r.champion_id}
                                  size={42}
                                  className="rounded-tile"
                                />
                                <span className="font-[620] tracking-[-0.025em]">
                                  {getChampionName(champData, r.champion_id)}
                                </span>
                              </div>
                            </div>
                            <div role="cell" className={`px-2.5 py-[18px] ${COLUMNS[2].align}`}>
                              {formatNumber(r.games)}
                            </div>
                            <div role="cell" className={`px-2.5 py-[18px] ${COLUMNS[3].align}`}>
                              <span className="text-lol-win">{formatNumber(r.wins)}</span>
                            </div>
                            <div role="cell" className={`px-2.5 py-[18px] ${COLUMNS[4].align}`}>
                              <span className="text-lol-loss-text">
                                {formatNumber(r.games - r.wins)}
                              </span>
                            </div>
                            <div
                              role="cell"
                              className={`flex items-center justify-end gap-2 px-2.5 py-[18px] ${COLUMNS[5].align}`}
                            >
                              <QualityValue
                                tier={qualityTier("winRate", wr, qualityMode(scopedQueue), r.games)}
                                games={r.games}
                              >
                                {wr.toFixed(1)}%
                              </QualityValue>
                              <span className="h-1.5 w-12 overflow-hidden rounded-full bg-white/10">
                                <i
                                  className="grow-x block h-full rounded-item"
                                  style={{
                                    width: `${wr}%`,
                                    backgroundColor: rateBarColor(
                                      wr,
                                      r.games,
                                      qualityMode(scopedQueue),
                                    ),
                                  }}
                                />
                              </span>
                            </div>
                            <div
                              role="cell"
                              className={`px-2.5 py-[18px] ${COLUMNS[6].align} text-fg-subtle whitespace-nowrap`}
                            >
                              <>
                                <span className="text-lol-text-bright">
                                  {r.avg_kills.toFixed(1)}
                                </span>
                                <span className="text-fg-subtle"> / </span>
                                <span className="text-lol-loss-text">
                                  {r.avg_deaths.toFixed(1)}
                                </span>
                                <span className="text-fg-subtle"> / </span>
                                <span className="text-lol-assist">{r.avg_assists.toFixed(1)}</span>
                              </>
                            </div>
                            <div role="cell" className={`px-2.5 py-[18px] ${COLUMNS[7].align}`}>
                              <QualityValue
                                tier={qualityTier(
                                  "kda",
                                  kdaValue(r.kills, r.deaths, r.assists),
                                  qualityMode(scopedQueue),
                                )}
                              >
                                {kda != null ? kda.toFixed(2) : "Perfect"}
                              </QualityValue>
                            </div>
                            <div role="cell" className={`px-2.5 py-[18px] ${COLUMNS[8].align}`}>
                              {r.avg_cs_per_min?.toFixed(1) ?? "—"}
                            </div>
                            <div
                              role="cell"
                              className={`px-2.5 py-[18px] ${COLUMNS[9].align} ${
                                r.avg_score != null
                                  ? `${scoreClass(r.avg_score)} font-semibold`
                                  : "text-lol-text"
                              }`}
                            >
                              {r.avg_score?.toFixed(0) ?? "—"}
                            </div>
                            <div role="cell" className={`px-2.5 py-[18px] ${COLUMNS[10].align}`}>
                              <>
                                <span className={r.mvps > 0 ? "text-lol-gold" : "text-fg-subtle"}>
                                  {formatNumber(r.mvps)}
                                </span>
                                <span className="text-fg-subtle"> / </span>
                                <span
                                  className={r.aces > 0 ? "text-lol-text-bright" : "text-fg-subtle"}
                                >
                                  {formatNumber(r.aces)}
                                </span>
                              </>
                            </div>
                            <div role="cell" className={`px-2.5 py-[18px] ${COLUMNS[11].align}`}>
                              {formatNumber(r.avg_damage)}
                            </div>
                            <div role="cell" className={`px-2.5 py-[18px] ${COLUMNS[12].align}`}>
                              <span className="text-lol-text-bright">
                                {formatNumber(r.avg_gold)}
                              </span>
                            </div>
                            <div role="cell" className={`px-2.5 py-[18px] ${COLUMNS[13].align}`}>
                              <div className="ml-auto grid w-max grid-cols-2 gap-x-2 text-[12px] leading-[1.45] font-mono tabular-nums">
                                <span className="mk0 whitespace-nowrap">
                                  D {formatNumber(r.double_kills)}
                                </span>
                                <span className="mk1 whitespace-nowrap">
                                  T {formatNumber(r.triple_kills)}
                                </span>
                                <span className="mk2 whitespace-nowrap">
                                  Q {formatNumber(r.quadra_kills)}
                                </span>
                                <span className="mk3 whitespace-nowrap">
                                  P {formatNumber(r.penta_kills)}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  {sorted.length > place.shown && <ScrollMore onMore={place.showMore} />}
                </div>
              </div>
            </div>
          )}
        </div>
      </QualityModeContext.Provider>
    </HoverTipsContext.Provider>
  );
}
