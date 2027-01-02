import { useListPlace } from "../hooks/useListPlace";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import type { ItemData, OwnedItemStats, OwnedItemStatsResult } from "../lib/types";
import type { HomeTimePeriod } from "../../shared/api";
import { PeriodButtons } from "../components/PeriodButtons";
import { StatTable, type StatColumn } from "../components/StatTable";
import { HoverTipsContext } from "../components/HoverTips";
import ItemIcon from "../components/ItemIcon";
import { mergeItemsByName } from "../../shared/item-merge";
import QueueSelect from "../components/QueueSelect";
import PatchSelect from "../components/PatchSelect";
import { patchTrend } from "../lib/trendStats";
import { Segmented } from "../components/ChampionMeta";
import { SearchInput } from "../components/SearchInput";
import { QualityValue } from "../components/QualityValue";
import { Button } from "../components/ui/button";
import { qualityTier } from "../lib/quality";
import { useItemData, getItemName, useChampionData, getChampionName } from "../hooks/useChampions";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { useMostPlayedChampionId } from "../components/StatHeader";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useScopedQueue } from "../lib/historyScope";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { useViewState } from "../hooks/useViewState";
import { useIpc, useScopedIpc } from "../hooks/useIpc";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { qualityMode } from "../../shared/queues";
import { formatNumber, formatPatch } from "../lib/format";
import { PageHeader } from "../components/SplashHero";
import { StatsScope } from "../components/StatsScope";

type ItemClass = "All" | "AD" | "AP" | "Tank" | "Boots" | "Other";

function resultRows(result: (OwnedItemStatsResult & OwnedItemStats[]) | null): OwnedItemStats[] {
  return result?.rows ?? result ?? [];
}

// Explicit classes for the 30 most common completed items; unfamiliar items use the tooltip heuristic below.
const COMMON_ITEM_CLASSES: Record<string, Exclude<ItemClass, "All">> = {
  "Abyssal Mask": "Tank",
  "Dead Man's Plate": "Tank",
  "Force of Nature": "Tank",
  Heartsteel: "Tank",
  "Jak'Sho, The Protean": "Tank",
  "Randuin's Omen": "Tank",
  "Spirit Visage": "Tank",
  "Sunfire Aegis": "Tank",
  Thornmail: "Tank",
  "Unending Despair": "Tank",
  Bloodthirster: "AD",
  Eclipse: "AD",
  "Essence Reaver": "AD",
  "Infinity Edge": "AD",
  "Kraken Slayer": "AD",
  "Navori Flickerblade": "AD",
  "Ravenous Hydra": "AD",
  "Sterak's Gage": "AD",
  "Trinity Force": "AD",
  "Nashor's Tooth": "AP",
  "Rabadon's Deathcap": "AP",
  Riftmaker: "AP",
  "Void Staff": "AP",
};

function itemBranch(data: ItemData, id: number): ItemClass {
  const item = data[id];
  const isBoots = (other: number) => data[other]?.categories?.includes("Boots");
  // Upgraded boots (Gunmetal Greaves) carry no Boots tag, only the boots they come from
  if (isBoots(id) || item?.from?.some(isBoots)) return "Boots";
  const name = item?.name ?? "";
  const knownClass = COMMON_ITEM_CLASSES[name];
  if (knownClass) return knownClass;
  const text = `${item?.name ?? ""} ${item?.description ?? ""}`.toLowerCase();
  if (text.includes("ability power") || text.includes("spell damage")) {
    return "AP";
  }
  if (text.includes("attack damage") || text.includes("critical strike")) {
    return "AD";
  }
  if (
    text.includes("health") ||
    text.includes("armor") ||
    text.includes("magic resist") ||
    text.includes("tenacity")
  ) {
    return "Tank";
  }
  return "Other";
}

type Row = {
  kills: number | null;
  kda: number | null;
  id: number;
  name: string;
  group: ItemClass;
  games: number;
  wins: number;
  trend?: number;
  minor: boolean;
  buyMs: number | null;
  timedPicks: number;
  price: number | undefined;
};
// Fewer picks than this and a win rate is not ranked
const RANK_MIN_PICKS = 25;
// Posters per rail
const RAIL_SIZE = 24;
// Rows per page in a ranking panel
const LIST_PAGE = 8;
const winRate = (r: Row) => (r.games > 0 ? (r.wins / r.games) * 100 : 0);
const signed = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;
const tone = (v: number) => (v >= 0 ? "text-lol-win" : "text-lol-loss-text");
const GROUPS: Exclude<ItemClass, "All">[] = ["AD", "AP", "Tank", "Boots", "Other"];

