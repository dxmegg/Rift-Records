import { useMemo, type ReactNode } from "react";
import type { RuneOverview } from "../lib/types";
import { useIpc } from "../hooks/useIpc";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useRuneData } from "../hooks/useChampions";
import { useScopedQueue } from "../lib/historyScope";
import { useViewState } from "../hooks/useViewState";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import RuneIcon from "../components/RuneIcon";
import { Tile } from "../components/Tile";
import { TileGrid } from "../components/TileGrid";
import QueueSelect from "../components/QueueSelect";
import PatchSelect from "../components/PatchSelect";
import { FilterChip } from "../components/FilterChip";
import { SearchInput } from "../components/SearchInput";
import { formatNumber } from "../lib/format";
import { isAugmentQueue, qualityMode } from "../../shared/queues";
import { qualityColor, qualityTier } from "../lib/quality";
import { runeTrees } from "../lib/gamePalettes";
import { PageHeader } from "../components/SplashHero";

const RUNE_TREE_COLORS: Record<string, string> = runeTrees.colors;

const ACCENTS = runeTrees.accents;

type SortMode = "most-used" | "best-wr";

function getRuneTreeName(
  runeId: number,
  runeData: ReturnType<typeof useRuneData>,
): string | undefined {
  const iconPath = runeData[runeId]?.icon;
  return iconPath?.match(/(?:^|\/)Styles\/([^/]+)/i)?.[1];
}

function runeName(runeData: ReturnType<typeof useRuneData>, runeId: number): string {
  return runeData[runeId]?.name ?? `Rune ${runeId}`;
}

function runeWinRate(row: { wins: number; picks: number }): number {
  return row.picks > 0 ? (row.wins / row.picks) * 100 : 0;
}

type RuneRow = { rune_id: number; picks: number; wins: number };

function StatStrip({
  stats,
}: {
  stats: { label: string; value: ReactNode; caption: string; accent: (typeof ACCENTS)[number] }[];
}) {
  return (
    <dl className="relative -mt-4 grid grid-cols-2 divide-line rounded-panel border border-line bg-lol-card/92 backdrop-blur-[16px] xl:grid-cols-4 xl:divide-x">
      {stats.map((s) => (
        <div key={s.label} className="relative min-w-0 px-[var(--theme-space-panel)] py-7">
          <span
            className="absolute right-4 top-4 h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: s.accent.color }}
          />
          <dt className="text-caption font-medium text-lol-text-bright">{s.label}</dt>
          <dd className="mt-3 text-[clamp(26px,calc(var(--cw,1200px)*0.024),48px)] font-bold leading-none tracking-[-0.04em] tabular-nums text-lol-text-bright">
            {s.value}
          </dd>
          <dd className="mt-2 text-caption text-lol-text">{s.caption}</dd>
        </div>
      ))}
    </dl>
  );
}

function HighlightCard({
  title,
  rune,
  runeData,
  value,
  caption,
  accent,
  emptyTitle,
  treeName,
}: {
  title: string;
  rune: RuneRow | null;
  runeData: ReturnType<typeof useRuneData>;
  value: string;
  caption: string;
  accent: (typeof ACCENTS)[number];
  emptyTitle?: string;
  treeName?: string;
}) {
  const iconId = rune?.rune_id ?? 0;
  return (
    <div
      className="relative min-h-[clamp(118px,calc(var(--cw,1200px)*0.1),200px)] overflow-hidden rounded-card border border-lol-border bg-lol-card p-5"
      title={emptyTitle}
    >
      <span
        className="absolute right-4 top-4 h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: accent.color }}
      />
      <div className="flex items-start gap-3">
        {rune ? (
          <div
            className="shrink-0 self-start rounded-inner border bg-black/30 p-1.5"
            style={{ borderColor: accent.color }}
          >
            <RuneIcon runeId={iconId} path={runeData[iconId]?.icon} size={44} />
          </div>
        ) : (
          <div className="h-[42px] w-[42px] shrink-0 rounded-inner border border-lol-border bg-black/10" />
        )}
        <div className="min-w-0">
          <div className="text-label font-semibold text-lol-text">{title}</div>
          <div className="mt-0.5 break-words text-body font-semibold text-lol-text-bright">
            {rune ? (treeName ?? runeName(runeData, rune.rune_id)) : "—"}
          </div>
          <div className="mt-0.5 text-[clamp(18px,calc(var(--cw,1200px)*0.014),28px)] font-bold leading-tight tabular-nums text-lol-text-bright">
            {value}
          </div>
          <div className="mt-1 text-caption text-lol-text">{caption}</div>
        </div>
      </div>
    </div>
  );
}

