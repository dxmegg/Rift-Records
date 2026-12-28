import { Fragment, useMemo, useState, type Key, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { RuneData, RuneTreeLayout } from "../../shared/api";
import { isAugmentQueue } from "../../shared/queues";
import { TIER_MIN_GAMES, tierPoints } from "../../shared/tiers";
import {
  analyzeRuneHistory,
  percent,
  runePerformance,
  runePicks,
  storedRuneSelection,
  type RuneHistoryGame,
  type RuneHistorySetup,
} from "../../shared/rune-history";
import ChampionIcon from "../components/ChampionIcon";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { Panel } from "../components/Panel";
import PatchSelect from "../components/PatchSelect";
import QueueSelect, { queueLabel } from "../components/QueueSelect";
import { ReadError } from "../components/ReadError";
import RiotText from "../components/RiotText";
import RuneIcon from "../components/RuneIcon";
import { FullTreeContents } from "../components/RuneSetup";
import { SearchInput } from "../components/SearchInput";
import { SegmentedControl } from "../components/SegmentedControl";
import { PageHeader } from "../components/SplashHero";
import StatCard from "../components/StatCard";
import { useActiveAccount } from "../hooks/useActiveAccount";
import {
  getAccountsWithData,
  getChampionName,
  useChampionData,
  useRuneData,
  useRuneTreeData,
} from "../hooks/useChampions";
import { useIpc, useScopedIpc } from "../hooks/useIpc";
import { useViewState } from "../hooks/useViewState";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { formatDate, formatFullDate, formatGames, formatKDA, kdaRatio } from "../lib/format";
import { useScopedQueue } from "../lib/historyScope";

const TABS = [
  { value: "overview", label: "Overview" },
  { value: "runes", label: "Runes" },
  { value: "setups", label: "Setups" },
  { value: "history", label: "History" },
] as const;
type RuneTab = (typeof TABS)[number]["value"];
type Analysis = ReturnType<typeof analyzeRuneHistory>;
type Performance = ReturnType<typeof runePerformance>;
const EMPTY_GAMES: RuneHistoryGame[] = [];
const LIST_SIZE = 15;
const RUNE_KIND_ORDER = { Keystone: 0, Perk: 1, Shard: 2 } as const;
const DETAIL_GRID = "grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(310px,38%)]";

const runeName = (data: RuneData, id?: number | null) =>
  id == null ? "Unknown rune" : (data[id]?.name ?? `Rune ${id}`);
const rateText = (rate: number | null) => (rate === null ? "—" : `${rate.toFixed(2)}%`);
const kdaText = (kda: Performance["kda"]) =>
  typeof kda === "number" ? kda.toFixed(2) : (kda ?? "—");
const sample = (n: number, total: number) => `${n.toLocaleString()} of ${formatGames(total)}`;
const resultSample = (stats: Performance) =>
  stats.results
    ? `${stats.wins.toLocaleString()} wins · ${sample(stats.results, stats.games)} with results`
    : "Results unavailable";

function PerformanceDetails({
  games,
  baseline,
  recorded,
}: {
  games: RuneHistoryGame[];
  baseline: Performance;
  recorded: number;
}) {
  const stats = runePerformance(games);
  const delta =
    stats.winRate !== null && baseline.winRate !== null ? stats.winRate - baseline.winRate : null;
  return (
    <dl className="grid gap-3 border-t border-line pt-3 text-caption tabular-nums sm:grid-cols-2">
      <div>
        <dt className="text-fg-subtle">Pick rate</dt>
        <dd className="text-body font-semibold">{rateText(percent(games.length, recorded))}</dd>
        <dd className="text-lol-text">{sample(games.length, recorded)} with rune data</dd>
      </div>
      <div>
        <dt className="text-fg-subtle">Win rate</dt>
        <dd className="text-body font-semibold">{rateText(stats.winRate)}</dd>
        <dd className="text-lol-text">{resultSample(stats)}</dd>
      </div>
      <div>
        <dt className="text-fg-subtle">Your win rate in scope</dt>
        <dd className="text-body font-semibold">
          {rateText(baseline.winRate)}
          {delta !== null && ` · ${delta >= 0 ? "+" : ""}${delta.toFixed(2)} pp`}
        </dd>
        <dd className="text-lol-text">{resultSample(baseline)}</dd>
      </div>
      <div>
        <dt className="text-fg-subtle">KDA · your KDA in scope</dt>
        <dd className="text-body font-semibold">
          {kdaText(stats.kda)} · {kdaText(baseline.kda)}
        </dd>
        <dd className="text-lol-text">
          {formatGames(stats.kdaGames)} picked · {formatGames(baseline.kdaGames)} in scope with KDA
        </dd>
      </div>
    </dl>
  );
}

function SetupIcons({ setup, data }: { setup: RuneHistorySetup; data: RuneData }) {
  const { keystone, primaryPerks, secondaryPerks, statShardIds } = storedRuneSelection(setup);
  const perks = new Set([keystone, ...primaryPerks, ...secondaryPerks]);
  const ids = [...perks].filter((id) => id !== undefined).concat(statShardIds);
  return ids.length > 0 ? (
    <span className="inline-flex max-w-full flex-wrap gap-1">
      {ids.map((id, slot) => (
        <span key={`${slot}-${id}`} title={runeName(data, id)}>
          <RuneIcon runeId={id} path={data[id]?.icon} size={22} />
        </span>
      ))}
    </span>
  ) : (
    <span className="text-caption text-fg-subtle">Rune data unavailable</span>
  );
}

function SetupDetail({
  setup,
  data,
  trees,
}: {
  setup: RuneHistorySetup;
  data: RuneData;
  trees: RuneTreeLayout;
}) {
  const picked = storedRuneSelection(setup);
  if (runePicks(setup).size === 0) return <p className="text-caption">Rune data unavailable.</p>;
  return (
    <div className="grid gap-2">
      <FullTreeContents setup={picked} data={data} treeData={trees} showUnknown />
      <p className="text-caption text-fg-subtle">
        {setup.shards.filter((id) => id !== null).length} of 3 stat shards recorded
      </p>
    </div>
  );
}

function PagedList<T>({
  rows,
  empty,
  render,
}: {
  rows: T[];
  empty: string;
  render: (row: T) => ReactNode;
}) {
  const [page, setPage] = useState(0);
  if (!rows.length) return <EmptyState text={empty} />;
  const last = Math.ceil(rows.length / LIST_SIZE) - 1;
  const current = Math.min(page, last);
  return (
    <Panel variant="tile" className="grid gap-2 p-2">
      {rows.slice(current * LIST_SIZE, (current + 1) * LIST_SIZE).map(render)}
      {last > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-2 pt-2">
          <FilterChip disabled={current === 0} onClick={() => setPage(current - 1)}>
            Previous
          </FilterChip>
          <span className="text-caption tabular-nums text-lol-text" aria-live="polite">
            Page {current + 1} of {last + 1}
          </span>
          <FilterChip disabled={current === last} onClick={() => setPage(current + 1)}>
            Next
          </FilterChip>
        </div>
      )}
    </Panel>
  );
}

