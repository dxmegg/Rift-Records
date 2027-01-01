import { memo, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import type { AugmentData, ChampionMetaRow } from "../../shared/api";
import { qualityMode, QUEUE_SCOPE_ARAM, QUEUE_SCOPE_MAYHEM } from "../../shared/queues";
import { TIERS, TIER_MIN_GAMES, tierOf, tierPoints } from "../../shared/tiers";
import { AugmentIconView, AugmentTooltip } from "../components/AugmentIcon";
import ChampionIcon from "../components/ChampionIcon";
import { EmptyState } from "../components/EmptyState";
import { ItemIconView, ItemTooltip } from "../components/ItemIcon";
import { Panel } from "../components/Panel";
import PatchSelect, { usePatches } from "../components/PatchSelect";
import { QualityModeContext, useQualityMode } from "../components/QualityValue";
import { ReadError } from "../components/ReadError";
import RuneTip from "../components/RuneTip";
import ScrollMore, { SCROLL_PAGE } from "../components/ScrollMore";
import { SearchInput } from "../components/SearchInput";
import { PageHeader } from "../components/SplashHero";
import { TierHoverCards } from "../components/TierHoverCards";
import { TierIcon } from "../components/TierIcon";
import { WinRate } from "../components/TrendRate";
import { useActiveMode } from "../hooks/useActiveMode";
import {
  getAugmentName,
  getChampionName,
  getItemName,
  useAugmentData,
  useChampionData,
  useItemData,
  useRuneData,
} from "../hooks/useChampions";
import { useScopedIpc } from "../hooks/useIpc";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { useViewState } from "../hooks/useViewState";
import { CHAMPION_LOADING_URL } from "../lib/constants";
import { MODES, modeHasAugments, modeHasRunes } from "../lib/dataMode";
import { formatGames, formatNumber, formatPatch } from "../lib/format";
import { useHistoryScopeQueue } from "../lib/historyScope";
import { patchChanges, TREND_MIN_GAMES } from "../lib/trendStats";
import { rarityOf } from "../lib/gamePalettes";

// Every mode but Arena
const PLAYERS_PER_GAME = 10;

// What sets one tab apart from the others
interface Kind {
  title: string;
  // Also the list page its entries open in; runes have no page of their own
  path: "champions" | "items" | "runes";
  noun: string;
  // The mode shown for "All matches", which has no single one; Mayhem unless set
  fallbackQueue?: number;
  load: (queue: number, patch?: string) => Promise<ChampionMetaRow[]>;
  useCatalog: (patch?: string) => Catalog;
}

interface Catalog {
  name: (id: number) => string;
  icon: (id: number, size: number, patch?: string) => ReactNode;
  splash?: (id: number) => string | undefined;
  tip?: (id: number, src?: string) => ReactNode;
}

interface EntriesProps {
  kind: Kind;
  catalog: Catalog;
  rows: ChampionMetaRow[];
  patch?: string;
}

// Mount the cards and their icon loaders in batches as the list is scrolled.
function TierEntries<T>({
  rows,
  scope,
  children,
}: {
  rows: T[];
  scope: string;
  children: (visible: T[]) => ReactNode;
}) {
  const [page, setPage] = useState({ scope, count: SCROLL_PAGE });
  const visible = page.scope === scope ? page.count : SCROLL_PAGE;
  const slice = useMemo(() => rows.slice(0, visible), [rows, visible]);
  return (
    <>
      {children(slice)}
      {rows.length > visible && (
        <ScrollMore onMore={() => setPage({ scope, count: visible + SCROLL_PAGE })} />
      )}
    </>
  );
}

const Entry = memo(function Entry({
  kind,
  id,
  className,
  hover,
  title,
  children,
}: {
  kind: Kind;
  id: number;
  className: string;
  hover: string;
  title?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  if (kind.path === "runes") return <div className={className}>{children}</div>;
  return (
    <button
      type="button"
      title={title}
      data-tier-tooltip={kind.path === "items" ? id : undefined}
      onClick={() => navigate(`/${kind.path}/${id}`)}
      className={`${className} ${hover}`}
    >
      {children}
    </button>
  );
});

const IconTiles = memo(function IconTiles({ rows, ...props }: EntriesProps) {
  return (
    <div data-surface="operate" className="flex min-w-0 flex-1 flex-wrap content-start gap-1">
      {rows.map((row) => (
        <TierEntry key={row.id} row={row} {...props} compact />
      ))}
    </div>
  );
});

// Only champions have splash art, so only their top tier is drawn with it
const SplashCard = memo(function SplashCard({
  row,
  name,
  src,
}: {
  row: ChampionMetaRow;
  name: string;
  src?: string;
}) {
  const navigate = useNavigate();
  const mode = useQualityMode();
  return (
    <button
      type="button"
      onClick={() => navigate(`/champions/${row.id}`)}
      className="on-art relative flex h-36 flex-col justify-end overflow-hidden rounded-card border border-line bg-lol-card p-3 text-left hover:border-line-hover"
    >
      {src && (
        <img
          key={src}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          data-no-image-fade
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
          className="rr-art absolute inset-0 h-full w-full object-cover object-[50%_20%]"
        />
      )}
      <span className="absolute inset-0 bg-[linear-gradient(180deg,transparent_30%,color-mix(in_srgb,var(--theme-bg)_92%,transparent))]" />
      <span className="relative line-clamp-2 text-body leading-tight font-semibold text-lol-text-bright">
        {name}
      </span>
      <span className="relative flex items-baseline justify-between gap-2 tabular-nums">
        <span className="text-title font-semibold">
          <WinRate rate={(row.wins / row.games) * 100} games={row.games} mode={mode} />
        </span>
        <span className="text-caption text-lol-text-bright/80">{formatGames(row.games)}</span>
      </span>
    </button>
  );
});

const Rows = memo(function Rows({ rows, ...props }: EntriesProps) {
  return (
    <div
      data-surface="operate"
      className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-2"
    >
      {rows.map((row) => (
        <TierEntry key={row.id} row={row} {...props} />
      ))}
    </div>
  );
});

const TierEntry = memo(function TierEntry({
  kind,
  catalog,
  row,
  patch,
  compact = false,
}: Omit<EntriesProps, "rows"> & { row: ChampionMetaRow; compact?: boolean }) {
  const mode = useQualityMode();
  const rate = (row.wins / row.games) * 100;
  const games = formatGames(row.games);
  const size = compact ? 44 : 40;
  const icon = catalog.icon(row.id, size, patch);
  const rateLabel = <WinRate rate={rate} games={row.games} mode={mode} />;
  const gamesLabel = <span className="text-label text-lol-text">{games}</span>;
  return (
    <Entry
      kind={kind}
      id={row.id}
      title={
        compact && kind.path === "champions"
          ? `${catalog.name(row.id)} · ${rate.toFixed(1)}% win rate · ${games}`
          : undefined
      }
      className={
        compact
          ? "flex w-16 flex-col items-center gap-0.5 rounded-tile py-1 tabular-nums"
          : "flex min-w-0 items-center gap-2.5 rounded-tile border border-line bg-black/25 p-2 text-left tabular-nums"
      }
      hover={compact ? "hover:bg-white/[0.06]" : "hover:border-line-hover"}
    >
      {kind.path === "runes" ? icon : <TierIcon size={size}>{icon}</TierIcon>}
      {compact ? (
        <>
          <span className="text-caption font-semibold text-lol-text-bright">{rateLabel}</span>
          {gamesLabel}
        </>
      ) : (
        <span className="min-w-0">
          <span className="line-clamp-2 text-caption leading-tight font-semibold text-lol-text-bright">
            {catalog.name(row.id)}
          </span>
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-caption font-semibold">{rateLabel}</span>
            {gamesLabel}
          </span>
        </span>
      )}
    </Entry>
  );
});

const signedPoints = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1)}`;

// Which champions gained or lost since the patch before the chosen (or newest) one
const PatchChanges = memo(function PatchChanges({
  queue,
  patch,
}: {
  queue: number;
  patch?: string;
}) {
  const patches = usePatches();
  const champData = useChampionData();
  const navigate = useNavigate();
  const now = patch ?? patches[0];
  const before = patches[patches.indexOf(now) + 1];
  const { data } = useScopedIpc(
    () =>
      now && before
        ? Promise.all([window.api.getTierList(queue, now), window.api.getTierList(queue, before)])
        : Promise.resolve(null),
    [queue, now, before],
  );
  const changes = useMemo(() => data && patchChanges(data[0], data[1], PLAYERS_PER_GAME), [data]);
  if (!changes) return null;
  const arena = qualityMode(queue) === "arena";
  const lists = [
    { title: "Win rate up", rows: changes.winsUp },
    { title: "Win rate down", rows: changes.winsDown },
    // Arena games differ in size, so a share of games cannot be told from the picks
    ...(arena
      ? []
      : [
          { title: "Picked more", rows: changes.picksUp },
          { title: "Picked less", rows: changes.picksDown },
        ]),
  ];
  return (
    <Panel variant="tile" className="tier-panel tier-panel-tall flex min-w-0 flex-col gap-3 p-3">
      <h2 className="flex flex-wrap items-baseline gap-x-2 text-section font-semibold text-lol-text-bright">
        What patch {formatPatch(now)} changed
        <span className="text-caption font-normal text-lol-text">
          against patch {formatPatch(before)} · win rate needs {TREND_MIN_GAMES} games on both
          patches
        </span>
      </h2>
      <div data-surface="operate" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {lists.map(({ title, rows }) => (
          <div key={title} className="flex min-w-0 flex-col gap-1.5">
            <h3 className="text-body font-semibold text-lol-text-bright">{title}</h3>
            {rows.length === 0 && (
              <p className="py-2 text-caption text-fg-subtle">Not enough games yet</p>
            )}
            {rows.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => navigate(`/champions/${row.id}`)}
                className="flex min-w-0 items-center gap-2.5 rounded-tile border border-line bg-black/25 p-2 text-left tabular-nums hover:border-line-hover"
              >
                <ChampionIcon championId={row.id} size={34} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-caption font-semibold text-lol-text-bright">
                    {getChampionName(champData, row.id)}
                  </span>
                  <span className="block truncate text-label text-lol-text">
                    {row.before.toFixed(1)}% → {row.now.toFixed(1)}%
                  </span>
                  <span className="block truncate text-label text-lol-text">
                    {row.gamesBefore} → {formatGames(row.gamesNow)}
                  </span>
                </span>
                <span
                  className={`text-body font-semibold ${row.now > row.before ? "text-positive" : "text-negative"}`}
                >
                  {signedPoints(row.now - row.before)}
                </span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </Panel>
  );
});

function TierPage({ kind }: { kind: Kind }) {
  const [patch, setPatch] = useViewState<string | undefined>("tiers.patch", undefined);
  const [search, setSearch] = useViewState(`tiers.search.${kind.path}`, "");
  const catalog = kind.useCatalog(patch);
  // Modes are ranked separately
  const queue = useHistoryScopeQueue() ?? kind.fallbackQueue ?? QUEUE_SCOPE_MAYHEM;
  const { data, loading, error, refetch, isPlaceholderData } = useScopedIpc(
    () => kind.load(queue, patch),
    [queue, patch],
    true,
    { resource: `/tier-list/${kind.path}`, keepPreviousData: true },
  );

  const query = search.trim().toLowerCase();
  const listScope = JSON.stringify([kind.path, queue, patch, query]);
  const ranked = useMemo(() => {
    const tiers: Record<(typeof TIERS)[number] | "unranked", ChampionMetaRow[]> = {
      S: [],
      A: [],
      B: [],
      C: [],
      D: [],
      unranked: [],
    };
    const sorted = (data ?? []).toSorted(
      (a, b) => tierPoints(b.wins, b.games) - tierPoints(a.wins, a.games) || b.games - a.games,
    );
    for (const row of sorted) tiers[tierOf(row.wins, row.games) ?? "unranked"].push(row);
    tiers.unranked.sort((a, b) => b.games - a.games);
    return tiers;
  }, [data]);
  const { groups, unranked, hasResults } = useMemo(() => {
    const matching = (rows: ChampionMetaRow[]) =>
      query ? rows.filter((row) => catalog.name(row.id).toLowerCase().includes(query)) : rows;
    const groups = TIERS.map((tier) => ({ tier, rows: matching(ranked[tier]) }));
    const unranked = matching(ranked.unranked);
    return {
      groups,
      unranked,
      hasResults: unranked.length > 0 || groups.some(({ rows }) => rows.length > 0),
    };
  }, [ranked, query, catalog]);

  return (
    <QualityModeContext.Provider value={qualityMode(queue)}>
      <div className="flex w-full flex-col gap-[var(--theme-space-gap)]">
        <PageHeader
          title={kind.title}
          titleStyle="compact"
          subtitle="Every player in your saved games"
        />
        <div data-surface="operate" className="flex flex-wrap items-center gap-2">
          <PatchSelect value={patch} onChange={setPatch} />
          <SearchInput
            className="ml-auto w-64"
            placeholder={`Search ${kind.noun}s`}
            aria-label={`Search ${kind.noun}s`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {error && !data ? (
          <ReadError text="The tier list could not be loaded." onRetry={refetch} />
        ) : loading || !data ? (
          <LoadingSkeleton layout="cards" />
        ) : data.length === 0 ? (
          <EmptyState text="No saved games for the selected filters." variant="roomy" />
        ) : !hasResults ? (
          <EmptyState text={`No ${kind.noun}s match your search.`} variant="roomy" />
        ) : (
          <TierHoverCards scope={listScope} renderTip={catalog.tip}>
            <div
              className="grid grid-cols-1 gap-[var(--theme-space-gap)] xl:grid-cols-3"
              data-stale-data={isPlaceholderData}
              aria-busy={isPlaceholderData}
              inert={isPlaceholderData}
            >
              {groups.map(({ tier, rows }, index) => {
                const splashes = index === 0 && catalog.splash;
                return (
                  <Panel
                    key={tier}
                    variant="tile"
                    className={`${rows.length > 0 ? "tier-panel" : ""} ${splashes ? "tier-panel-tall" : ""} flex min-w-0 flex-col gap-3 p-3 ${index < 2 ? "xl:col-span-3" : ""}`}
                  >
                    <h2 className="flex items-baseline gap-2 text-section font-semibold text-lol-text-bright">
                      {tier}
                      <span className="text-caption font-normal text-lol-text">
                        {rows.length} {rows.length === 1 ? kind.noun : `${kind.noun}s`}
                      </span>
                    </h2>
                    {rows.length === 0 ? (
                      <span className="py-3 text-caption text-fg-subtle">No {kind.noun}s</span>
                    ) : (
                      <TierEntries scope={listScope} rows={rows}>
                        {(visible) =>
                          splashes ? (
                            <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
                              {visible.map((row) => (
                                <SplashCard
                                  key={row.id}
                                  row={row}
                                  name={catalog.name(row.id)}
                                  src={splashes(row.id)}
                                />
                              ))}
                            </div>
                          ) : index < 2 ? (
                            <Rows kind={kind} rows={visible} patch={patch} catalog={catalog} />
                          ) : (
                            <IconTiles kind={kind} rows={visible} patch={patch} catalog={catalog} />
                          )
                        }
                      </TierEntries>
                    )}
                  </Panel>
                );
              })}
            </div>
            {kind.path === "champions" && !query && <PatchChanges queue={queue} patch={patch} />}
            {unranked.length > 0 && (
              <Panel variant="tile" className="tier-panel p-3">
                <h2 className="mb-2 text-body font-semibold text-lol-text-bright">
                  Not enough games{" "}
                  <span className="text-caption font-normal text-lol-text">
                    fewer than {TIER_MIN_GAMES}
                  </span>
                </h2>
                <TierEntries scope={listScope} rows={unranked}>
                  {(visible) => (
                    <IconTiles kind={kind} rows={visible} patch={patch} catalog={catalog} />
                  )}
                </TierEntries>
              </Panel>
            )}
          </TierHoverCards>
        )}
      </div>
    </QualityModeContext.Provider>
  );
}

const CHAMPIONS: Kind = {
  title: "Best Champions",
  path: "champions",
  noun: "champion",
  load: (queue, patch) => window.api.getTierList(queue, patch),
  useCatalog: () => {
    const data = useChampionData();
    return useMemo<Catalog>(
      () => ({
        name: (id) => getChampionName(data, id),
        icon: (id, size) => <ChampionIcon championId={id} size={size} />,
        splash: (id) => (data[id] ? CHAMPION_LOADING_URL(data[id].key) : undefined),
      }),
      [data],
    );
  },
};

const ITEMS: Kind = {
  title: "Best Items",
  path: "items",
  noun: "item",
  load: (queue, patch) => window.api.getItemTierList(queue, patch),
  useCatalog: (patch) => {
    const data = useItemData(patch);
    return useMemo<Catalog>(
      () => ({
        name: (id) => getItemName(data, id),
        icon: (id, size) => <ItemIconView itemId={id} item={data[id]} size={size} tip={false} />,
        tip: (id, src) =>
          data[id]?.name && src ? <ItemTooltip item={data[id]} src={src} /> : null,
      }),
      [data],
    );
  },
};

const RUNES: Kind = {
  title: "Best Runes",
  path: "runes",
  noun: "rune",
  // Mayhem has no runes
  fallbackQueue: QUEUE_SCOPE_ARAM,
  load: (queue, patch) => window.api.getRuneTierList(queue, patch),
  useCatalog: () => {
    const data = useRuneData();
    return useMemo<Catalog>(
      () => ({
        name: (id) => data[id]?.name ?? `Rune ${id}`,
        icon: (id, size) => <RuneTip runeId={id} size={size} />,
      }),
      [data],
    );
  },
};

export const BestChampions = () => <TierPage kind={CHAMPIONS} />;
export const BestItems = () => <TierPage kind={ITEMS} />;

type PickedAugment = ChampionMetaRow & { place: number };
const AugmentTile = memo(function AugmentTile({
  row,
  aug,
  picks,
  patch,
}: {
  row: PickedAugment;
  aug?: AugmentData[number];
  picks: number;
  patch?: string;
}) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      data-tier-tooltip={row.id}
      onClick={() => navigate(`/augments/${row.id}`)}
      className="flex min-w-0 items-center gap-2.5 rounded-tile border border-line bg-black/25 p-2 text-left tabular-nums hover:border-line-hover"
    >
      <span className="w-6 shrink-0 text-right text-caption text-lol-text">{row.place}</span>
      <TierIcon size={40}>
        <AugmentIconView
          augmentId={row.id}
          aug={aug}
          size={40}
          patch={patch}
          tip={false}
          smallFirst
        />
      </TierIcon>
      <span className="min-w-0">
        <span className="line-clamp-2 text-caption leading-tight font-semibold text-lol-text-bright">
          {aug?.name?.trim() || `Augment ${row.id}`}
        </span>
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-caption font-semibold text-lol-text-bright">
            {((row.games / picks) * 100).toFixed(1)}%
          </span>
          <span className="text-label text-lol-text">{formatGames(row.games)}</span>
        </span>
      </span>
    </button>
  );
});

// Riot forbids showing win rates of augments, so theirs is a list by picks, not a tier list
function MostPickedPage() {
  const [patch, setPatch] = useViewState<string | undefined>("tiers.patch", undefined);
  const [search, setSearch] = useViewState("tiers.search.augments", "");
  const augmentData = useAugmentData(patch);
  const queue = useHistoryScopeQueue() ?? QUEUE_SCOPE_MAYHEM;
  const { data, loading, error, refetch, isPlaceholderData } = useScopedIpc(
    () => window.api.getAugmentTierList(queue, patch),
    [queue, patch],
    true,
    { resource: "/tier-list/augments", keepPreviousData: true },
  );
  const query = search.trim().toLowerCase();
  const listScope = JSON.stringify([queue, patch, query]);
  const groups = useMemo(
    () =>
      ["Prismatic", "Gold", "Silver", "Other"].map((label) => {
        const all = (data ?? [])
          .filter((row) => (rarityOf(augmentData[row.id]?.rarity)?.label ?? "Other") === label)
          .sort((a, b) => b.games - a.games || a.id - b.id);
        return {
          label,
          color: rarityOf(label)?.color,
          picks: all.reduce((sum, row) => sum + row.games, 0),
          rows: all.map((row, index) => ({ ...row, place: index + 1 })),
        };
      }),
    [data, augmentData],
  );
  const shown = useMemo(
    () =>
      groups
        .map((group) =>
          query
            ? {
                ...group,
                rows: group.rows.filter((row) =>
                  getAugmentName(augmentData, row.id).toLowerCase().includes(query),
                ),
              }
            : group,
        )
        .filter((group) => group.rows.length > 0),
    [groups, query, augmentData],
  );

  return (
    <div className="flex w-full flex-col gap-[var(--theme-space-gap)]">
      <PageHeader
        title="Most Picked Augments"
        titleStyle="compact"
        subtitle="Every player in your saved games. How often an augment is taken, not how strong it is."
      />
      <div data-surface="operate" className="flex flex-wrap items-center gap-2">
        <PatchSelect value={patch} onChange={setPatch} />
        <SearchInput
          className="ml-auto w-64"
          placeholder="Search augments"
          aria-label="Search augments"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {error && !data ? (
        <ReadError text="The augments could not be loaded." onRetry={refetch} />
      ) : loading || !data ? (
        <LoadingSkeleton layout="cards" />
      ) : data.length === 0 ? (
        <EmptyState text="No saved games for the selected filters." variant="roomy" />
      ) : shown.length === 0 ? (
        <EmptyState text="No augments match your search." variant="roomy" />
      ) : (
        <TierHoverCards
          scope={listScope}
          renderTip={(id, src) =>
            augmentData[id] ? <AugmentTooltip aug={augmentData[id]} src={src} /> : null
          }
        >
          <div
            className="flex flex-col gap-[var(--theme-space-gap)]"
            data-stale-data={isPlaceholderData}
            aria-busy={isPlaceholderData}
            inert={isPlaceholderData}
          >
            {shown.map((group) => (
              <Panel
                key={group.label}
                variant="tile"
                className="tier-panel tier-panel-tall flex min-w-0 flex-col gap-3 p-3"
              >
                <h2 className="flex items-baseline gap-2 text-section font-semibold text-lol-text-bright">
                  <span style={{ color: group.color }}>{group.label}</span>
                  <span className="text-caption font-normal text-lol-text">
                    {formatNumber(group.picks)} picks · share of {group.label} picks
                  </span>
                </h2>
                <TierEntries scope={listScope} rows={group.rows}>
                  {(visible) => (
                    <div
                      data-surface="operate"
                      className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2"
                    >
                      {visible.map((row) => (
                        <AugmentTile
                          key={row.id}
                          row={row}
                          aug={augmentData[row.id]}
                          picks={group.picks}
                          patch={patch}
                        />
                      ))}
                    </div>
                  )}
                </TierEntries>
              </Panel>
            ))}
          </div>
        </TierHoverCards>
      )}
    </div>
  );
}

export function MostPickedAugments() {
  const [mode] = useActiveMode();
  if (!modeHasAugments(mode))
    return (
      <EmptyState
        variant="roomy"
        text={`${MODES[mode].label} has no augments. Switch to ARAM Mayhem, Arena or All matches.`}
      />
    );
  return <MostPickedPage />;
}

export function BestRunes() {
  const [mode] = useActiveMode();
  if (!modeHasRunes(mode))
    return (
      <EmptyState
        variant="roomy"
        text={`${MODES[mode].label} has no runes. Switch to ARAM, Summoner's Rift, Ranked or All matches.`}
      />
    );
  return <TierPage kind={RUNES} />;
}
