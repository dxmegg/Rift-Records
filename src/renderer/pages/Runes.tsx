import { Fragment, useMemo, useState, type Key, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { HomeTimePeriod, RuneData, RuneTreeLayout } from "../../shared/api";
import { isAugmentQueue } from "../../shared/queues";
import { TIER_MIN_GAMES, tierPoints } from "../../shared/tiers";
import {
  analyzeRuneHistory,
  filterRuneHistoryPeriod,
  isCompleteRuneSetup,
  percent,
  runePerformance,
  runePicks,
  SHARD_SLOTS,
  storedRuneSelection,
  type RuneHistoryGame,
  type RuneHistorySetup,
} from "../../shared/rune-history";
import ChampionIcon from "../components/ChampionIcon";
import { EmptyState } from "../components/EmptyState";
import { FilterSelect } from "../components/FilterSelect";
import { FilterChip } from "../components/FilterChip";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { Panel } from "../components/Panel";
import PatchSelect from "../components/PatchSelect";
import { PeriodButtons } from "../components/PeriodButtons";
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
import {
  formatDate,
  formatFullDate,
  formatGames,
  formatKDA,
  formatPatch,
  kdaRatio,
} from "../lib/format";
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
const MIN_GAMES_OPTIONS = [0, 10, 25, 50].map((value) => ({
  value,
  label: value ? `${value}+` : "Any",
}));
const DETAIL_GRID = "grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(310px,38%)]";

const runeName = (data: RuneData, id?: number | null) =>
  id == null ? "Unknown rune" : (data[id]?.name ?? `Rune ${id}`);
const rateText = (rate: number | null) => (rate === null ? "—" : `${rate.toFixed(2)}%`);
const kdaText = (kda: Performance["kda"]) =>
  typeof kda === "number" ? kda.toFixed(2) : (kda ?? "—");
const winRateDelta = (rate: number | null, baseline: number | null) =>
  rate === null || baseline === null ? null : rate - baseline;
const deltaText = (delta: number | null) =>
  delta === null ? "—" : `${delta > 0 ? "+" : ""}${delta.toFixed(2)} pp`;
const sample = (n: number, total: number) => `${n.toLocaleString()} of ${formatGames(total)}`;
const resultSample = (stats: Performance) =>
  stats.results
    ? `${stats.wins.toLocaleString()} wins · ${sample(stats.results, stats.games)} with results`
    : "Results unavailable";

function PerformanceDetails({
  games,
  baseline,
  recorded,
  coverageLabel = "with rune data",
}: {
  games: RuneHistoryGame[];
  baseline: Performance;
  recorded: number;
  coverageLabel?: string;
}) {
  const stats = runePerformance(games);
  const delta = winRateDelta(stats.winRate, baseline.winRate);
  return (
    <dl className="grid gap-3 border-t border-line pt-3 text-caption tabular-nums sm:grid-cols-2">
      <div>
        <dt className="text-fg-subtle">Pick rate</dt>
        <dd className="text-body font-semibold">{rateText(percent(games.length, recorded))}</dd>
        <dd className="text-lol-text">
          {sample(games.length, recorded)} {coverageLabel}
        </dd>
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
          {delta !== null && ` · ${deltaText(delta)}`}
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

const RANK_COLUMNS = [
  { key: "name", label: "Pick" },
  { key: "games", label: "Games" },
  { key: "pickRate", label: "Pick rate" },
  { key: "winRate", label: "Win rate" },
  { key: "delta", label: "vs. your WR" },
  { key: "kda", label: "KDA" },
] as const;

type RankColumn = (typeof RANK_COLUMNS)[number]["key"];
type RankRow = {
  key: Key;
  name: string;
  games: RuneHistoryGame[];
  eligibleGames: number;
};

function RuneRankTable<R extends RankRow>({
  sort,
  descending,
  onSort,
  title,
  rows,
  baseline,
  selected,
  onSelect,
  renderPick,
  detail,
}: {
  sort: RankColumn;
  descending: boolean;
  onSort: (sort: RankColumn) => void;
  title: string;
  rows: R[];
  baseline: Performance;
  selected?: R;
  onSelect: (row: R) => void;
  renderPick: (row: R) => ReactNode;
  detail: ReactNode;
}) {
  const [page, setPage] = useState<number | null>(null);
  const ranked = rows
    .map((row) => {
      const stats = runePerformance(row.games);
      return {
        row,
        stats,
        name: row.name,
        games: stats.games,
        pickRate: percent(stats.games, row.eligibleGames),
        winRate: stats.winRate,
        delta: winRateDelta(stats.winRate, baseline.winRate),
        kda: stats.kda === "Perfect" ? Infinity : stats.kda,
      };
    })
    .sort((a, b) => {
      const x = a[sort];
      const y = b[sort];
      if ((x == null) !== (y == null)) return Number(x == null) - Number(y == null);
      const order =
        typeof x === "string"
          ? x.localeCompare(String(y))
          : x === y || x == null
            ? 0
            : x - Number(y);
      return (descending ? -order : order) || b.games - a.games || a.name.localeCompare(b.name);
    });
  const last = Math.max(0, Math.ceil(ranked.length / LIST_SIZE) - 1);
  const selectedIndex = ranked.findIndex(({ row }) => row === selected);
  const current = Math.min(page ?? Math.floor(Math.max(0, selectedIndex) / LIST_SIZE), last);

  return (
    <section className="grid min-w-0 gap-3">
      <h2 className="text-section font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <EmptyState text="No recorded picks match these filters." />
      ) : (
        <div className="min-w-0 overflow-x-auto rounded-panel border border-line bg-lol-card">
          <table aria-label={title} className="w-full text-body tabular-nums">
            <thead>
              <tr className="border-b border-line text-caption text-lol-text">
                {RANK_COLUMNS.map(({ key, label }) => (
                  <th
                    key={key}
                    scope="col"
                    aria-sort={sort === key ? (descending ? "descending" : "ascending") : undefined}
                    className={key === "name" ? "text-left" : "text-right"}
                  >
                    <button
                      type="button"
                      className="w-full whitespace-nowrap px-3 py-2 font-semibold [text-align:inherit] hover:text-lol-text-bright focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lavender"
                      onClick={() => {
                        onSort(key);
                        setPage(0);
                      }}
                    >
                      {label}
                      {sort === key && <span aria-hidden="true">{descending ? " ▼" : " ▲"}</span>}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ranked.slice(current * LIST_SIZE, (current + 1) * LIST_SIZE).map((entry) => (
                <tr
                  key={entry.row.key}
                  className={`border-b border-line last:border-b-0 hover:bg-card-active ${entry.row === selected ? "bg-card-active" : ""}`}
                >
                  <th scope="row" className="p-0 text-left font-semibold">
                    <button
                      type="button"
                      aria-pressed={entry.row === selected}
                      className="flex w-full flex-wrap items-center gap-2 px-3 py-2.5 text-left focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lavender"
                      onClick={() => onSelect(entry.row)}
                    >
                      {renderPick(entry.row)}
                    </button>
                  </th>
                  <td className="px-3 text-right">{entry.games.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    {rateText(entry.pickRate)}
                    <small className="block text-caption text-lol-text">
                      {sample(entry.games, entry.row.eligibleGames)}
                    </small>
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    {rateText(entry.winRate)}
                    <small className="block text-caption text-lol-text">
                      {entry.stats.results > 0 ? formatGames(entry.stats.results) : "—"}
                    </small>
                  </td>
                  <td className="px-3 text-right whitespace-nowrap">{deltaText(entry.delta)}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    {kdaText(entry.stats.kda)}
                    <small className="block text-caption text-lol-text">
                      {entry.stats.kdaGames > 0 ? formatGames(entry.stats.kdaGames) : "—"}
                    </small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {last > 0 && <Pagination current={current} last={last} setPage={setPage} />}
      {selected && detail}
    </section>
  );
}

function Pagination({
  current,
  last,
  setPage,
}: {
  current: number;
  last: number;
  setPage: (page: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1">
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
  );
}

function ShardSlots({ shards, data }: { shards: RuneHistorySetup["shards"]; data: RuneData }) {
  return (
    <span className="flex flex-wrap gap-2">
      {SHARD_SLOTS.map((label, index) => {
        const id = shards[index];
        const name = id == null ? "Not recorded" : runeName(data, id);
        return (
          <span key={label} className="grid content-start gap-1" title={`${label}: ${name}`}>
            <span className="text-caption font-normal text-lol-text">{label}</span>
            <span className="sr-only">{name}</span>
            {id == null ? (
              <span aria-hidden="true" className="text-caption text-lol-text">
                —
              </span>
            ) : (
              <RuneIcon runeId={id} path={data[id]?.icon} size={20} />
            )}
          </span>
        );
      })}
    </span>
  );
}

function SetupPreview({ setup, data }: { setup: RuneHistorySetup; data: RuneData }) {
  const { primaryPerks, secondaryPerks } = storedRuneSelection(setup);
  const groups = [
    { label: "Primary", style: setup.primaryStyle, ids: primaryPerks },
    { label: "Secondary", style: setup.secondaryStyle, ids: secondaryPerks },
  ];
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
      {groups.map(({ label, style, ids }) => (
        <span key={label} className="grid content-start gap-1">
          <span className="text-caption font-normal text-lol-text">
            {label}
            {style !== null && ` · ${runeName(data, style)}`}
          </span>
          <span className="flex gap-1">
            {ids.length ? (
              ids.map((id, index) => (
                <span key={`${index}-${id}`} title={runeName(data, id)}>
                  <RuneIcon runeId={id} path={data[id]?.icon} size={20} />
                  <span className="sr-only">{runeName(data, id)}</span>
                </span>
              ))
            ) : (
              <span className="text-caption text-lol-text">—</span>
            )}
          </span>
        </span>
      ))}
      <ShardSlots shards={setup.shards} data={data} />
    </span>
  );
}

function SetupIcons({ setup, data }: { setup: RuneHistorySetup; data: RuneData }) {
  const { keystone, primaryPerks, secondaryPerks } = storedRuneSelection(setup);
  const perks = new Set([keystone, ...primaryPerks, ...secondaryPerks]);
  const ids = [...perks].filter((id) => id !== undefined);
  return ids.length > 0 ? (
    <span className="inline-flex max-w-full flex-wrap gap-1">
      {ids.map((id, slot) => (
        <span key={`${slot}-${id}`} title={runeName(data, id)}>
          <RuneIcon runeId={id} path={data[id]?.icon} size={22} />
        </span>
      ))}
    </span>
  ) : (
    <span className="text-caption text-fg-subtle">Tree runes unavailable</span>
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
      <FullTreeContents
        setup={{ ...picked, statShardIds: [] }}
        data={data}
        treeData={trees}
        showUnknown
      />
      <div className="grid gap-1">
        <h4 className="text-caption font-semibold">Stat shards</h4>
        <ShardSlots shards={setup.shards} data={data} />
      </div>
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
      {last > 0 && <Pagination current={current} last={last} setPage={setPage} />}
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
  const { setup, treePair, companions, mostPlayed } = useMemo(() => {
    const analysis = analyzeRuneHistory(rune.games);
    const byChampion = new Map<number, RuneHistoryGame[]>();
    const treePairs = new Map<string, { primary: number; secondary: number; games: number }>();
    for (const game of rune.games) {
      const { primaryStyle: primary, secondaryStyle: secondary } = game.setup;
      if (primary !== null && secondary !== null) {
        const key = `${primary}:${secondary}`;
        const pair = treePairs.get(key) ?? { primary, secondary, games: 0 };
        pair.games++;
        treePairs.set(key, pair);
      }
      if (game.championId == null) continue;
      const games = byChampion.get(game.championId) ?? [];
      games.push(game);
      byChampion.set(game.championId, games);
    }
    return {
      setup: analysis.setups[0],
      treePair: [...treePairs.values()].sort((a, b) => b.games - a.games)[0],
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
      {treePair && (
        <p className="text-caption">
          Most common trees: {runeName(data, treePair.primary)} /{" "}
          {runeName(data, treePair.secondary)} · {formatGames(treePair.games)}
        </p>
      )}
      {setup && (
        <div className="grid gap-1 border-t border-line pt-3">
          <h3 className="text-body font-semibold">Most common setup</h3>
          <SelectRow onSelect={() => openSetup(setup.key)}>
            <SetupPreview setup={setup.setup} data={data} />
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
      <div className="grid gap-2 border-t border-line pt-3">
        <h3 className="text-body font-semibold">Recent matches</h3>
        {rune.games.slice(0, 5).map((game) => (
          <Link
            key={participantKey(game)}
            to={`/match/${game.gameId}`}
            state={{ account: game.account }}
            className="flex flex-wrap justify-between gap-2 rounded text-caption hover:text-accent focus-visible:ring-2 focus-visible:ring-lavender"
          >
            <span>
              {game.championId == null
                ? "Unknown champion"
                : getChampionName(champions, game.championId)}
            </span>
            <span>{game.playedAt === null ? "Date unavailable" : formatDate(game.playedAt)}</span>
          </Link>
        ))}
      </div>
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
              <span className="text-lol-text">
                {rateText(runePerformance(games).winRate)} · {resultSample(runePerformance(games))}
              </span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

const participantKey = (game: RuneHistoryGame) => JSON.stringify([game.gameId, game.account]);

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
  const [picked, setPicked] = useState<string | null>(null);
  const match = games.find((game) => participantKey(game) === picked) ?? games[0];
  return (
    <DetailList
      listKey={listKey}
      rows={games}
      empty="No matches fit this search."
      rowKey={participantKey}
      selected={match}
      render={(game) => (
        <SelectRow selected={match === game} onSelect={() => setPicked(participantKey(game))}>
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
                {queueLabel(match.queue)} ·{" "}
                {match.patch ? formatPatch(match.patch) : "Patch unavailable"}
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
  const treeCatalog = Object.keys(trees).map((id) => trees[Number(id)]);
  const champions = useChampionData();
  const [champion, setChampion] = useViewState<number | undefined>("runes.champion", undefined);
  const [primary, setPrimary] = useViewState<number | undefined>("runes.primary", undefined);
  const [secondary, setSecondary] = useViewState<number | undefined>("runes.secondary", undefined);
  const [sort, setSort] = useViewState<RankColumn>("runes.sort", "games");
  const [descending, setDescending] = useViewState("runes.descending", true);
  const [patch, setPatch] = useViewState<string | undefined>("runes.patch", undefined);
  const [queue, setQueue] = useViewState<number | undefined>("runes.queue", undefined);
  const [search, setSearch] = useViewState("runes.search", "");
  const [tab, setTab] = useViewState<RuneTab>("runes.tab", "overview");
  const [timePeriod, setTimePeriod] = useViewState<HomeTimePeriod>("runes.timePeriod", "full");
  const [minGames, setMinGames] = useViewState("runes.minGames", 0);
  const [picked, setPicked] = useViewState<number | string | null>("runes.keystone", null);
  const [pickedSetup, setPickedSetup] = useViewState<string | null>("runes.setup", null);
  const scopedQueue = useScopedQueue(queue);
  const [activeAccount] = useActiveAccount();
  const account = activeAccount === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccount;
  const { data, loading, error, refetch } = useScopedIpc(
    () => window.api.getRuneHistory(scopedQueue, patch, account),
    [scopedQueue, patch, account],
    true,
    { resource: "rune-history", keepPreviousData: false },
  );
  const periodGames = useMemo(
    () => filterRuneHistoryPeriod(data ?? EMPTY_GAMES, timePeriod, Date.now()),
    [data, timePeriod],
  );
  const scopedGames = useMemo(
    () =>
      periodGames.filter(
        (game) =>
          (champion === undefined || game.championId === champion) &&
          (primary === undefined || game.setup.primaryStyle === primary) &&
          (secondary === undefined || game.setup.secondaryStyle === secondary),
      ),
    [periodGames, champion, primary, secondary],
  );
  const championOptions = [
    ...new Set(periodGames.flatMap(({ championId }) => (championId === null ? [] : [championId]))),
  ]
    .map((value) => ({ value, label: getChampionName(champions, value) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  if (champion !== undefined && !championOptions.some(({ value }) => value === champion)) {
    championOptions.unshift({ value: champion, label: getChampionName(champions, champion) });
  }
  const treeOptions = treeCatalog.map(({ id, name }) => ({ value: id, label: name }));
  const selectSort = (column: RankColumn) => {
    setDescending(sort === column ? !descending : column !== "name");
    setSort(column);
  };
  const reset = () => {
    setQueue(undefined);
    setPatch(undefined);
    setChampion(undefined);
    setPrimary(undefined);
    setSecondary(undefined);
    setTimePeriod("full");
    setSearch("");
    setMinGames(0);
    setSort("games");
    setDescending(true);
    setPicked(null);
    setPickedSetup(null);
  };
  const analysis: Analysis = useMemo(() => analyzeRuneHistory(scopedGames), [scopedGames]);
  const { baseline, recorded } = analysis;
  const bestKeystone =
    tab === "overview"
      ? analysis.runes
          .filter(({ kind }) => kind === "Keystone")
          .map(({ id, games }) => ({ id, stats: runePerformance(games) }))
          .filter(({ stats }) => stats.results >= 10)
          .sort((a, b) => (b.stats.winRate ?? 0) - (a.stats.winRate ?? 0))[0]
      : undefined;
  const query = search.trim().toLowerCase();
  const listKey = JSON.stringify([
    scopedQueue,
    patch,
    account,
    timePeriod,
    champion,
    primary,
    secondary,
    query,
  ]);
  const matchesRune = (id: number) =>
    String(id) === query || runeName(runeData, id).toLowerCase().includes(query);
  const matchesSetup = (setup: RuneHistorySetup) =>
    !query ||
    [...runePicks(setup).keys(), setup.primaryStyle, setup.secondaryStyle].some(
      (id) => id !== null && matchesRune(id),
    );
  const runes =
    tab === "runes"
      ? [
          ...analysis.runes.map((rune) => ({
            ...rune,
            key: rune.id,
            slot:
              treeCatalog.find((tree) => tree.slots.some((slot) => slot.includes(rune.id)))?.name ??
              null,
          })),
          ...analysis.shards,
        ]
          .filter((rune) => rune.games.length >= minGames && (!query || matchesRune(rune.id)))
          .map((rune) => ({ ...rune, name: runeName(runeData, rune.id) }))
      : [];
  const completeSetups = analysis.setups.filter(({ setup }) => isCompleteRuneSetup(setup));
  const completeGames = completeSetups.reduce((total, row) => total + row.games.length, 0);
  const setups =
    tab === "setups"
      ? analysis.setups
          .filter((row) => row.games.length >= minGames && matchesSetup(row.setup))
          .map((row) => ({
            ...row,
            name: runeName(runeData, row.setup.runes[0]),
            complete: isCompleteRuneSetup(row.setup),
            eligibleGames: isCompleteRuneSetup(row.setup)
              ? completeGames
              : recorded - completeGames,
          }))
      : [];
  const selected = runes.find((rune) => rune.key === picked);
  const selectedSetup = setups.find((row) => row.key === pickedSetup);

  return (
    <div className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)]">
      <PageHeader
        plainSubtitle
        artKey="Ryze"
        title="Runes"
        subtitle="Rune picks and results from your saved matches"
      />
      <Panel variant="tile" className="flex flex-wrap items-center gap-2 p-3">
        <QueueSelect value={queue} onChange={setQueue} filter={(id) => !isAugmentQueue(id)} />
        <PatchSelect value={patch} onChange={setPatch} />
        <PeriodButtons value={timePeriod} onChange={setTimePeriod} />
        <FilterSelect
          value={champion}
          onChange={setChampion}
          options={championOptions}
          placeholder="All champions"
        />
        <FilterSelect
          value={primary}
          onChange={setPrimary}
          options={treeOptions}
          placeholder="Primary tree"
        />
        <FilterSelect
          value={secondary}
          onChange={setSecondary}
          options={treeOptions}
          placeholder="Secondary tree"
        />
        {tab !== "overview" && (
          <SearchInput
            className="w-full sm:w-56"
            placeholder="Search runes"
            aria-label="Search runes"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        )}
        {(tab === "runes" || tab === "setups") && (
          <>
            <span className="text-caption">Min games</span>
            <SegmentedControl
              label="Min games"
              value={minGames}
              onChange={(value) => setMinGames(value ?? 0)}
              options={MIN_GAMES_OPTIONS}
            />
            <FilterSelect
              value={sort}
              onChange={(value) => {
                if (value !== undefined) selectSort(value);
              }}
              options={RANK_COLUMNS.map(({ key, label }) => ({
                value: key,
                label: `Sort: ${label}`,
              }))}
              allowClear={false}
              placeholder="Sort"
            />
            <FilterChip onClick={() => setDescending(!descending)}>
              {descending ? "Descending" : "Ascending"}
            </FilterChip>
          </>
        )}
        <FilterChip onClick={reset}>Reset filters</FilterChip>
      </Panel>
      <SegmentedControl
        value={tab}
        onChange={(value) => setTab(value ?? "overview")}
        options={TABS}
        label="Runes views"
      />
      {error && <ReadError text="Your rune history could not be loaded." onRetry={refetch} />}
      {loading ? (
        <LoadingSkeleton layout="cards" />
      ) : data && scopedGames.length === 0 ? (
        <EmptyState text="No saved matches in this rune scope." variant="roomy" />
      ) : (
        data && (
          <>
            {(tab === "runes" || tab === "setups") && (
              <p className="text-caption text-lol-text">
                Your win rate in scope: {rateText(baseline.winRate)} · {resultSample(baseline)}
              </p>
            )}
            {tab === "overview" && (
              <div className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <StatCard label="Player games in scope" value={baseline.games.toLocaleString()} />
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
                    label="Best keystone WR"
                    value={rateText(bestKeystone?.stats.winRate ?? null)}
                    subtext={
                      bestKeystone
                        ? `${runeName(runeData, bestKeystone.id)} · ${resultSample(bestKeystone.stats)}`
                        : "Requires 10 recorded results"
                    }
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                  {treeCatalog.map((tree) => {
                    const primaryGames = scopedGames.filter(
                      ({ setup }) => setup.primaryStyle === tree.id,
                    );
                    const secondaryGames = scopedGames.filter(
                      ({ setup }) => setup.secondaryStyle === tree.id,
                    );
                    const stats = runePerformance(
                      scopedGames.filter(
                        ({ setup }) =>
                          setup.primaryStyle === tree.id || setup.secondaryStyle === tree.id,
                      ),
                    );
                    const keystone = analysis.runes.find(
                      ({ id, kind }) => kind === "Keystone" && tree.slots[0]?.includes(id),
                    );
                    return (
                      <Panel
                        key={tree.id}
                        variant="tile"
                        className="grid min-w-0 content-start gap-2 p-3"
                      >
                        <SelectRow
                          onSelect={() => {
                            setPrimary(tree.id);
                            setSecondary(undefined);
                            setTab("runes");
                          }}
                        >
                          <RuneIcon runeId={tree.id} path={tree.icon} size={26} />
                          <span className="font-semibold">{tree.name}</span>
                        </SelectRow>
                        <p className="text-caption">
                          Primary {primaryGames.length} · Secondary {secondaryGames.length}
                        </p>
                        <p className="text-caption">
                          WR {rateText(stats.winRate)} · {resultSample(stats)}
                        </p>
                        {keystone && (
                          <p className="text-caption">
                            Most played: {runeName(runeData, keystone.id)}
                          </p>
                        )}
                      </Panel>
                    );
                  })}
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
                          if (rune.games.length < minGames) setMinGames(0);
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
            {tab === "runes" && treeOptions.length > 0 && (
              <Panel variant="tile" className="grid gap-3 p-3">
                <h2 className="text-section font-semibold">Rune trees</h2>
                <div className="flex flex-wrap gap-2">
                  {treeOptions.map(({ value, label }) => (
                    <FilterChip
                      key={value}
                      active={primary === value}
                      onClick={() => {
                        setPrimary(primary === value ? undefined : value);
                        setSearch("");
                      }}
                    >
                      {label}
                    </FilterChip>
                  ))}
                </div>
                {[
                  [primary, "Primary"],
                  [secondary, "Secondary"],
                ].map(([id, label]) => {
                  const tree = typeof id === "number" ? trees[id] : undefined;
                  return (
                    tree && (
                      <div key={label} className="grid gap-2">
                        <h3 className="text-caption font-semibold">
                          {label} · {tree.name}
                        </h3>
                        {tree.slots.slice(label === "Secondary" ? 1 : 0).map((slot) => (
                          <div key={slot.join(",")} className="flex flex-wrap gap-2">
                            {slot.map((rune) => (
                              <FilterChip
                                key={rune}
                                active={query === String(rune)}
                                onClick={() => {
                                  setSearch(query === String(rune) ? "" : String(rune));
                                  setPicked(rune);
                                }}
                              >
                                <RuneIcon runeId={rune} path={runeData[rune]?.icon} size={22} />
                                {runeName(runeData, rune)}
                              </FilterChip>
                            ))}
                          </div>
                        ))}
                      </div>
                    )
                  );
                })}
              </Panel>
            )}
            {tab === "runes" &&
              (
                [
                  ["Keystones", "Keystone"],
                  ["Rune slots", "Perk"],
                  ["Stat shards", "Shard"],
                ] as const
              ).map(([title, kind]) => (
                <RuneRankTable
                  key={JSON.stringify([listKey, minGames, kind, sort, descending])}
                  sort={sort}
                  descending={descending}
                  onSort={selectSort}
                  title={title}
                  rows={runes.filter((rune) => rune.kind === kind)}
                  baseline={baseline}
                  selected={selected?.kind === kind ? selected : undefined}
                  onSelect={(rune) => setPicked(rune.key)}
                  renderPick={(rune) => (
                    <>
                      <RuneIcon runeId={rune.id} path={runeData[rune.id]?.icon} size={28} />
                      <span>
                        {rune.name}
                        {rune.slot && (
                          <span className="block text-caption font-normal text-lol-text">
                            {rune.slot}
                          </span>
                        )}
                      </span>
                    </>
                  )}
                  detail={
                    selected && (
                      <Panel variant="tile" className="grid gap-3 p-4">
                        <h3 className="text-section font-semibold">
                          {selected.name}
                          {selected.slot && ` · ${selected.slot}`}
                        </h3>
                        {runeData[selected.id]?.longDesc && (
                          <p className="text-body text-lol-text">
                            <RiotText markup={runeData[selected.id].longDesc} />
                          </p>
                        )}
                        <PerformanceDetails
                          games={selected.games}
                          baseline={baseline}
                          recorded={selected.eligibleGames}
                          coverageLabel={
                            selected.kind === "Shard"
                              ? `with ${selected.slot} recorded`
                              : "with an eligible rune slot recorded"
                          }
                        />
                        <RuneContext
                          rune={selected}
                          data={runeData}
                          openSetup={(key) => {
                            setPickedSetup(key);
                            setSearch("");
                            const setup = analysis.setups.find((row) => row.key === key);
                            if (setup && setup.games.length < minGames) setMinGames(0);
                            setTab("setups");
                          }}
                        />
                      </Panel>
                    )
                  }
                />
              ))}
            {tab === "setups" &&
              [true, false].map((complete) => (
                <RuneRankTable
                  key={JSON.stringify([listKey, minGames, complete, sort, descending])}
                  sort={sort}
                  descending={descending}
                  onSort={selectSort}
                  title={complete ? "Complete setups" : "Incomplete setups"}
                  rows={setups.filter((row) => row.complete === complete)}
                  baseline={baseline}
                  selected={selectedSetup?.complete === complete ? selectedSetup : undefined}
                  onSelect={(row) => setPickedSetup(row.key)}
                  renderPick={(row) => (
                    <>
                      <span className="flex min-w-32 items-center gap-2">
                        <RuneIcon
                          runeId={row.setup.runes[0] ?? undefined}
                          path={runeData[row.setup.runes[0] ?? 0]?.icon}
                          size={28}
                        />
                        {row.name}
                      </span>
                      <SetupPreview setup={row.setup} data={runeData} />
                    </>
                  )}
                  detail={
                    selectedSetup && (
                      <Panel variant="tile" className="grid gap-3 p-4">
                        <h3 className="text-section font-semibold">{selectedSetup.name} setup</h3>
                        <SetupDetail setup={selectedSetup.setup} data={runeData} trees={trees} />
                        <PerformanceDetails
                          games={selectedSetup.games}
                          baseline={baseline}
                          recorded={selectedSetup.eligibleGames}
                          coverageLabel={
                            complete ? "with complete setups" : "with incomplete setups"
                          }
                        />
                      </Panel>
                    )
                  }
                />
              ))}
            {tab === "history" && (
              <History
                games={query ? scopedGames.filter((game) => matchesSetup(game.setup)) : scopedGames}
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