function formatBuyTime(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

type Rate = (r: Row) => ReactNode;

// Tall poster: the item large on a glow, class label, name, win rate and games
function Poster({
  row,
  patch,
  rate,
  onOpen,
  className = "",
}: {
  row: Row;
  patch: string | undefined;
  rate: Rate;
  onOpen: (id: number) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(row.id)}
      style={{ contentVisibility: "auto", containIntrinsicSize: "auto 240px" }}
      className={`group relative min-w-0 overflow-hidden rounded-card border border-lol-border/70 bg-lol-card/60 text-left hover:border-lol-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender ${className}`}
    >
      <div className="absolute inset-0 bg-[radial-gradient(130px_130px_at_50%_30%,transparent,transparent_75%)]" />
      <div className="absolute inset-x-0 top-[12%] flex justify-center transition-transform duration-300 group-hover:scale-110">
        <ItemIcon itemId={row.id} size={88} patch={patch} />
      </div>
      <div className="absolute inset-0 bg-[linear-gradient(to_top,var(--theme-bg-deep)_8%,transparent_58%)]" />
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-3">
        <span className="text-label font-bold text-lavender">{row.group}</span>
        <span className="line-clamp-2 text-title font-bold leading-tight text-lol-text-bright">
          {row.name}
        </span>
        <span className="flex items-center gap-2 text-caption text-lol-text">
          <span className="font-bold tabular-nums">{rate(row)}</span>
          <span>·</span>
          <span className="tabular-nums">{formatNumber(row.games)} games</span>
        </span>
      </div>
    </button>
  );
}