export default function Runes() {
  const runeData = useRuneData();
  const [patch, setPatch] = useViewState<string | undefined>("runes.patch", undefined);
  const [queue, setQueue] = useViewState<number | undefined>("runes.queue", undefined);
  const scopedQueue = useScopedQueue(queue);
  const [activeAccountRaw] = useActiveAccount();
  const account = activeAccountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccountRaw;
  const [search, setSearch] = useViewState("runes.search", "");
  const [sortMode, setSortMode] = useViewState<SortMode>("runes.sortMode", "most-used");
  const [minGames, setMinGames] = useViewState("runes.minGames", 0);
  const { data, loading, error } = useIpc<RuneOverview>(
    () => window.api.getOwnedRuneStats(scopedQueue, patch, account),
    [scopedQueue, patch, account],
  );

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (data?.runes ?? [])
      .filter((rune) => runeData[rune.rune_id]?.category === "keystone")
      .filter(
        (rune) =>
          rune.picks >= minGames &&
          (!query || runeName(runeData, rune.rune_id).toLowerCase().includes(query)),
      );
  }, [data, minGames, runeData, search]);

  const sorted = useMemo(() => {
    const rows = [...filteredRows];
    rows.sort((a, b) =>
      sortMode === "most-used"
        ? b.picks - a.picks
        : runeWinRate(b) - runeWinRate(a) || b.picks - a.picks,
    );
    return rows;
  }, [filteredRows, sortMode]);

  const totalGames = useMemo(
    () => (data?.champions ?? []).reduce((sum, champion) => sum + champion.games, 0),
    [data],
  );
  const totalPicks = filteredRows.reduce((sum, rune) => sum + rune.picks, 0);
  const totalWins = filteredRows.reduce((sum, rune) => sum + rune.wins, 0);
  const mostUsed = filteredRows.reduce<RuneRow | null>(
    (best, rune) => (!best || rune.picks > best.picks ? rune : best),
    null,
  );
  const bestWinRate =
    filteredRows
      .filter((rune) => rune.picks >= 25)
      .sort((a, b) => runeWinRate(b) - runeWinRate(a) || b.picks - a.picks)[0] ?? null;
  const treeTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const rune of filteredRows) {
      const tree = getRuneTreeName(rune.rune_id, runeData);
      if (tree) totals.set(tree, (totals.get(tree) ?? 0) + rune.picks);
    }
    return totals;
  }, [filteredRows, runeData]);
  const mostUsedTree = [...treeTotals.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;

  return (
    <div className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)]">
      <PageHeader
        plainSubtitle
        titleStyle="roomy"
        artKey="Ryze"
        title="Runes"
        subtitle="Keystones and rune pages you actually play"
        subtitleActions={
          <div className="flex flex-wrap items-center gap-2">
            <QueueSelect value={queue} onChange={setQueue} filter={(id) => !isAugmentQueue(id)} />
            <PatchSelect value={patch} onChange={setPatch} />
          </div>
        }
      />

      {loading || !data ? (
        <div className="rounded-panel border border-line bg-lol-card/85 p-8 text-center text-body text-lol-text">
          {error ? `Could not load rune stats: ${error}` : "Loading…"}
        </div>
      ) : (
        <>
          <StatStrip
            stats={[
              {
                label: "Runes shown",
                value: formatNumber(filteredRows.length),
                caption: `of ${formatNumber(data.runes.length)} tracked`,
                accent: ACCENTS[0],
              },
              {
                label: "Total selections",
                value: formatNumber(totalPicks),
                caption: "in the selected queue and patch",
                accent: ACCENTS[1],
              },
              {
                label: "Average win rate",
                value: totalPicks > 0 ? `${((totalWins / totalPicks) * 100).toFixed(1)}%` : "—",
                caption: "across all runes",
                accent: ACCENTS[2],
              },
              {
                label: "Games in scope",
                value: formatNumber(totalGames),
                caption: "sample across rune pages",
                accent: ACCENTS[3],
              },
            ]}
          />

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            <HighlightCard
              title="Most used keystone"
              rune={mostUsed}
              runeData={runeData}
              value={mostUsed ? `${formatNumber(mostUsed.picks)} picks` : "—"}
              caption={
                mostUsed && totalPicks > 0
                  ? `${((mostUsed.picks / totalPicks) * 100).toFixed(1)}% of all selections`
                  : "No rune data"
              }
              accent={ACCENTS[0]}
            />
            <HighlightCard
              title="Best win-rate keystone"
              rune={bestWinRate}
              runeData={runeData}
              value={bestWinRate ? `${runeWinRate(bestWinRate).toFixed(1)}%` : "—"}
              caption={
                bestWinRate
                  ? `minimum 25 picks · ${formatNumber(bestWinRate.picks)} picks`
                  : "No keystone meets the minimum"
              }
              accent={ACCENTS[1]}
              emptyTitle={bestWinRate ? undefined : "Not enough games"}
            />
            <HighlightCard
              title="Most used rune tree"
              rune={
                mostUsedTree
                  ? (filteredRows.find(
                      (rune) => getRuneTreeName(rune.rune_id, runeData) === mostUsedTree[0],
                    ) ?? null)
                  : null
              }
              runeData={runeData}
              treeName={mostUsedTree?.[0]}
              value={mostUsedTree ? `${formatNumber(mostUsedTree[1])} picks` : "—"}
              caption={
                mostUsedTree
                  ? `${formatNumber(mostUsedTree[1])} picks across the tree`
                  : "No rune tree data"
              }
              accent={ACCENTS[2]}
              emptyTitle={mostUsedTree ? undefined : "Not enough games"}
            />
          </div>

          <section className="rounded-panel border border-line bg-lol-card/85 p-[var(--theme-space-panel)]">
            <div className="mb-5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-caption font-medium text-lol-text-bright">Min games</span>
                  {(
                    [
                      [0, "Any"],
                      [10, "10+"],
                      [25, "25+"],
                      [50, "50+"],
                    ] as const
                  ).map(([value, label]) => (
                    <FilterChip
                      key={label}
                      active={minGames === value}
                      onClick={() => setMinGames(value)}
                      className="h-8 px-3 text-caption font-semibold"
                    >
                      {label}
                    </FilterChip>
                  ))}
                </div>
                <SearchInput
                  className="w-56 !bg-white/[0.065] !text-body"
                  placeholder="Search runes"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-caption font-medium text-lol-text-bright">Sort</span>
                {(
                  [
                    ["most-used", "Most used"],
                    ["best-wr", "Best win rate"],
                  ] as const
                ).map(([value, label]) => (
                  <FilterChip
                    key={value}
                    active={sortMode === value}
                    onClick={() => setSortMode(value)}
                    className="h-8 px-3 text-caption font-semibold"
                  >
                    {label}
                  </FilterChip>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="text-section font-semibold text-lol-text-bright">Keystones</h2>
                <span className="text-caption text-lol-text">
                  {formatNumber(sorted.length)} shown
                </span>
              </div>
              {sorted.length === 0 ? (
                <div className="grid min-h-44 place-items-center rounded-inner border border-line bg-black/20 text-body text-lol-text-bright">
                  No runes played yet.
                </div>
              ) : (
                <TileGrid className="gap-2.5 xl:grid-cols-[repeat(7,minmax(0,1fr))] [&_.tile]:min-h-32 [&_.tile_b]:text-[15px] [&_.tile_small]:text-[13px]">
                  {sorted.map((rune) => {
                    const treeName = getRuneTreeName(rune.rune_id, runeData);
                    return (
                      <Tile
                        key={rune.rune_id}
                        icon={
                          <RuneIcon
                            runeId={rune.rune_id}
                            path={runeData[rune.rune_id]?.icon}
                            size={44}
                          />
                        }
                        title={runeName(runeData, rune.rune_id)}
                        subtitle={`${formatNumber(rune.picks)} games · ${runeWinRate(rune).toFixed(1)}% win`}
                        trackValue={runeWinRate(rune)}
                        trackColor={qualityColor(
                          qualityTier(
                            "winRate",
                            runeWinRate(rune),
                            qualityMode(scopedQueue),
                            rune.picks,
                          ),
                        )}
                        accent={RUNE_TREE_COLORS[treeName ?? ""] ?? runeTrees.fallback}
                      />
                    );
                  })}
                </TileGrid>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
