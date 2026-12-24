import { useState } from "react";
import { QualityModeContext } from "../components/QualityValue";
import { qualityClass, qualityTier } from "../lib/quality";
import { qualityMode } from "../../shared/queues";
import { Link, useParams } from "react-router-dom";
import type { ItemDetail as ItemDetailData } from "../lib/types";
import type { HomeTimePeriod } from "../../shared/api";
import { scopeLabel } from "../components/QueueSelect";
import { useIpc } from "../hooks/useIpc";
import { useScopedQueue } from "../lib/historyScope";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useViewState } from "../hooks/useViewState";
import { useListPlace } from "../hooks/useListPlace";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { getItemName, useItemData } from "../hooks/useChampions";
import ItemIcon from "../components/ItemIcon";
import { BackLink } from "../components/BackLink";
import { ChampionBreakdown } from "../components/ChampionBreakdown";
import { EmptyState } from "../components/EmptyState";
import { ItemInsights, SectionTitle } from "../components/ItemInsights";
import RiotText from "../components/RiotText";
import { Button } from "../components/ui/button";
import { Panel } from "../components/Panel";
import { SplashHero } from "../components/SplashHero";
import { formatDuration, formatNumber, formatPatch, kdaRatio } from "../lib/format";

export default function ItemDetail() {
  const { itemId } = useParams<{ itemId: string }>();
  const id = Number(itemId);
  // The filters of the Items list, so the numbers here match the row that led here
  const [listQueue] = useViewState<number | undefined>("items.queue", undefined);
  const [patch] = useViewState<string | undefined>("items.patch", undefined);
  const [timePeriod] = useViewState<HomeTimePeriod>("items.timePeriod", "full");
  const queue = useScopedQueue(listQueue);
  const [activeAccountRaw] = useActiveAccount();
  const account = activeAccountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccountRaw;
  const items = useItemData(patch);
  const [zoomOpen, setZoomOpen] = useState(false);
  // The page has no filter controls of its own, so it names the ones it took from the list
  const filters = [
    patch && `Patch ${formatPatch(patch)}`,
    listQueue != null && queue === listQueue && scopeLabel(listQueue),
    timePeriod !== "full" && `Last ${timePeriod}`,
  ].filter(Boolean);
  // Every mode's id of this item, the one in the address first
  const name = items[id]?.name;
  const ids = [id, ...Object.keys(items).map(Number)].filter(
    (other, index) => index === 0 || (other !== id && name && items[other].name === name),
  );
  const { data, loading, error, refetch } = useIpc<ItemDetailData>(
    () => window.api.getOwnedItemDetail(ids, patch, queue, account, timePeriod),
    [ids.join(), patch, queue, account, timePeriod],
  );
  const games = data?.champions.flatMap((row) => row.matches) ?? [];
  const total = (pick: (g: (typeof games)[number]) => number) =>
    games.reduce((sum, g) => sum + pick(g), 0);
  const averageKda = games.length
    ? kdaRatio(
        total((g) => g.kills),
        total((g) => g.deaths),
        total((g) => g.assists),
      )
    : "—";
  const averageGameDuration = games.length ? total((g) => g.game_duration) / games.length : null;

  // Back from a match returns to the same place on this page
  const place = useListPlace(`item:${id}`, "", data != null);

  const back = <BackLink to="/items" label="All items" />;

  if (loading || !data || data.picks === 0) {
    return (
      <div className="flex w-full flex-col gap-[var(--theme-space-gap)]">
        {back}
        <div className="flex flex-col items-center gap-3 py-10 text-center text-body text-lol-text">
          <p role="status">
            {error
              ? "Could not load this item."
              : loading || !data
                ? "Loading item details…"
                : "No games with this item for the selected filters."}
          </p>
          {error && (
            <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          )}
        </div>
      </div>
    );
  }

  const item = items[id];
  const winRate = data.picks ? (data.wins / data.picks) * 100 : 0;
  const buildRate = data.totalGames ? (data.picks / data.totalGames) * 100 : 0;
  // Banner art: whoever builds this item the most
  const topBuilder = [...data.champions].sort((a, b) => b.games - a.games)[0]?.champion_id;

  return (
    <QualityModeContext.Provider value={qualityMode(queue)}>
      <div ref={place.ref} className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)]">
        <SplashHero championId={topBuilder}>
          <div className="flex min-w-0 flex-col gap-[clamp(25px,calc(var(--cw,1200px)*0.027),52px)] pt-4 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {back}
              <Button
                type="button"
                className="rounded-item bg-button px-4 text-on-button hover:bg-white/85"
                onClick={() =>
                  document.getElementById("recent-games")?.scrollIntoView({ behavior: "smooth" })
                }
              >
                See matches with this item →
              </Button>
            </div>
            <div className="flex items-center gap-5">
              <button
                type="button"
                className="shrink-0 cursor-zoom-in overflow-hidden rounded-inner border border-line bg-black/40 p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-lavender"
                onClick={() => setZoomOpen(true)}
                aria-label={`Enlarge ${getItemName(items, id)} icon`}
              >
                <ItemIcon itemId={id} size={84} patch={patch} />
              </button>
              <div className="min-w-0">
                <h1 className="text-[clamp(39px,calc(var(--cw,1200px)*0.0452),90px)] font-[640] leading-[1.04] tracking-[-0.046em] text-lol-text-bright [overflow-wrap:anywhere]">
                  {getItemName(items, id)}
                </h1>
                <p className="mt-2 text-[length:var(--rr-context)] font-semibold text-lol-text">
                  Built in {formatNumber(data.picks)} {data.picks === 1 ? "game" : "games"} ·{" "}
                  <span className="text-positive">{data.wins}W</span>{" "}
                  <span className="text-negative">{data.picks - data.wins}L</span>
                  {filters.length > 0 && ` · ${filters.join(" · ")} only`}
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-2 divide-line rounded-panel border border-line bg-lol-card/85 backdrop-blur-md md:grid-cols-3 md:divide-x xl:grid-cols-6">
              {[
                {
                  label: "Win rate",
                  value: `${winRate.toFixed(1)}%`,
                  cls: qualityClass(
                    qualityTier("winRate", winRate, qualityMode(queue), data.picks),
                  ),
                },
                {
                  label: "Build rate",
                  value: `${buildRate.toFixed(1)}%`,
                  sub: `${formatNumber(data.picks)} of ${formatNumber(data.totalGames)} games`,
                },
                { label: "Avg KDA", value: averageKda },
                {
                  label: "Price",
                  value: item?.price != null ? formatNumber(item.price) : "—",
                  sub: "gold",
                },
                {
                  label: "Avg purchase",
                  value:
                    data.avgBuyTimeMs != null
                      ? formatDuration(Math.floor(data.avgBuyTimeMs / 1000))
                      : "—",
                },
                {
                  label: "Avg duration",
                  value:
                    averageGameDuration != null
                      ? formatDuration(Math.round(averageGameDuration))
                      : "—",
                },
              ].map((t) => (
                <div
                  key={t.label}
                  className="min-w-0 px-[clamp(12px,calc(var(--cw,1200px)*0.0131),27px)] py-[18px]"
                >
                  <dt className="text-caption font-medium text-lol-text-bright">{t.label}</dt>
                  <dd
                    className={`mt-2 text-[clamp(22px,calc(var(--cw,1200px)*0.0192),40px)] [overflow-wrap:anywhere] font-semibold leading-none tracking-[-0.04em] tabular-nums ${t.cls ?? "text-lol-text-bright"}`}
                  >
                    {t.value}
                  </dd>
                  <dd className="mt-1.5 min-h-4 text-[13px] text-lol-text">{t.sub}</dd>
                </div>
              ))}
            </dl>
          </div>
        </SplashHero>

        <div className="relative -mt-8 grid grid-cols-1 gap-[var(--theme-space-gap)] xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <Panel variant="tile">
            <SectionTitle>Description</SectionTitle>
            <div className="text-body leading-relaxed text-lol-text">
              <RiotText markup={item?.description ?? "No item description available."} />
            </div>
            {item?.from && item.from.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-label font-bold text-lol-text">Components</span>
                {item.from.map((component, index) => (
                  <span
                    key={index}
                    className="flex items-center gap-1 rounded-tile border border-lol-border/60 bg-black/25 p-1"
                  >
                    {index > 0 && <span className="text-caption font-bold text-lol-gold">+</span>}
                    <ItemIcon itemId={component} size={48} />
                  </span>
                ))}
              </div>
            )}
          </Panel>

          <Panel variant="tile">
            <SectionTitle>Top pairings</SectionTitle>
            {data.topPairings.length === 0 ? (
              <EmptyState variant="compact" text="No pairing data." />
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {data.topPairings.slice(0, 5).map((pairing) => (
                  <Link
                    key={pairing.item_id}
                    to={`/items/${pairing.item_id}`}
                    className="flex min-h-[16rem] min-w-0 flex-col items-center justify-center rounded-card bg-black/30 px-1 py-4 text-center transition-colors hover:bg-white/[0.04]"
                  >
                    <ItemIcon itemId={pairing.item_id} size={56} />
                    <div className="mt-4 max-w-full break-words text-[15px] leading-tight font-semibold text-lol-text-bright">
                      {getItemName(items, pairing.item_id)}
                    </div>
                    <div className="mt-3 text-label text-lol-text">
                      {pairing.games} {pairing.games === 1 ? "game" : "games"},{" "}
                      {pairing.games ? ((pairing.wins / pairing.games) * 100).toFixed(1) : "—"}% win
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Panel>
        </div>

        <ItemInsights data={data} />

        {zoomOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
            role="dialog"
            aria-modal="true"
            aria-label={`${getItemName(items, id)} enlarged icon`}
            onClick={() => setZoomOpen(false)}
          >
            <div
              className="relative rounded-card border border-lol-border bg-lol-card p-5"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className="absolute right-2 top-2 rounded-tile px-2 py-1 text-caption text-lol-text hover:bg-white/10 hover:text-lol-text-bright"
                onClick={() => setZoomOpen(false)}
                aria-label="Close enlarged icon"
              >
                ×
              </button>
              {/* The same cached art as the small icon, so it also works offline */}
              <ItemIcon itemId={id} size={128} patch={patch} />
            </div>
          </div>
        )}

        <ChampionBreakdown data={data} noun="item" />
      </div>
    </QualityModeContext.Provider>
  );
}
