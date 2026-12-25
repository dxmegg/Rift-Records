import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import type { ChampionMetaRow } from "../../shared/api";
import { qualityMode, QUEUE_SCOPE_ARAM, QUEUE_SCOPE_MAYHEM } from "../../shared/queues";
import { TIERS, TIER_MIN_GAMES, tierOf, tierPoints } from "../../shared/tiers";
import AugmentIcon from "../components/AugmentIcon";
import ChampionIcon from "../components/ChampionIcon";
import { EmptyState } from "../components/EmptyState";
import ItemIcon from "../components/ItemIcon";
import { Panel } from "../components/Panel";
import PatchSelect from "../components/PatchSelect";
import { QualityModeContext, useQualityMode } from "../components/QualityValue";
import { ReadError } from "../components/ReadError";
import RuneTip from "../components/RuneTip";
import { SearchInput } from "../components/SearchInput";
import { PageHeader } from "../components/SplashHero";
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
import { useViewState } from "../hooks/useViewState";
import { useSplashSrc } from "../hooks/useSplashSrc";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { MODES, modeHasAugments, modeHasRunes } from "../lib/dataMode";
import { formatGames } from "../lib/format";
import { useHistoryScopeQueue } from "../lib/historyScope";

// What sets one tab apart from the others
interface Kind {
  title: string;
  // Also the list page its entries open in; runes have no page of their own
  path: "champions" | "augments" | "items" | "runes";
  noun: string;
  // The mode shown for "All matches", which has no single one; Mayhem unless set
  fallbackQueue?: number;
  load: (queue: number, patch?: string) => Promise<ChampionMetaRow[]>;
  useName: (patch?: string) => (id: number) => string;
  icon: (id: number, size: number, patch?: string) => ReactNode;
}

interface EntriesProps {
  kind: Kind;
  rows: ChampionMetaRow[];
  patch?: string;
}

function Entry({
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
      onClick={() => navigate(`/${kind.path}/${id}`)}
      className={`${className} ${hover}`}
    >
      {children}
    </button>
  );
}

function IconTiles({ kind, rows, patch }: EntriesProps) {
  const nameOf = kind.useName(patch);
  const mode = useQualityMode();
  return (
    <div data-surface="operate" className="flex min-w-0 flex-1 flex-wrap content-start gap-1">
      {rows.map((row) => {
        const rate = (row.wins / row.games) * 100;
        return (
          <Entry
            key={row.id}
            kind={kind}
            id={row.id}
            // The other icons bring their own hover card
            title={
              kind.path === "champions"
                ? `${nameOf(row.id)} · ${rate.toFixed(1)}% win rate · ${formatGames(row.games)}`
                : undefined
            }
            className="flex w-16 flex-col items-center gap-0.5 rounded-tile py-1 tabular-nums"
            hover="hover:bg-white/[0.06]"
          >
            {kind.icon(row.id, 44, patch)}
            <span className="text-caption font-semibold text-lol-text-bright">
              <WinRate rate={rate} games={row.games} mode={mode} />
            </span>
            <span className="text-label text-lol-text">{formatGames(row.games)}</span>
          </Entry>
        );
      })}
    </div>
  );
}

// Only champions have splash art, so only their top tier is drawn with it
function SplashCard({ row }: { row: ChampionMetaRow }) {
  const champData = useChampionData();
  const navigate = useNavigate();
  const mode = useQualityMode();
  const key = champData[row.id]?.key;
  const src = useSplashSrc(key, key && CHAMPION_SPLASH_URL(key));
  return (
    <button
      type="button"
      onClick={() => navigate(`/champions/${row.id}`)}
      className="on-art relative flex h-36 flex-col justify-end overflow-hidden rounded-card border border-line bg-lol-card p-3 text-left hover:border-line-hover"
    >
      {src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover object-[50%_20%]"
        />
      )}
      <span className="absolute inset-0 bg-[linear-gradient(180deg,transparent_30%,color-mix(in_srgb,var(--theme-bg)_92%,transparent))]" />
      <span className="relative line-clamp-2 text-body leading-tight font-semibold text-lol-text-bright">
        {getChampionName(champData, row.id)}
      </span>
      <span className="relative flex items-baseline justify-between gap-2 tabular-nums">
        <span className="text-title font-semibold">
          <WinRate rate={(row.wins / row.games) * 100} games={row.games} mode={mode} />
        </span>
        <span className="text-caption text-lol-text-bright/80">{formatGames(row.games)}</span>
      </span>
    </button>
  );
}

function Rows({ kind, rows, patch }: EntriesProps) {
  const nameOf = kind.useName(patch);
  const mode = useQualityMode();
  return (
    <div
      data-surface="operate"
      className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-2"
    >
      {rows.map((row) => (
        <Entry
          key={row.id}
          kind={kind}
          id={row.id}
          className="flex min-w-0 items-center gap-2.5 rounded-tile border border-line bg-black/25 p-2 text-left tabular-nums"
          hover="hover:border-line-hover"
        >
          {kind.icon(row.id, 40, patch)}
          <span className="min-w-0">
            <span className="line-clamp-2 text-caption leading-tight font-semibold text-lol-text-bright">
              {nameOf(row.id)}
            </span>
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-caption font-semibold">
                <WinRate rate={(row.wins / row.games) * 100} games={row.games} mode={mode} />
              </span>
              <span className="text-label text-lol-text">{formatGames(row.games)}</span>
            </span>
          </span>
        </Entry>
      ))}
    </div>
  );
}