// Ranked list in a panel: two columns of item, class, rate and games
function ListPanel({
  title,
  rows,
  patch,
  rate,
  onOpen,
}: {
  title: string;
  rows: Row[];
  patch: string | undefined;
  rate: Rate;
  onOpen: (id: number) => void;
}) {
  const [page, setPage] = useState(0);
  if (rows.length === 0) return null;
  const pages = Math.ceil(rows.length / LIST_PAGE);
  const current = Math.min(page, pages - 1);
  return (
    <section className="min-w-0 rounded-panel border border-line bg-lol-card p-[var(--theme-space-panel)]">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lead font-semibold tracking-[-0.044em] text-lol-text-bright">
          {title} <span className="text-lol-text">›</span>
        </h2>
        {pages > 1 && (
          <div className="flex gap-1">
            {[-1, 1].map((dir) => (
              <button
                key={dir}
                type="button"
                aria-label={`${title}: ${dir < 0 ? "previous" : "next"} page`}
                disabled={dir < 0 ? current === 0 : current >= pages - 1}
                onClick={() => setPage(current + dir)}
                className="h-7 w-7 rounded-item bg-transparent text-title text-lol-text-bright transition-colors hover:bg-card-active disabled:opacity-40"
              >
                {dir < 0 ? "‹" : "›"}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        {rows.slice(current * LIST_PAGE, (current + 1) * LIST_PAGE).map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => onOpen(r.id)}
            className="flex min-h-[clamp(65px,calc(var(--cw,1200px)*0.06),120px)] min-w-0 items-center gap-3 rounded-inner border-b border-line px-1 py-2.5 compact:min-h-0 compact:py-1 text-left outline-none transition-colors hover:bg-card-active focus-visible:ring-2 focus-visible:ring-lavender"
          >
            <ItemIcon itemId={r.id} size={48} patch={patch} />
            <span className="min-w-0 flex-1">
              <span className="block text-label text-lol-text">{r.group}</span>
              <span className="block truncate text-title font-semibold text-lol-text-bright">
                {r.name}
              </span>
              <span className="block text-caption tabular-nums text-lol-text">
                {rate(r)} · {formatNumber(r.games)} games
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

const stripTags = (text: string) =>
  text
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Item markup: stat lines inside <stats>, then the first passive's name and the rest as text
function describe(markup: string) {
  const stats = (markup.match(/<stats>([\s\S]*?)<\/stats>/)?.[1] ?? "")
    .split(/<br\s*\/?>/i)
    .map(stripTags)
    .filter(Boolean)
    .map((line) => {
      const [, value = "", label = line] = line.match(/^([+\d.,%]+)\s+(.*)$/) ?? [];
      return { value, label };
    });
  const rest = markup.replace(/[\s\S]*<\/stats>/, "");
  const passive = rest.match(/<passive>([\s\S]*?)<\/passive>/)?.[1];
  const text = stripTags(passive ? rest.replace(/[\s\S]*?<\/passive>/, "") : rest);
  return { stats, passive: passive ? stripTags(passive) : null, text };
}

export default function Items() {
  const navigate = useNavigate();
  const [minGames, setMinGames] = useViewState("items.minGames", 0);
  const [search, setSearch] = useViewState("items.search", "");
  const [queue, setQueue] = useViewState<number | undefined>("items.queue", undefined);
  const [patch, setPatch] = useViewState<string | undefined>("items.patch", undefined);
  const scopedQueue = useScopedQueue(queue);
  const [timePeriod, setTimePeriod] = useViewState<HomeTimePeriod>("items.timePeriod", "full");
  const [activeAccountRaw] = useActiveAccount();
  const account = activeAccountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccountRaw;
  const itemData = useItemData(patch);
  const { data: patchOptions } = useIpc<{ patches: string[] }>(
    () => window.api.getMatchFilterOptions(),
    [],
  );
  const {
    data: statsResult,
    loading,
    isPlaceholderData,
    error,
    refetch,
  } = useScopedIpc(
    () => window.api.getOwnedItemStats(patch, scopedQueue, account, timePeriod),
    [patch, scopedQueue, account, timePeriod],
    true,
    { resource: "owned-items" },
  );
  const patches = patchOptions?.patches ?? [];
  const currentPatch = patch ?? patches[0];
  const previousPatch =
    currentPatch == null ? undefined : patches[patches.indexOf(currentPatch) + 1];
  const { data: previousResult, error: previousError } = useScopedIpc(
    () =>
      previousPatch
        ? window.api.getOwnedItemStats(previousPatch, scopedQueue, account, timePeriod)
        : Promise.resolve(null),
    [previousPatch, scopedQueue, account, timePeriod],
  );

  // With all patches selected the list is all-time, but the trend still compares two patches
  const { data: newestResult, error: newestError } = useScopedIpc(
    () =>
      !patch && currentPatch
        ? window.api.getOwnedItemStats(currentPatch, scopedQueue, account, timePeriod)
        : Promise.resolve(null),
    [patch, currentPatch, scopedQueue, account, timePeriod],
  );

  const rows = useMemo<Row[]>(() => {
    const merged = (result: Parameters<typeof resultRows>[0]) =>
      mergeItemsByName(resultRows(result), (id) => getItemName(itemData, id));
    // By name: each patch may have its own most picked id of an item
    const byName = (result: Parameters<typeof resultRows>[0]) =>
      new Map(merged(result).map((row) => [getItemName(itemData, row.item_id), row]));
    const previous = byName(previousError ? null : previousResult);
    const newest = byName(patch ? statsResult : newestError ? null : newestResult);
    return merged(statsResult).map((row) => {
      const name = getItemName(itemData, row.item_id);
      return {
        id: row.item_id,
        name,
        group: itemBranch(itemData, row.item_id),
        games: row.picks,
        kills: row.picks > 0 && row.kills != null ? row.kills / row.picks : null,
        kda:
          row.kills != null && row.assists != null && row.deaths != null
            ? (row.kills + row.assists) / Math.max(row.deaths, 1)
            : null,
        wins: row.wins,
        minor: row.isTrinket,
        trend: patchTrend(newest.get(name), previous.get(name)),
        buyMs: row.avgBuyTimeMs ?? null,
        timedPicks: row.timedPicks ?? 0,
        price: itemData[row.item_id]?.price,
      };
    });
  }, [statsResult, previousResult, previousError, newestResult, newestError, itemData, patch]);

  const scopeGames = statsResult?.totalGames ?? resultRows(statsResult)[0]?.scopeTotalGames;
  const totals = useMemo(() => {
    const main = rows.filter((r) => !r.minor);
    const games = main.reduce((sum, r) => sum + r.games, 0);
    const wins = main.reduce((sum, r) => sum + r.wins, 0);
    return { games, average: games ? (wins / games) * 100 : 0 };
  }, [rows]);

  const mode = qualityMode(scopedQueue);
  const rated: Rate = (r) => (
    <QualityValue tier={qualityTier("winRate", winRate(r), mode, r.games)} games={r.games}>
      {winRate(r).toFixed(1)}%
    </QualityValue>
  );
  const trended: Rate = (r) => (
    <span className={tone(r.trend ?? 0)}>{signed(r.trend ?? 0)} WR</span>
  );

  const query = search.trim().toLowerCase();
  const pool = useMemo(
    () =>
      rows
        .filter(
          (r) =>
            !r.minor && r.games >= minGames && (!query || r.name.toLowerCase().includes(query)),
        )
        .sort((a, b) => b.games - a.games),
    [rows, minGames, query],
  );
  const enough = pool.filter((r) => r.games >= RANK_MIN_PICKS);
  const bestRated = [...enough].sort((a, b) => winRate(b) - winRate(a) || b.games - a.games);
  const rising = enough
    .filter((r) => r.trend != null)
    .sort((a, b) => (b.trend ?? 0) - (a.trend ?? 0));
  const hero = pool[0];
  const heroText = hero ? describe(itemData[hero.id]?.description ?? "") : null;
  const hasRows = rows.length > 0;
  const [sort, setSort] = useViewState<"games" | "wr">("items.sort", "games");
  const stripRef = useRef<HTMLDivElement>(null);
  const champData = useChampionData();
  const mostPlayedId = useMostPlayedChampionId();
  const open = (id: number) => navigate(`/items/${id}`);
  const stripRows = sort === "wr" ? bestRated : pool;

  const leader = (key: "kills" | "kda") =>
    pool.reduce<Row | undefined>((best, r) => {
      const value = r[key];
      return value != null && (!best || value > (best[key] ?? -Infinity)) ? r : best;
    }, undefined);
  const killsLeader = leader("kills");
  const kdaLeader = leader("kda");
  // Only cards that name a champion need full match details.
  const detailIds = Array.from(
    new Set(
      [hero, bestRated[0], rising[0], killsLeader, kdaLeader].flatMap((r) => (r ? [r.id] : [])),
    ),
  );
  const { data: detailList } = useScopedIpc(
    () =>
      Promise.all(
        detailIds.map((id) => {
          const name = itemData[id]?.name;
          const ids = [
            id,
            ...Object.keys(itemData)
              .map(Number)
              .filter((other) => other !== id && name && itemData[other].name === name),
          ];
          return window.api.getOwnedItemDetail(ids, patch, scopedQueue, account, timePeriod);
        }),
      ),
    [detailIds.join(), patch, scopedQueue, account, timePeriod],
  );
  const details = new Map(
    (detailList ?? []).map(
      (d, i) =>
        [detailIds[i], [...d.champions].sort((a, b) => b.games - a.games)[0]?.champion_id] as const,
    ),
  );
  const playedWith = (r: Row) => {
    const id = details.get(r.id);
    return id != null ? `Most played with ${getChampionName(champData, id)}` : null;
  };
  const sideRows: {
    label: string;
    row: Row | undefined;
    big: (r: Row) => ReactNode;
    sub: (r: Row) => string;
    tagged?: boolean;
  }[] = [
    {
      label: "Best win rate",
      tagged: true,
      row: bestRated[0],
      big: rated,
      sub: (r) => `${formatNumber(r.games)} games`,
    },
    {
      label: "Rising",
      tagged: true,
      row: rising[0],
      big: trended,
      sub: (r) => `${formatNumber(r.games)} games`,
    },
    {
      label: "Most kills",
      row: killsLeader,
      big: (r) => r.kills?.toFixed(1) ?? "—",
      sub: () => "per game",
    },
    {
      label: "Best KDA",
      row: kdaLeader,
      big: (r) => r.kda?.toFixed(2) ?? "—",
      sub: () => "KDA",
    },
  ];
  const heroChampion = hero ? (details.get(hero.id) ?? mostPlayedId) : undefined;
  const heroSplash = heroChampion != null ? champData[heroChampion]?.key : undefined;
  const scrollStrip = (dir: number) =>
    stripRef.current?.scrollBy({
      left: dir * stripRef.current.clientWidth,
      behavior: "smooth",
    });
  const arrow =
    "flex h-8 w-8 items-center justify-center rounded-full text-title text-lol-text-bright transition-colors hover:bg-card-active";

  const place = useListPlace(
    "items",
    JSON.stringify([account, scopedQueue, patch, timePeriod, minGames, search, sort]),
    statsResult != null && !isPlaceholderData,
  );
  const columns: StatColumn<Row>[] = [
    {
      key: "name",
      label: "Item",
      left: true,
      value: (r) => r.name,
      render: (r) => (
        <span className="flex items-center gap-2 font-semibold text-lol-text-bright">
          <ItemIcon itemId={r.id} size={32} patch={patch} />
          {r.name}
        </span>
      ),
    },
    { key: "games", label: "Games", value: (r) => r.games, render: (r) => formatNumber(r.games) },
    { key: "winRate", label: "Win rate", value: winRate, render: rated },
    { key: "kda", label: "KDA", value: (r) => r.kda, render: (r) => r.kda?.toFixed(2) ?? "—" },
    {
      key: "trend",
      label: "Trend",
      value: (r) => r.trend,
      render: (r) => (r.trend == null ? "—" : trended(r)),
    },
    {
      key: "buy",
      label: "Avg. buy",
      value: (r) => r.buyMs,
      render: (r) =>
        r.buyMs != null ? `${formatBuyTime(r.buyMs)} (${r.timedPicks}/${r.games})` : "—",
    },
    {
      key: "price",
      label: "Price",
      value: (r) => r.price,
      render: (r) => (r.price ? `${formatNumber(r.price)} g` : "—"),
    },
  ];
  return (
    <HoverTipsContext.Provider value={false}>
      <div
        ref={place.ref}
        data-stale-data={isPlaceholderData}
        aria-busy={isPlaceholderData}
        className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)] [&>*]:shrink-0"
      >
        <PageHeader
          artKey="Garen"
          title="Items"
          subtitle={
            <span className="flex flex-wrap items-center gap-x-3">
              <span>
                {loading ? "…" : formatNumber(pool.length)} items
                {scopeGames != null && ` across ${formatNumber(scopeGames)} games`}
              </span>
              <i aria-hidden className="h-[1em] w-px bg-white/25" />
              <span>{patch ? `Patch ${formatPatch(patch)}` : "All patches"}</span>
            </span>
          }
          actions={
            <>
              <QueueSelect value={queue} onChange={setQueue} />
              <PatchSelect value={patch} onChange={setPatch} />
              <PeriodButtons value={timePeriod} onChange={setTimePeriod} />
            </>
          }
        />
        <StatsScope
          account={account}
          queue={scopedQueue}
          period={timePeriod === "full" ? "All time" : `Last ${timePeriod}`}
        />
        {!loading && error && (
          <div className="flex flex-wrap items-center gap-2 text-body text-lol-text">
            <p role="status">
              {hasRows
                ? "Could not refresh items. Showing last loaded results."
                : "Could not load items."}
            </p>
            <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        )}
        {!loading && !query && hero && heroText && (
          <section className="relative flex flex-col gap-4">
            <h2 className="text-lead font-semibold tracking-[-0.044em] text-lol-text-bright">
              Top of the patch <span className="text-lol-text">›</span>
            </h2>
            <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] min-[75rem]:grid-cols-[minmax(0,2.05fr)_minmax(0,1fr)]">
              <div className="on-art relative flex min-h-[23rem] flex-col overflow-hidden rounded-panel border border-line bg-lol-card px-[var(--theme-space-panel)] py-5">
                {heroSplash && (
                  <img
                    src={CHAMPION_SPLASH_URL(heroSplash)}
                    alt=""
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover object-[70%_20%]"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                )}
                <div className="absolute inset-0 bg-[linear-gradient(90deg,var(--theme-card)_4%,color-mix(in_srgb,var(--theme-card)_70%,transparent)_42%,transparent_85%),linear-gradient(0deg,var(--theme-card)_0%,transparent_60%)]" />
                <div className="relative flex flex-1 flex-col">
                  <div className="flex items-start gap-4">
                    <span className="shrink-0 overflow-hidden rounded-inner border border-white/15">
                      <ItemIcon itemId={hero.id} size={88} patch={patch} />
                    </span>
                    <div className="min-w-0 pt-1">
                      <p className="text-body font-semibold text-lol-text-bright">
                        Most built · {hero.group}
                      </p>
                      <h3 className="mt-2 break-words text-hero-stat font-[650] tracking-[-0.05em] text-lol-text-bright">
                        {hero.name}
                      </h3>
                      {playedWith(hero) && (
                        <p className="mt-3 text-body text-lol-text-bright/90">{playedWith(hero)}</p>
                      )}
                    </div>
                  </div>
                  <dl className="mt-5 grid w-full max-w-[760px] grid-cols-5 divide-x divide-white/10 rounded-inner bg-lol-card/85 py-4 tabular-nums">
                    {[
                      { k: "Win rate", v: rated(hero) },
                      { k: "Games", v: formatNumber(hero.games) },
                      { k: "Avg. buy", v: hero.buyMs != null ? formatBuyTime(hero.buyMs) : "—" },
                      { k: "Price", v: hero.price ? `${formatNumber(hero.price)} g` : "—" },
                      {
                        k: "vs. average",
                        v: (
                          <span className={tone(winRate(hero) - totals.average)}>
                            {signed(winRate(hero) - totals.average)}
                          </span>
                        ),
                      },
                    ].map((x) => (
                      <div
                        key={x.k}
                        className="flex min-w-0 flex-col items-center px-1 text-center [overflow-wrap:anywhere]"
                      >
                        <dd className="text-[length:var(--rr-context)] font-semibold leading-tight text-lol-text-bright">
                          {x.v}
                        </dd>
                        <dt className="mt-1 text-caption text-lol-text-bright/80">{x.k}</dt>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-auto flex flex-col gap-2 pt-5">
                    {heroText.stats.length > 0 && (
                      <p className="flex flex-wrap gap-x-4 text-[clamp(14px,0.95vw,18px)] font-semibold text-lol-text-bright">
                        {heroText.stats.map((s) => (
                          <span key={s.label}>
                            <span className="text-lavender">{s.value}</span> {s.label}
                          </span>
                        ))}
                      </p>
                    )}
                    {heroText.text && (
                      <p className="line-clamp-2 max-w-[44rem] text-[clamp(14px,0.95vw,18px)] leading-snug text-lol-text-bright/90">
                        {heroText.passive && (
                          <b className="font-semibold text-lol-text-bright">
                            {heroText.passive} ·{" "}
                          </b>
                        )}
                        {heroText.text}
                      </p>
                    )}
                    <Button
                      type="button"
                      className="mt-3 w-fit rounded-item bg-button px-4 text-on-button hover:bg-white/85"
                      onClick={() => open(hero.id)}
                    >
                      Open item page
                    </Button>
                  </div>
                </div>
              </div>
              <div className="grid grid-rows-4 gap-2">
                {sideRows.map((c) =>
                  c.row ? (
                    <button
                      key={c.label}
                      type="button"
                      onClick={() => c.row && open(c.row.id)}
                      className="flex min-h-[clamp(5.25rem,calc(var(--cw,1200px)*0.066),8rem)] items-center gap-3.5 rounded-panel bg-lol-card px-[var(--theme-space-panel)] py-3 text-left outline-none transition-colors hover:bg-card-active focus-visible:ring-2 focus-visible:ring-lavender"
                    >
                      <ItemIcon itemId={c.row.id} size={48} patch={patch} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-caption text-lol-text">
                          {c.label}
                          {c.tagged && <span className="text-lavender"> · {c.row.group}</span>}
                        </span>
                        <span className="line-clamp-2 text-title leading-tight font-semibold text-lol-text-bright">
                          {c.row.name}
                        </span>
                        <span className="block min-h-[1.25em] truncate text-caption text-lol-text">
                          {playedWith(c.row)}
                        </span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        <span className="block text-[length:var(--rr-context)] font-semibold leading-tight text-lol-text-bright">
                          {c.big(c.row)}
                        </span>
                        <span className="mt-1 block text-caption text-lol-text">
                          {c.sub(c.row)}
                        </span>
                      </span>
                    </button>
                  ) : (
                    <div
                      key={c.label}
                      className="flex min-h-[clamp(5.25rem,calc(var(--cw,1200px)*0.066),8rem)] flex-col justify-center rounded-panel bg-lol-card px-[var(--theme-space-panel)] py-3"
                    >
                      <span className="text-caption text-lol-text">{c.label}</span>
                      <span className="text-caption text-fg-subtle">
                        {detailList ? "Not enough data" : "Loading…"}
                      </span>
                    </div>
                  ),
                )}
              </div>
            </div>
          </section>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lead font-semibold tracking-[-0.044em] text-lol-text-bright">
              {loading ? "…" : formatNumber(pool.length)} items
            </h2>
            <Segmented
              items={[
                { name: "games", label: "Most played" },
                { name: "wr", label: "Win rate" },
              ]}
              value={sort}
              onChange={(v) => setSort(v === "wr" ? "wr" : "games")}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="Min games"
              items={[0, 10, 25, 50].map((n) => ({ name: String(n), label: n ? `${n}+` : "Any" }))}
              value={String(minGames)}
              onChange={(v) => setMinGames(Number(v))}
            />
            <SearchInput
              className="h-9 w-44 !rounded-item !px-4 !font-normal !tracking-normal"
              placeholder="Search items"
              aria-label="Search items"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {!query && pool.length > 0 && (
              <div className="ml-2 flex gap-1">
                {[-1, 1].map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    aria-label={dir < 0 ? "Scroll items left" : "Scroll items right"}
                    onClick={() => scrollStrip(dir)}
                    className={arrow}
                  >
                    {dir < 0 ? "‹" : "›"}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        {loading ? (
          <LoadingSkeleton layout="cards" />
        ) : pool.length === 0 ? (
          (!error || hasRows) && (
            <div className="py-16 text-center text-body text-lol-text" role="status">
              {hasRows ? "No items match these filters." : "No items recorded for this selection."}
            </div>
          )
        ) : query ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 min-[90rem]:grid-cols-6">
            {pool.map((r) => (
              <Poster
                key={r.id}
                row={r}
                patch={patch}
                rate={rated}
                onOpen={open}
                className="aspect-[3/4]"
              />
            ))}
          </div>
        ) : (
          <>
            <div
              ref={stripRef}
              className="flex min-w-0 snap-x overflow-x-auto rounded-panel border border-line bg-lol-card py-4 [scrollbar-width:none]"
            >
              {stripRows.length === 0 && (
                <p className="px-5 text-caption text-lol-text">No items with 25+ games.</p>
              )}
              {stripRows.slice(0, RAIL_SIZE).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => open(r.id)}
                  className="flex w-1/4 min-w-[15rem] shrink-0 snap-start items-center gap-3.5 border-l border-line px-4 py-1 text-left outline-none transition-colors first:border-l-0 hover:bg-card-active focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lavender"
                >
                  <ItemIcon itemId={r.id} size={60} patch={patch} />
                  <span className="min-w-0">
                    <span
                      title={r.name}
                      className="block truncate text-title font-semibold text-lol-text-bright"
                    >
                      {r.name}
                    </span>
                    <span className="mt-0.5 block truncate text-caption text-lol-text">
                      {formatNumber(r.games)} games
                      {r.buyMs != null ? ` · ${formatBuyTime(r.buyMs)} avg buy` : ""}
                    </span>
                    <span className="mt-0.5 block truncate text-caption font-semibold tabular-nums text-lol-text-bright">
                      {winRate(r).toFixed(1)}% WR
                      {r.kda != null && ` · ${r.kda?.toFixed(2) ?? "—"} KDA`}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] min-[75rem]:grid-cols-2">
              <ListPanel
                title="Best win rate"
                rows={bestRated}
                patch={patch}
                rate={rated}
                onOpen={open}
              />
              <ListPanel
                title="Rising since last patch"
                rows={rising}
                patch={patch}
                rate={trended}
                onOpen={open}
              />
              {GROUPS.map((g) => (
                <ListPanel
                  key={g}
                  title={g}
                  rows={pool.filter((r) => r.group === g)}
                  patch={patch}
                  rate={rated}
                  onOpen={open}
                />
              ))}
            </div>
            <p className="text-caption text-lol-text">
              Best win rate and rising need {RANK_MIN_PICKS}+ games; rising also needs 10+ games on
              both compared patches. Most kills and best KDA compare all matching items. Trinkets
              are left out. Average win rate {totals.average.toFixed(1)}% over{" "}
              {formatNumber(totals.games)} item picks.
            </p>
          </>
        )}
        {!loading && pool.length > 0 && (
          <StatTable
            storageKey="items"
            title="All items"
            rows={pool}
            groups={GROUPS}
            columns={columns}
            onOpen={open}
          />
        )}
      </div>
    </HoverTipsContext.Provider>
  );
}
