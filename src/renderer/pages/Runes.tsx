import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { OwnedRunePage, RuneData, RuneTreeLayout } from "../../shared/api";
import { isAugmentQueue, qualityMode } from "../../shared/queues";
import { TIER_MIN_GAMES, tierPoints } from "../../shared/tiers";
import ChampionIcon from "../components/ChampionIcon";
import { EmptyState } from "../components/EmptyState";
import { Panel } from "../components/Panel";
import PatchSelect from "../components/PatchSelect";
import { QualityModeContext, useQualityMode } from "../components/QualityValue";
import QueueSelect from "../components/QueueSelect";
import { ReadError } from "../components/ReadError";
import RiotText from "../components/RiotText";
import RuneIcon from "../components/RuneIcon";
import { FullTreeContents } from "../components/RuneSetup";
import RuneTip from "../components/RuneTip";
import { SearchInput } from "../components/SearchInput";
import { PageHeader } from "../components/SplashHero";
import { WinRate } from "../components/TrendRate";
import { useActiveAccount } from "../hooks/useActiveAccount";
import {
  getChampionName,
  useChampionData,
  useRuneData,
  useRuneTreeData,
} from "../hooks/useChampions";
import { useScopedIpc } from "../hooks/useIpc";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { useViewState } from "../hooks/useViewState";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { formatGames } from "../lib/format";
import { runeTrees } from "../lib/gamePalettes";
import { useScopedQueue } from "../lib/historyScope";
import { splitRuneSelections } from "../lib/runes";

const TREE_COLORS: Record<string, string> = runeTrees.colors;
const SHOWN = 6;

interface Tally {
  id: number;
  games: number;
  wins: number;
}

const runeName = (data: RuneData, id: number) => data[id]?.name ?? `Rune ${id}`;

function total(pages: OwnedRunePage[]) {
  return pages.reduce((sum, p) => ({ games: sum.games + p.games, wins: sum.wins + p.wins }), {
    games: 0,
    wins: 0,
  });
}

