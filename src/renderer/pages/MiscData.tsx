import { useEffect, useState, type ReactNode } from "react";
import type { OtherPlayersStats } from "../../shared/api";
import AugmentIcon from "../components/AugmentIcon";
import ChampionIcon from "../components/ChampionIcon";
import ItemIcon from "../components/ItemIcon";
import ScrollMore, { SCROLL_PAGE } from "../components/ScrollMore";
import { Button } from "../components/ui/button";
import {
  getAugmentName,
  getChampionName,
  getItemName,
  useAugmentData,
  useChampionData,
  useItemData,
} from "../hooks/useChampions";
import { useScopedIpc } from "../hooks/useIpc";
import { useViewState } from "../hooks/useViewState";
import { formatNumber } from "../lib/format";
import { useScopedQueue } from "../lib/historyScope";
import { qualityMode } from "../../shared/queues";
import { mergeItemsByName } from "../../shared/item-merge";
import { StatHeader } from "../components/StatHeader";
import { LeadCards, type LeadCard } from "../components/ChampionMeta";
import { useNavigate } from "react-router-dom";

interface Row {
  id: number;
  count: number;
  wins: number;
  name: string;
  icon: ReactNode;
}

const percent = (r: Row) => `${((r.wins / r.count) * 100).toFixed(1)}%`;

// Win rates of rarely seen picks are noise, so best and worst need this many games
const MIN_RATED = 20;

function highlights(rows: Row[]) {
  const byCount = rows.slice().sort((a, b) => b.count - a.count);
  const floor = Math.min(MIN_RATED, byCount[0]?.count ?? 0);
  const rated = byCount
    .filter((r) => r.count >= floor)
    .sort((a, b) => b.wins / b.count - a.wins / a.count);
  return { top: byCount[0], best: rated[0], worst: rated.at(-1), rarest: byCount.at(-1) };
}