function TierPage({ kind }: { kind: Kind }) {
  const [patch, setPatch] = useViewState<string | undefined>("tiers.patch", undefined);
  const [search, setSearch] = useViewState(`tiers.search.${kind.path}`, "");
  const nameOf = kind.useName(patch);
  // Modes are ranked separately
  const queue = useHistoryScopeQueue() ?? kind.fallbackQueue ?? QUEUE_SCOPE_MAYHEM;
  const { data, loading, error, refetch } = useScopedIpc(
    () => kind.load(queue, patch),
    [queue, patch],
  );

  const query = search.trim().toLowerCase();
  const found = (data ?? []).filter((row) => nameOf(row.id).toLowerCase().includes(query));
  const sorted = found.sort(
    (a, b) => tierPoints(b.wins, b.games) - tierPoints(a.wins, a.games) || b.games - a.games,
  );
  const unranked = sorted
    .filter((row) => tierOf(row.wins, row.games) === null)
    .sort((a, b) => b.games - a.games);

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
          <EmptyState text="Loading…" variant="roomy" />
        ) : data.length === 0 ? (
          <EmptyState text="No saved games for the selected filters." variant="roomy" />
        ) : sorted.length === 0 ? (
          <EmptyState text={`No ${kind.noun}s match your search.`} variant="roomy" />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] xl:grid-cols-3">
              {TIERS.map((tier, index) => {
                const rows = sorted.filter((row) => tierOf(row.wins, row.games) === tier);
                return (
                  <Panel
                    key={tier}
                    variant="tile"
                    className={`flex min-w-0 flex-col gap-3 p-3 ${index < 2 ? "xl:col-span-3" : ""}`}
                  >
                    <h2 className="flex items-baseline gap-2 text-section font-semibold text-lol-text-bright">
                      {tier}
                      <span className="text-caption font-normal text-lol-text">
                        {rows.length} {rows.length === 1 ? kind.noun : `${kind.noun}s`}
                      </span>
                    </h2>
                    {rows.length === 0 ? (
                      <span className="py-3 text-caption text-fg-subtle">No {kind.noun}s</span>
                    ) : index === 0 && kind.path === "champions" ? (
                      <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
                        {rows.map((row) => (
                          <SplashCard key={row.id} row={row} />
                        ))}
                      </div>
                    ) : index < 2 ? (
                      <Rows kind={kind} rows={rows} patch={patch} />
                    ) : (
                      <IconTiles kind={kind} rows={rows} patch={patch} />
                    )}
                  </Panel>
                );
              })}
            </div>
            {unranked.length > 0 && (
              <Panel variant="tile" className="p-3">
                <h2 className="mb-2 text-body font-semibold text-lol-text-bright">
                  Not enough games{" "}
                  <span className="text-caption font-normal text-lol-text">
                    fewer than {TIER_MIN_GAMES}
                  </span>
                </h2>
                <IconTiles kind={kind} rows={unranked} patch={patch} />
              </Panel>
            )}
          </>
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
  useName: () => {
    const data = useChampionData();
    return (id) => getChampionName(data, id);
  },
  icon: (id, size) => <ChampionIcon championId={id} size={size} />,
};

const AUGMENTS: Kind = {
  title: "Best Augments",
  path: "augments",
  noun: "augment",
  load: (queue, patch) => window.api.getAugmentTierList(queue, patch),
  useName: (patch) => {
    const data = useAugmentData(patch);
    return (id) => getAugmentName(data, id);
  },
  icon: (id, size, patch) => <AugmentIcon augmentId={id} size={size} patch={patch} />,
};

const ITEMS: Kind = {
  title: "Best Items",
  path: "items",
  noun: "item",
  load: (queue, patch) => window.api.getItemTierList(queue, patch),
  useName: (patch) => {
    const data = useItemData(patch);
    return (id) => getItemName(data, id);
  },
  icon: (id, size, patch) => <ItemIcon itemId={id} size={size} patch={patch} />,
};

const RUNES: Kind = {
  title: "Best Runes",
  path: "runes",
  noun: "rune",
  // Mayhem has no runes
  fallbackQueue: QUEUE_SCOPE_ARAM,
  load: (queue, patch) => window.api.getRuneTierList(queue, patch),
  useName: () => {
    const data = useRuneData();
    return (id) => data[id]?.name ?? `Rune ${id}`;
  },
  icon: (id, size) => <RuneTip runeId={id} size={size} />,
};

export const BestChampions = () => <TierPage kind={CHAMPIONS} />;
export const BestItems = () => <TierPage kind={ITEMS} />;

export function BestAugments() {
  const [mode] = useActiveMode();
  if (!modeHasAugments(mode))
    return (
      <EmptyState
        variant="roomy"
        text={`${MODES[mode].label} has no augments. Switch to ARAM Mayhem, Arena or All matches.`}
      />
    );
  return <TierPage kind={AUGMENTS} />;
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