// Games and wins per id, most played first
function tally(pages: OwnedRunePage[], idsOf: (page: OwnedRunePage) => number[]): Tally[] {
  const rows = new Map<number, Tally>();
  for (const page of pages) {
    for (const id of idsOf(page)) {
      if (!id) continue;
      const row = rows.get(id) ?? { id, games: 0, wins: 0 };
      row.games += page.games;
      row.wins += page.wins;
      rows.set(id, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.games - a.games || b.wins - a.wins);
}

// The page played most often, whatever the champion and the order of the two secondary runes
function commonPage(pages: OwnedRunePage[]): OwnedRunePage | null {
  const merged = new Map<string, OwnedRunePage>();
  for (const page of pages) {
    const key = [...page.runes.slice(0, 4), ...page.runes.slice(4).sort((a, b) => a - b)].join();
    const same = merged.get(key);
    merged.set(
      key,
      same ? { ...same, games: same.games + page.games, wins: same.wins + page.wins } : page,
    );
  }
  return [...merged.values()].sort((a, b) => b.games - a.games || b.wins - a.wins)[0] ?? null;
}

function Rate({ games, wins }: { games: number; wins: number }) {
  return <WinRate rate={(wins / games) * 100} games={games} mode={useQualityMode()} />;
}

function TreeColumn({
  treeId,
  pages,
  layout,
  runeData,
  selected,
  onSelect,
}: {
  treeId: number;
  pages: OwnedRunePage[];
  layout?: RuneTreeLayout[number];
  runeData: RuneData;
  selected: number | null;
  onSelect: (id: number) => void;
}) {
  const played = tally(pages, (page) => [page.runes[0]]);
  const unplayed = (layout?.slots[0] ?? []).filter((id) => !played.some((row) => row.id === id));
  const name = runeData[treeId]?.name ?? layout?.name ?? `Tree ${treeId}`;
  const all = total(pages);
  return (
    <Panel variant="tile" className="flex flex-col gap-3 p-3">
      <div className="flex items-center gap-2.5 border-b border-line pb-2.5">
        <RuneIcon runeId={treeId} path={runeData[treeId]?.icon ?? layout?.icon} size={28} />
        <div className="min-w-0">
          <h2
            className="text-body font-semibold"
            style={{ color: TREE_COLORS[name] ?? runeTrees.fallback }}
          >
            {name}
          </h2>
          <p className="flex flex-wrap gap-x-2 text-caption tabular-nums text-lol-text">
            {all.games > 0 ? (
              <>
                <span>{formatGames(all.games)}</span>
                <Rate {...all} />
              </>
            ) : (
              "Not played"
            )}
          </p>
        </div>
      </div>
      <div data-surface="operate" className="flex flex-col gap-1">
        {played.map((row) => (
          <button
            key={row.id}
            type="button"
            aria-pressed={row.id === selected}
            onClick={() => onSelect(row.id)}
            className={`flex min-w-0 items-center gap-2.5 rounded-tile border px-2 py-1.5 text-left tabular-nums ${
              row.id === selected
                ? "border-accent bg-card-active"
                : "border-transparent hover:border-line-hover"
            }`}
          >
            <RuneIcon runeId={row.id} path={runeData[row.id]?.icon} size={36} />
            <span className="min-w-0 flex-1">
              <span className="block text-body leading-tight font-semibold text-lol-text-bright">
                {runeName(runeData, row.id)}
              </span>
              <span className="flex flex-wrap gap-x-2 text-caption text-lol-text">
                <Rate {...row} />
                <span>{formatGames(row.games)}</span>
              </span>
            </span>
          </button>
        ))}
        {unplayed.length > 0 && (
          <div className="flex flex-wrap gap-2 px-2 pt-1">
            {unplayed.map((id) => (
              <span key={id} className="opacity-40 grayscale">
                <RuneTip runeId={id} size={30} />
              </span>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

function DetailSection({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-line pt-4">
      <h3 className="mb-3 flex flex-wrap items-baseline gap-x-2 text-body font-semibold text-lol-text-bright">
        {title}
        {note && <span className="text-caption font-normal text-lol-text">{note}</span>}
      </h3>
      {children}
    </section>
  );
}

function KeystoneDetail({
  id,
  pages,
  runeData,
  treeData,
}: {
  id: number;
  pages: OwnedRunePage[];
  runeData: RuneData;
  treeData: RuneTreeLayout;
}) {
  const champData = useChampionData();
  const all = total(pages);
  const page = commonPage(pages);
  const best = tally(pages, (p) => p.runes.slice(1))
    .filter((row) => row.games >= TIER_MIN_GAMES)
    .sort((a, b) => tierPoints(b.wins, b.games) - tierPoints(a.wins, a.games) || b.games - a.games)
    .slice(0, SHOWN);
  const champions = tally(pages, (p) => [p.championId]).slice(0, SHOWN);
  return (
    <Panel variant="tile" className="flex flex-col gap-4 self-start p-4">
      <div className="flex items-center gap-3">
        <RuneIcon runeId={id} path={runeData[id]?.icon} size={52} />
        <div className="min-w-0">
          <h2 className="text-section font-semibold text-lol-text-bright">
            {runeName(runeData, id)}
          </h2>
          <p className="text-body tabular-nums text-lol-text">
            <Rate {...all} /> · {formatGames(all.games)}
          </p>
        </div>
      </div>
      {runeData[id]?.longDesc && (
        <div className="text-caption leading-relaxed text-lol-text">
          <RiotText markup={runeData[id].longDesc} />
        </div>
      )}
      <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2 lg:grid-cols-1">
        {page && (
          <DetailSection title="Most common page" note={formatGames(page.games)}>
            <FullTreeContents
              setup={splitRuneSelections(
                page.runes.filter(Boolean),
                page.primaryStyle,
                page.secondaryStyle,
              )}
              data={runeData}
              treeData={treeData}
            />
            <p className="mt-2 text-caption tabular-nums text-lol-text">
              <Rate {...page} /> win rate
            </p>
          </DetailSection>
        )}
        <DetailSection title="Best smaller runes" note={`at least ${TIER_MIN_GAMES} games`}>
          {best.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {best.map((row) => (
                <li key={row.id} className="flex min-w-0 items-center gap-2.5 tabular-nums">
                  <RuneTip runeId={row.id} size={28} />
                  <span className="min-w-0 flex-1 text-caption font-semibold text-lol-text-bright">
                    {runeName(runeData, row.id)}
                  </span>
                  <span className="text-caption font-semibold">
                    <Rate {...row} />
                  </span>
                  <span className="w-16 text-right text-label text-lol-text">
                    {formatGames(row.games)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-caption text-fg-subtle">Not enough games</p>
          )}
        </DetailSection>
        <DetailSection title="Champions" note="most played">
          <div data-surface="operate" className="grid grid-cols-2 gap-2">
            {champions.map((row) => (
              <Link
                key={row.id}
                to={`/champions/${row.id}`}
                className="flex min-w-0 items-center gap-2 rounded-tile border border-line bg-black/25 p-2 tabular-nums hover:border-line-hover"
              >
                <ChampionIcon championId={row.id} size={32} />
                <span className="min-w-0">
                  <span className="line-clamp-2 text-caption leading-tight font-semibold text-lol-text-bright">
                    {getChampionName(champData, row.id)}
                  </span>
                  <span className="flex flex-wrap gap-x-1.5 text-label text-lol-text">
                    <Rate {...row} />
                    <span>{formatGames(row.games)}</span>
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </DetailSection>
      </div>
    </Panel>
  );
}

export default function Runes() {
  const runeData = useRuneData();
  const treeData = useRuneTreeData();
  const [patch, setPatch] = useViewState<string | undefined>("runes.patch", undefined);
  const [queue, setQueue] = useViewState<number | undefined>("runes.queue", undefined);
  const [search, setSearch] = useViewState("runes.search", "");
  const [picked, setPicked] = useViewState<number | null>("runes.keystone", null);
  const scopedQueue = useScopedQueue(queue);
  const [activeAccount] = useActiveAccount();
  const account = activeAccount === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccount;
  const { data, loading, error, refetch, isPlaceholderData } = useScopedIpc(
    () => window.api.getOwnedRunePages(scopedQueue, patch, account),
    [scopedQueue, patch, account],
    true,
    { resource: "owned-runes" },
  );

  // A search keeps the pages that hold a matching rune, so a smaller rune finds its keystones
  const pages = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return data ?? [];
    return (data ?? []).filter((page) =>
      page.runes.some((id) => id && runeName(runeData, id).toLowerCase().includes(query)),
    );
  }, [data, runeData, search]);

  const trees = [
    ...new Set([
      ...Object.keys(treeData).map(Number),
      ...pages.flatMap((page) => page.primaryStyle ?? []),
    ]),
  ].sort((a, b) => a - b);
  const keystones = tally(pages, (page) => [page.runes[0]]);
  const selected = keystones.find((row) => row.id === picked)?.id ?? keystones[0]?.id ?? null;
  const all = total(pages);

  return (
    <QualityModeContext.Provider value={qualityMode(scopedQueue)}>
      <div className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)]">
        <PageHeader
          plainSubtitle
          artKey="Ryze"
          title="Runes"
          subtitle="The keystones and full rune pages you play"
        />
        <div data-surface="operate" className="flex flex-wrap items-center gap-2">
          <QueueSelect value={queue} onChange={setQueue} filter={(id) => !isAugmentQueue(id)} />
          <PatchSelect value={patch} onChange={setPatch} />
          {all.games > 0 && (
            <span className="text-body tabular-nums text-lol-text">
              {formatGames(all.games)} · <Rate {...all} /> win rate
            </span>
          )}
          <SearchInput
            className="w-full sm:ml-auto sm:w-64"
            placeholder="Search runes"
            aria-label="Search runes"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        {error && !data ? (
          <ReadError text="Your runes could not be loaded." onRetry={refetch} />
        ) : loading || !data ? (
          <LoadingSkeleton layout="cards" />
        ) : data.length === 0 ? (
          <EmptyState text="No saved games with runes for the selected filters." variant="roomy" />
        ) : selected === null ? (
          <EmptyState text="No runes match your search." variant="roomy" />
        ) : (
          <div
            className="grid grid-cols-1 gap-[var(--theme-space-gap)] lg:grid-cols-[minmax(0,1fr)_minmax(300px,32%)]"
            data-stale-data={isPlaceholderData}
            inert={isPlaceholderData}
            aria-busy={isPlaceholderData}
          >
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,210px),1fr))] content-start items-start gap-3">
              {trees.map((treeId) => (
                <TreeColumn
                  key={treeId}
                  treeId={treeId}
                  pages={pages.filter((page) => page.primaryStyle === treeId)}
                  layout={treeData[treeId]}
                  runeData={runeData}
                  selected={selected}
                  onSelect={setPicked}
                />
              ))}
            </div>
            <KeystoneDetail
              id={selected}
              pages={pages.filter((page) => page.runes[0] === selected)}
              runeData={runeData}
              treeData={treeData}
            />
          </div>
        )}
      </div>
    </QualityModeContext.Provider>
  );
}