// `winRates` is off for augments: Riot forbids showing theirs
function CountTable({
  title,
  viewKey,
  rows,
  winRates = true,
}: {
  title: string;
  viewKey: string;
  rows: Row[];
  winRates?: boolean;
}) {
  const grid = `grid ${winRates ? "grid-cols-[minmax(0,1fr)_64px_70px]" : "grid-cols-[minmax(0,1fr)_64px]"} items-center gap-2 px-2.5`;
  const [savedSort, setSort] = useViewState<"count" | "winRate">(`misc.${viewKey}.sort`, "count");
  // An older version may have left the sort on win rate
  const sort = winRates ? savedSort : "count";
  const rate = (r: Row) => r.wins / r.count;
  const [asc, setAsc] = useViewState(`misc.${viewKey}.asc`, false);
  const [visible, setVisible] = useState(SCROLL_PAGE);
  useEffect(() => setVisible(SCROLL_PAGE), [sort, asc]);
  const maxCount = Math.max(1, ...rows.map((r) => r.count));
  const sorted = rows.slice().sort((a, b) => {
    const diff = sort === "count" ? b.count - a.count : rate(b) - rate(a) || b.count - a.count;
    return asc ? -diff : diff;
  });

  const header = (key: "count" | "winRate", label: string) => (
    <button
      type="button"
      onClick={() => {
        setAsc(sort === key && !asc);
        setSort(key);
      }}
      aria-pressed={sort === key}
      className={`justify-self-end whitespace-nowrap rounded-item px-2 py-1 ${sort === key ? "bg-button text-on-button" : "hover:text-lol-text-bright"}`}
    >
      {label}
      {sort === key ? (asc ? " ▴" : " ▾") : ""}
    </button>
  );

  return (
    <section
      data-surface="operate"
      className="flex min-w-0 flex-col p-[var(--theme-space-panel)] pt-5"
    >
      <div className="mb-2.5 flex min-h-[26px] items-baseline justify-between gap-3 px-1">
        <h2 className="text-section font-semibold tracking-[-0.03em] text-lol-text-bright">
          {title}
        </h2>
        <span className="text-caption text-lol-text">{formatNumber(rows.length)} different</span>
      </div>
      <div
        className={`${grid} mb-1 border-b border-line pb-[7px] pt-1 text-label font-semibold text-lol-text`}
      >
        <span>Name</span>
        {header("count", "Count")}
        {winRates && header("winRate", "Win rate")}
      </div>
      <div className="flex flex-col">
        {sorted.length === 0 && (
          <p className="py-4 text-center text-caption text-fg-subtle">
            No {title.toLowerCase()} recorded for this selection.
          </p>
        )}
        {sorted.slice(0, visible).map((r, i) => (
          <div
            key={r.id}
            className={`${grid} relative min-h-[49px] shrink-0 pt-2 first:min-h-[59px] text-body tabular-nums ${i === 0 ? "mb-0.5 rounded-tile bg-white/[0.035] pb-[12px]" : "pb-[9px]"}`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0">{r.icon}</span>
              <span
                className="line-clamp-2 leading-tight font-semibold text-lol-text-bright"
                title={r.name}
              >
                {r.name}
              </span>
            </span>
            <span className="text-right text-caption text-lol-text">{formatNumber(r.count)}</span>
            {winRates && (
              <span
                className={`text-right font-bold ${rate(r) >= 0.5 ? "text-lol-win" : "text-lol-loss-text"}`}
              >
                {(rate(r) * 100).toFixed(1)}%
              </span>
            )}
            {/* Count against the most picked entry of this table */}
            <span
              className={`absolute left-2.5 h-0.5 rounded-item ${i === 0 ? "bottom-1 bg-white/45" : "bottom-0 bg-white/25"}`}
              style={{ width: `calc((100% - 1.25rem) * ${r.count / maxCount})` }}
            />
          </div>
        ))}
        {sorted.length > visible && (
          <ScrollMore onMore={() => setVisible((n) => n + SCROLL_PAGE)} />
        )}
      </div>
    </section>
  );
}

export default function MiscData() {
  const queue = useScopedQueue(undefined);
  // ARAM and Summoner's Rift games have no augments
  const hasAugments = !["aram", "sr"].includes(qualityMode(queue) ?? "");
  const champData = useChampionData();
  const navigate = useNavigate();
  const augmentData = useAugmentData(undefined);
  const itemData = useItemData(undefined);
  const { data, loading, error, refetch } = useScopedIpc<OtherPlayersStats>(
    () => window.api.getOtherPlayersStats(queue),
    [queue],
  );

  const champions: Row[] = (data?.champions ?? []).map((r) => ({
    ...r,
    name: getChampionName(champData, r.id),
    icon: <ChampionIcon championId={r.id} size={34} className="rounded-tile" />,
  }));
  const augments: Row[] = (data?.augments ?? []).map((r) => ({
    ...r,
    name: getAugmentName(augmentData, r.id),
    icon: <AugmentIcon augmentId={r.id} size={34} />,
  }));
  const items: Row[] = mergeItemsByName(
    (data?.items ?? []).map((r) => ({ item_id: r.id, picks: r.count, wins: r.wins })),
    (itemId) => getItemName(itemData, itemId),
  ).map((r) => ({
    id: r.item_id,
    count: r.picks,
    wins: r.wins,
    name: getItemName(itemData, r.item_id),
    icon: <ItemIcon itemId={r.item_id} size={34} />,
  }));

  const champs = highlights(champions);
  const games = (r: Row) => `${formatNumber(r.count)} ${r.count === 1 ? "game" : "games"}`;
  const leadCards: LeadCard[] = [
    { label: "Most picked", row: champs.top, value: games },
    { label: "Best win rate", row: champs.best, value: percent },
    { label: "Lowest win rate", row: champs.worst, value: percent },
    {
      label: "Rarest pick",
      row: champs.rarest,
      value: games,
    },
  ].flatMap(({ label, row, value }) =>
    row
      ? [
          {
            label,
            champion: { champion_id: row.id },
            value: value(row),
            sub: value(row).endsWith("%") ? games(row) : `${percent(row)} win rate`,
          },
        ]
      : [],
  );
  const topAugment = highlights(augments).top;
  const its = highlights(items);
  const stats = [
    ...(hasAugments ? [{ label: "Most picked augment", row: topAugment, winRate: false }] : []),
    { label: "Most built item", row: its.top, winRate: true },
    { label: "Best item", row: its.best, winRate: true },
  ].map(({ label, row, winRate }) => ({
    label,
    value: row?.name ?? "—",
    display: <span title={row?.name}>{row?.name ?? "—"}</span>,
    sub: row
      ? `${winRate ? `${percent(row)} win rate · ` : ""}${formatNumber(row.count)} games`
      : undefined,
  }));

  return (
    <div className="flex w-full flex-col gap-[var(--theme-space-gap)]">
      <StatHeader
        artKey="Akali"
        title="Others’ picks"
        subtitle="What the other players in your games picked and built. Your own accounts are left out."
        compactSubtitle
        large
        busy={loading}
        aboveStats={
          leadCards.length > 0 ? (
            <LeadCards cards={leadCards} onOpen={(id) => navigate(`/champions/${id}`)} />
          ) : undefined
        }
        stats={stats}
      />
      {!loading && error && (
        <div className="flex flex-wrap items-center gap-2 text-body text-lol-text">
          <p role="status">
            {data
              ? "Could not refresh the picks. Showing last loaded results."
              : "Could not load the picks."}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      )}
      {loading && (
        <p role="status" className="text-body text-lol-text">
          Loading…
        </p>
      )}
      <div
        className={
          data && !loading
            ? `grid grid-cols-1 divide-y divide-line rounded-panel border border-line bg-lol-card ${hasAugments ? "xl:grid-cols-3" : "xl:grid-cols-2"} xl:divide-x xl:divide-y-0`
            : "hidden"
        }
      >
        <CountTable title="Champions" viewKey="champions" rows={champions} />
        {hasAugments && (
          <CountTable title="Augments" viewKey="augments" rows={augments} winRates={false} />
        )}
        <CountTable title="Items" viewKey="items" rows={items} />
      </div>
    </div>
  );
}
