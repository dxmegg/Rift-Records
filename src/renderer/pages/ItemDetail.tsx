import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { ItemDetail as ItemDetailData } from "../lib/types";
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
import { ItemInsights } from "../components/ItemInsights";
import RiotText from "../components/RiotText";
import { Button } from "../components/ui/button";
import { Panel } from "../components/Panel";
import { HeroTile, SplashHero } from "../components/SplashHero";
import { Title } from "../components/live/shared";
import { formatDuration, formatNumber, kdaRatio } from "../lib/format";
import { QUEUE_LABELS } from "../../shared/queues";

export default function ItemDetail() {
  const { itemId } = useParams<{ itemId: string }>();
  const id = Number(itemId);
  // The filters of the Items list, so the numbers here match the row that led here
  const [listQueue] = useViewState<number | undefined>("items.queue", undefined);
  const [patch] = useViewState<string | undefined>("items.patch", undefined);
  const queue = useScopedQueue(listQueue);
  const [activeAccountRaw] = useActiveAccount();
  const account = activeAccountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccountRaw;
  const items = useItemData(patch);
  const [zoomOpen, setZoomOpen] = useState(false);
  // The page has no filter controls of its own, so it names the ones it took from the list
  const filters = [
    patch && `Patch ${patch}`,
    listQueue != null && queue === listQueue && (QUEUE_LABELS[listQueue] ?? "One queue"),
  ].filter(Boolean);
  // Every mode's id of this item, the one in the address first
  const name = items[id]?.name;
  const ids = [id, ...Object.keys(items).map(Number)].filter(
    (other, index) => index === 0 || (other !== id && name && items[other].name === name),
  );
  const { data, loading, error, refetch } = useIpc<ItemDetailData>(
    () => window.api.getOwnedItemDetail(ids, patch, queue, account),
    [ids.join(), patch, queue, account],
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
      <div className="flex w-full flex-col gap-5">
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
    <div ref={place.ref} className="flex min-h-full w-full flex-col gap-5">
      {back}

      <SplashHero championId={topBuilder}>
        <div className="flex items-center gap-5">
          <button
            type="button"
            className="shrink-0 cursor-zoom-in overflow-hidden rounded-card border border-lol-crimson/50 bg-black/40 p-1.5"
            onClick={() => setZoomOpen(true)}
            aria-label={`Enlarge ${getItemName(items, id)} icon`}
          >
            <ItemIcon itemId={id} size={84} patch={patch} />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-display font-bold leading-tight text-lol-text-bright">
              {getItemName(items, id)}
            </h1>
            <p className="mt-2 text-body text-lol-text">
              Built in {formatNumber(data.picks)} games ·{" "}
              <span className="text-lol-win">{data.wins}W</span>{" "}
              <span className="text-lol-loss-text">{data.picks - data.wins}L</span>
              {filters.length > 0 && ` · ${filters.join(" · ")} only`}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
          <HeroTile
            label="Win rate"
            value={`${winRate.toFixed(1)}%`}
            valueClass={winRate >= 50 ? "text-lol-win" : "text-lol-loss-text"}
          />
          <HeroTile
            label="Build rate"
            value={`${buildRate.toFixed(1)}%`}
            sub={`${formatNumber(data.picks)} of ${formatNumber(data.totalGames)} games`}
          />
          <HeroTile label="Avg KDA" value={averageKda} />
          <HeroTile
            label="Price"
            value={item?.price != null ? formatNumber(item.price) : "—"}
            sub="gold"
          />
          <HeroTile
            label="Avg purchase"
            value={
              data.avgBuyTimeMs != null ? formatDuration(Math.floor(data.avgBuyTimeMs / 1000)) : "—"
            }
          />
          <HeroTile
            label="Avg duration"
            value={
              averageGameDuration != null ? formatDuration(Math.round(averageGameDuration)) : "—"
            }
          />
        </div>
      </SplashHero>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <Panel variant="tile">
          <Title>Description</Title>
          <div className="text-body leading-relaxed text-lol-text">
            <RiotText markup={item?.description ?? "No item description available."} />
          </div>
          {item?.from && item.from.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-label font-bold uppercase tracking-widest text-lol-text">
                Components
              </span>
              {item.from.map((component, index) => (
                <span
                  key={component}
                  className="flex items-center gap-1 rounded-tile border border-lol-border/60 bg-black/25 p-1"
                >
                  {index > 0 && <span className="text-caption font-bold text-lol-gold">+</span>}
                  <ItemIcon itemId={component} size={40} />
                </span>
              ))}
            </div>
          )}
        </Panel>

        <Panel variant="tile">
          <Title>Top pairings</Title>
          {data.topPairings.length === 0 ? (
            <EmptyState variant="compact" text="No pairing data." />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {data.topPairings.map((pairing) => (
                <Link
                  key={pairing.item_id}
                  to={`/items/${pairing.item_id}`}
                  className="min-w-0 rounded-card border border-lol-border/50 bg-black/25 transition-colors hover:border-lol-border-hover hover:bg-white/[0.04] p-3"
                >
                  <ItemIcon itemId={pairing.item_id} size={36} />
                  <div className="mt-2 truncate text-caption font-semibold text-lol-text-bright">
                    {getItemName(items, pairing.item_id)}
                  </div>
                  <div className="mt-1 text-caption text-lol-text">
                    {pairing.games} games,{" "}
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
  );
}