function SelectRow({
  selected,
  onSelect,
  children,
}: {
  selected?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-tile border px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-lavender ${selected ? "border-accent bg-card-active" : "border-transparent hover:bg-card-active"}`}
    >
      {children}
    </button>
  );
}

function DetailList<T>({
  listKey,
  rows,
  empty,
  rowKey,
  selected,
  render,
  detail,
}: {
  listKey: string;
  rows: T[];
  empty: string;
  rowKey: (row: T) => Key;
  selected: T | undefined;
  render: (row: T) => ReactNode;
  detail: ReactNode;
}) {
  return (
    <div className={DETAIL_GRID}>
      <PagedList
        key={listKey}
        rows={rows}
        empty={empty}
        render={(row) => (
          <Fragment key={rowKey(row)}>
            {render(row)}
            {row === selected && <div className="lg:hidden">{detail}</div>}
          </Fragment>
        )}
      />
      {selected && <div className="hidden lg:block">{detail}</div>}
    </div>
  );
}

function RuneContext({
  rune,
  data,
  openSetup,
}: {
  rune: Analysis["runes"][number];
  data: RuneData;
  openSetup: (key: string) => void;
}) {
  const champions = useChampionData();
  const { setup, companions, mostPlayed } = useMemo(() => {
    const analysis = analyzeRuneHistory(rune.games);
    const byChampion = new Map<number, RuneHistoryGame[]>();
    for (const game of rune.games) {
      if (game.championId == null) continue;
      const games = byChampion.get(game.championId) ?? [];
      games.push(game);
      byChampion.set(game.championId, games);
    }
    return {
      setup: analysis.setups[0],
      companions: analysis.runes
        .filter((pick) => pick.id !== rune.id && pick.kind === "Perk")
        .map((pick) => ({ id: pick.id, stats: runePerformance(pick.games) }))
        .filter(({ stats }) => stats.results >= TIER_MIN_GAMES)
        .sort(
          (a, b) =>
            tierPoints(b.stats.wins, b.stats.results) - tierPoints(a.stats.wins, a.stats.results),
        )
        .slice(0, 6),
      mostPlayed: [...byChampion].sort((a, b) => b[1].length - a[1].length).slice(0, 6),
    };
  }, [rune]);
  return (
    <>
      {setup && (
        <div className="grid gap-1 border-t border-line pt-3">
          <h3 className="text-body font-semibold">Most common setup</h3>
          <SelectRow onSelect={() => openSetup(setup.key)}>
            <SetupIcons setup={setup.setup} data={data} />
            <span className="text-caption text-lol-text">{formatGames(setup.games.length)}</span>
          </SelectRow>
        </div>
      )}
      {companions.length > 0 && (
        <div className="grid gap-2 border-t border-line pt-3">
          <h3 className="text-body font-semibold">Best companion perks</h3>
          {companions.map(({ id, stats }) => (
            <div key={id} className="flex flex-wrap items-center gap-2 text-caption">
              <RuneIcon runeId={id} path={data[id]?.icon} size={22} />
              <span className="flex-1">{runeName(data, id)}</span>
              <span className="text-lol-text">
                {rateText(stats.winRate)} · {formatGames(stats.results)}
              </span>
            </div>
          ))}
        </div>
      )}
      {mostPlayed.length > 0 && (
        <div className="grid gap-2 border-t border-line pt-3">
          <h3 className="text-body font-semibold">Most played champions</h3>
          {mostPlayed.map(([id, games]) => (
            <Link
              key={id}
              to={`/champions/${id}`}
              className="flex flex-wrap items-center gap-2 rounded text-caption hover:text-accent focus-visible:ring-2 focus-visible:ring-lavender"
            >
              <ChampionIcon championId={id} size={24} />
              <span className="flex-1">{getChampionName(champions, id)}</span>
              <span className="text-lol-text">{formatGames(games.length)}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

function History({
  games,
  data,
  trees,
  listKey,
}: {
  games: RuneHistoryGame[];
  data: RuneData;
  trees: RuneTreeLayout;
  listKey: string;
}) {
  const champions = useChampionData();
  const { data: accounts } = useIpc(getAccountsWithData, [], true, { resource: "runes-accounts" });
  const names = new Map(
    accounts?.map((row) => [
      row.puuid,
      row.gameName ? `${row.gameName}${row.tagLine ? `#${row.tagLine}` : ""}` : "Unknown account",
    ]),
  );
  const championName = (game: RuneHistoryGame) =>
    game.championId == null ? "Unknown champion" : getChampionName(champions, game.championId);
  const [picked, setPicked] = useState<number | null>(null);
  const match = games.find((game) => game.gameId === picked) ?? games[0];
  return (
    <DetailList
      listKey={listKey}
      rows={games}
      empty="No matches fit this search."
      rowKey={(game) => game.gameId}
      selected={match}
      render={(game) => (
        <SelectRow selected={match?.gameId === game.gameId} onSelect={() => setPicked(game.gameId)}>
          {game.championId != null && <ChampionIcon championId={game.championId} size={32} />}
          <span className="min-w-32 flex-1">
            <span className="block text-body font-semibold">{championName(game)}</span>
            <span className="text-caption text-lol-text">
              {queueLabel(game.queue)} ·{" "}
              {game.playedAt !== null ? (
                <span title={formatFullDate(game.playedAt)}>{formatDate(game.playedAt)}</span>
              ) : (
                "Date unavailable"
              )}
            </span>
          </span>
          <span className="text-caption text-lol-text">
            {game.win === null ? "Result unavailable" : game.win ? "Win" : "Loss"}
          </span>
          <SetupIcons setup={game.setup} data={data} />
        </SelectRow>
      )}
      detail={
        match && (
          <Panel variant="tile" className="grid gap-3 p-4">
            <div>
              <h2 className="text-section font-semibold">{championName(match)}</h2>
              <p className="text-caption text-lol-text">
                {match.playedAt === null ? "Date unavailable" : formatFullDate(match.playedAt)} ·{" "}
                {queueLabel(match.queue)} · {match.patch ?? "Patch unavailable"}
              </p>
              <p className="text-caption text-lol-text">
                {names.get(match.account) ?? "Saved account"}
              </p>
            </div>
            <p className="text-body tabular-nums">
              {match.win === null ? "Result unavailable" : match.win ? "Win" : "Loss"} ·{" "}
              {match.kills !== null && match.deaths !== null && match.assists !== null
                ? `${formatKDA(match.kills, match.deaths, match.assists)} · ${kdaRatio(match.kills, match.deaths, match.assists)}`
                : "KDA unavailable"}
            </p>
            <SetupDetail setup={match.setup} data={data} trees={trees} />
            <Link
              className="w-fit rounded text-accent underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-lavender"
              to={`/match/${match.gameId}`}
              state={{ account: match.account }}
            >
              Open match details
            </Link>
          </Panel>
        )
      }
    />
  );
}

export default function Runes() {
  const runeData = useRuneData();
  const trees = useRuneTreeData();
  const [patch, setPatch] = useViewState<string | undefined>("runes.patch", undefined);
  const [queue, setQueue] = useViewState<number | undefined>("runes.queue", undefined);
  const [search, setSearch] = useViewState("runes.search", "");
  const [tab, setTab] = useViewState<RuneTab>("runes.tab", "overview");
  const [picked, setPicked] = useViewState<number | null>("runes.keystone", null);
  const [pickedSetup, setPickedSetup] = useState<string | null>(null);
  const scopedQueue = useScopedQueue(queue);
  const [activeAccount] = useActiveAccount();
  const account = activeAccount === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccount;
  const { data, loading, error, refetch } = useScopedIpc(
    () => window.api.getRuneHistory(scopedQueue, patch, account),
    [scopedQueue, patch, account],
    true,
    { resource: "rune-history", keepPreviousData: false },
  );
  const analysis: Analysis = useMemo(() => analyzeRuneHistory(data ?? EMPTY_GAMES), [data]);
  const { baseline, recorded } = analysis;
  const query = search.trim().toLowerCase();
  const listKey = JSON.stringify([scopedQueue, patch, account, query]);
  const matchesRune = (id: number) =>
    String(id) === query || runeName(runeData, id).toLowerCase().includes(query);
  const matchesSetup = (setup: RuneHistorySetup) =>
    !query ||
    [...runePicks(setup).keys(), setup.primaryStyle, setup.secondaryStyle].some(
      (id) => id !== null && matchesRune(id),
    );
  const runes =
    tab === "runes"
      ? analysis.runes
          .filter((rune) => !query || matchesRune(rune.id))
          .sort((a, b) => RUNE_KIND_ORDER[a.kind] - RUNE_KIND_ORDER[b.kind])
      : [];
  const setups = tab === "setups" ? analysis.setups.filter((row) => matchesSetup(row.setup)) : [];
  const selected = runes.find((rune) => rune.id === picked) ?? runes[0];
  const selectedSetup = setups.find((row) => row.key === pickedSetup) ?? setups[0];

  return (
    <div className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)]">
      <PageHeader
        plainSubtitle
        artKey="Ryze"
        title="Runes"
        subtitle="Rune picks and results from your saved matches"
      />
      <div data-surface="operate" className="flex flex-wrap items-center gap-2">
        <QueueSelect value={queue} onChange={setQueue} filter={(id) => !isAugmentQueue(id)} />
        <PatchSelect value={patch} onChange={setPatch} />
        {tab !== "overview" && (
          <SearchInput
            className="w-full sm:ml-auto sm:w-64"
            placeholder="Search runes"
            aria-label="Search runes"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        )}
      </div>
      <SegmentedControl
        value={tab}
        onChange={(value) => setTab(value ?? "overview")}
        options={TABS}
        label="Runes views"
      />
      {error && <ReadError text="Your rune history could not be loaded." onRetry={refetch} />}
      {loading ? (
        <LoadingSkeleton layout="cards" />
      ) : data?.length === 0 ? (
        <EmptyState text="No saved matches in this rune scope." variant="roomy" />
      ) : (
        data && (
          <>
            {tab === "overview" && (
              <div className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <StatCard label="Matches in scope" value={baseline.games.toLocaleString()} />
                  <StatCard
                    label="Rune data coverage"
                    value={rateText(analysis.coverage)}
                    subtext={sample(recorded, baseline.games)}
                  />
                  <StatCard
                    label="Your win rate"
                    value={rateText(baseline.winRate)}
                    subtext={resultSample(baseline)}
                  />
                  <StatCard
                    label="Your KDA"
                    value={kdaText(baseline.kda)}
                    subtext={`${sample(baseline.kdaGames, baseline.games)} with KDA`}
                  />
                </div>
                <Panel variant="tile" className="grid gap-2 p-4">
                  <h2 className="text-section font-semibold">Most played keystones</h2>
                  {analysis.runes
                    .filter((rune) => rune.kind === "Keystone")
                    .slice(0, 5)
                    .map((rune) => (
                      <SelectRow
                        key={rune.id}
                        onSelect={() => {
                          setPicked(rune.id);
                          setSearch("");
                          setTab("runes");
                        }}
                      >
                        <RuneIcon runeId={rune.id} path={runeData[rune.id]?.icon} size={30} />
                        <span className="flex-1 text-body font-semibold">
                          {runeName(runeData, rune.id)}
                        </span>
                        <span className="text-caption text-lol-text">
                          {formatGames(rune.games.length)}
                        </span>
                      </SelectRow>
                    ))}
                  {!analysis.runes.some((rune) => rune.kind === "Keystone") && (
                    <EmptyState text="No keystones were recorded in this scope." />
                  )}
                </Panel>
              </div>
            )}
            {tab === "runes" && (
              <DetailList
                listKey={listKey}
                rows={runes}
                empty="No recorded runes match this search."
                rowKey={(rune) => rune.id}
                selected={selected}
                render={(rune) => (
                  <SelectRow
                    selected={selected?.id === rune.id}
                    onSelect={() => setPicked(rune.id)}
                  >
                    <RuneIcon runeId={rune.id} path={runeData[rune.id]?.icon} size={32} />
                    <span className="min-w-32 flex-1">
                      <span className="block text-body font-semibold">
                        {runeName(runeData, rune.id)}
                      </span>
                      <span className="text-caption text-fg-subtle">{rune.kind}</span>
                    </span>
                    <span className="text-caption tabular-nums text-lol-text">
                      {formatGames(rune.games.length)}
                    </span>
                  </SelectRow>
                )}
                detail={
                  selected && (
                    <Panel variant="tile" className="grid gap-3 p-4">
                      <h2 className="flex items-center gap-2 text-section font-semibold">
                        <RuneIcon
                          runeId={selected.id}
                          path={runeData[selected.id]?.icon}
                          size={36}
                        />
                        {runeName(runeData, selected.id)}
                      </h2>
                      {runeData[selected.id]?.longDesc && (
                        <p className="text-body text-lol-text">
                          <RiotText markup={runeData[selected.id].longDesc} />
                        </p>
                      )}
                      <PerformanceDetails
                        games={selected.games}
                        baseline={baseline}
                        recorded={recorded}
                      />
                      <RuneContext
                        rune={selected}
                        data={runeData}
                        openSetup={(key) => {
                          setPickedSetup(key);
                          setSearch("");
                          setTab("setups");
                        }}
                      />
                    </Panel>
                  )
                }
              />
            )}
            {tab === "setups" && (
              <DetailList
                listKey={listKey}
                rows={setups}
                empty="No recorded setups match this search."
                rowKey={(row) => row.key}
                selected={selectedSetup}
                render={(row) => (
                  <SelectRow
                    selected={selectedSetup?.key === row.key}
                    onSelect={() => setPickedSetup(row.key)}
                  >
                    <span className="min-w-32 flex-1 text-body font-semibold">
                      {runeName(runeData, row.setup.runes[0])}
                    </span>
                    <SetupIcons setup={row.setup} data={runeData} />
                    <span className="text-caption text-lol-text">
                      {formatGames(row.games.length)}
                    </span>
                  </SelectRow>
                )}
                detail={
                  selectedSetup && (
                    <Panel variant="tile" className="grid gap-3 p-4">
                      <h2 className="text-section font-semibold">
                        {runeName(runeData, selectedSetup.setup.runes[0])} setup
                      </h2>
                      <SetupDetail setup={selectedSetup.setup} data={runeData} trees={trees} />
                      <PerformanceDetails
                        games={selectedSetup.games}
                        baseline={baseline}
                        recorded={recorded}
                      />
                    </Panel>
                  )
                }
              />
            )}
            {tab === "history" && (
              <History
                games={query ? data.filter((game) => matchesSetup(game.setup)) : data}
                data={runeData}
                trees={trees}
                listKey={listKey}
              />
            )}
          </>
        )
      )}
    </div>
  );
}
