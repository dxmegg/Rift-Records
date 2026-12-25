import { memo, useMemo, useState } from "react";
import { useNavigate, type NavigateFunction } from "react-router-dom";
import type { MasteryChampion } from "../../shared/api";
import type { SavedAccountData } from "../../shared/account-data";
import ChampionIcon from "../components/ChampionIcon";
import { ChampionCombobox } from "../components/ChampionCombobox";
import { EmptyState } from "../components/EmptyState";
import { Panel } from "../components/Panel";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useIpc, useScopedIpc } from "../hooks/useIpc";
import { useHistoryScopeQueue } from "../lib/historyScope";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { formatNumber, formatTimeAgo } from "../lib/format";
import { StatHeader } from "../components/StatHeader";
import { FilterChip } from "../components/FilterChip";
import { Button } from "../components/ui/button";
import { useViewState } from "../hooks/useViewState";
import type { ChampionStats } from "../../shared/api";
import { CHAMPION_SPLASH_URL } from "../lib/constants";

// Riot's mastery for every champion, from the data saved with each account (Database Manager
// refreshes it). All accounts: points are added up per champion and the highest level is shown.
function combine(accounts: SavedAccountData[]): MasteryChampion[] {
  const byChampion = new Map<number, MasteryChampion>();
  for (const account of accounts) {
    for (const entry of account.masteryFull ?? []) {
      const known = byChampion.get(entry.championId);
      byChampion.set(
        entry.championId,
        known
          ? {
              championId: entry.championId,
              points: known.points + entry.points,
              level: Math.max(known.level, entry.level),
            }
          : { ...entry },
      );
    }
  }
  return [...byChampion.values()].sort((a, b) => b.points - a.points);
}

const COLUMNS =
  "grid grid-cols-[40px_36px_minmax(120px,1fr)_56px_minmax(140px,2fr)_56px_96px_100px] items-center gap-3";

// Memoized: the page redraws when the saved data is read again, usually with nothing changed
const MasteryRow = memo(function MasteryRow({
  championId,
  name,
  level,
  points,
  share,
  rank,
  games,
  wins,
  navigate,
}: {
  championId: number;
  name: string;
  level: number;
  points: number;
  share: number;
  rank: number | undefined;
  // From the games saved on this computer; points are Riot's
  games: number | undefined;
  wins: number;
  navigate: NavigateFunction;
}) {
  return (
    <button
      type="button"
      onClick={() => navigate(`/champions/${championId}`)}
      className={`${COLUMNS} border-t border-lol-border/40 px-2 py-3.5 text-left transition-colors hover:bg-lavender/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender`}
    >
      <span className="text-body tabular-nums text-lol-text">{rank}</span>
      <ChampionIcon championId={championId} size={40} className="rounded-tile" />
      <span className="line-clamp-2 text-body font-semibold text-lol-text-bright">{name}</span>
      <span className="w-fit min-w-8 rounded-tile bg-white/[0.09] px-1.5 py-0.5 text-center text-caption font-semibold text-lol-text-bright">
        {level}
      </span>
      <span
        className="flex items-center gap-2"
        title={`${share.toFixed(1)}% of all mastery points`}
      >
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
          <span className="block h-full rounded-item bg-lavender" style={{ width: `${share}%` }} />
        </span>
        <span className="w-16 text-right text-caption tabular-nums text-lol-text">
          {share.toFixed(1)}%
        </span>
      </span>
      <span className="text-right text-body tabular-nums text-lol-text">{games ?? "—"}</span>
      <span className="text-right text-body tabular-nums text-lol-text">
        {games ? `${((wins / games) * 100).toFixed(0)}%` : "—"}
      </span>
      <span className="text-right text-title font-bold tracking-[-0.02em] tabular-nums text-lol-text-bright">
        {formatNumber(points)}
      </span>
    </button>
  );
});

export default function Masteries() {
  const navigate = useNavigate();
  const champData = useChampionData();
  const [account] = useActiveAccount();
  const [championFilter, setChampionFilter] = useState<number | null>(null);
  const { data, loading, error, refetch } = useIpc<SavedAccountData[]>(
    () => window.api.getAccountData(),
    [],
    false,
  );
  const scope = account === ALL_ACCOUNTS_SENTINEL ? "all" : account;
  const queue = useHistoryScopeQueue();
  const stats = useScopedIpc<ChampionStats[]>(
    () => window.api.getChampionStats(undefined, queue, scope, "full"),
    [scope, queue],
  );
  const played = new Map((stats.data ?? []).map((row) => [row.champion_id, row]));
  const [sort, setSort] = useViewState<"points" | "level" | "name">("masteries.sort", "points");
  const [layout, setLayout] = useViewState<"table" | "tiles">("masteries.layout", "table");

  const scoped = useMemo(
    () =>
      account === ALL_ACCOUNTS_SENTINEL
        ? (data ?? [])
        : (data ?? []).filter((saved) => saved.puuid === account),
    [data, account],
  );
  const withMastery = useMemo(() => scoped.filter((saved) => saved.masteryFull !== null), [scoped]);
  const rows = useMemo(() => combine(withMastery), [withMastery]);
  const rankOf = new Map(rows.map((row, i) => [row.championId, i + 1]));
  const total = rows.reduce((sum, row) => sum + row.points, 0);
  // rows come sorted by points, which also breaks ties here
  const sorted =
    sort === "points"
      ? rows
      : [...rows].sort((a, b) =>
          sort === "level"
            ? b.level - a.level || b.points - a.points
            : getChampionName(champData, a.championId).localeCompare(
                getChampionName(champData, b.championId),
              ),
        );
  const visible =
    championFilter === null ? sorted : sorted.filter((r) => r.championId === championFilter);
  const newest = Math.max(0, ...withMastery.map((saved) => saved.riotDataAt ?? 0));

  return (
    <div className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)]">
      <StatHeader
        artKey="Aatrox"
        title="Masteries"
        large
        aboveStats={
          rows.length > 0 ? (
            <div className="grid grid-cols-2 gap-[var(--theme-space-gap)] min-[75rem]:grid-cols-[1.5fr_1fr_1fr_1fr]">
              {rows.slice(0, 4).map((row) => {
                const key = champData[row.championId]?.key;
                return (
                  <button
                    key={row.championId}
                    type="button"
                    onClick={() => navigate(`/champions/${row.championId}`)}
                    className="on-art @container group relative flex h-[clamp(10rem,calc(var(--cw,1200px)*0.152),330px)] min-w-0 flex-col justify-end overflow-hidden rounded-inner border border-line bg-lol-card p-5 text-left outline-none focus-visible:ring-2 focus-visible:ring-lavender"
                  >
                    {key && (
                      <img
                        src={CHAMPION_SPLASH_URL(key)}
                        alt=""
                        decoding="async"
                        className="absolute inset-0 h-full w-full object-cover object-[60%_20%] transition-transform duration-300 group-hover:scale-105"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    )}
                    <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(0,0,0,0.92)_0%,rgba(0,0,0,0.6)_45%,transparent_75%)]" />
                    <span className="absolute left-4 top-4 rounded-item border border-line bg-black/55 px-3 py-1 text-caption font-semibold text-lol-text-bright backdrop-blur">
                      Level {row.level}
                    </span>
                    <span className="relative text-[min(20cqw,clamp(2rem,calc(var(--cw,1200px)*0.036),4rem))] font-bold leading-none tracking-[-0.045em] tabular-nums text-lol-text-bright">
                      {formatNumber(row.points)}
                    </span>
                    <span className="relative mt-2 text-[1.0625rem] font-semibold text-lol-text-bright">
                      {getChampionName(champData, row.championId)}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : undefined
        }
        stats={[
          { label: "Mastery points", value: rows.length > 0 ? formatNumber(total) : "—" },
          {
            label: "Champions with mastery",
            value: rows.length > 0 ? formatNumber(rows.length) : "—",
          },
          {
            label: "Level 10 and up",
            value: rows.length > 0 ? formatNumber(rows.filter((r) => r.level >= 10).length) : "—",
          },
          {
            label: "No saved game",
            value:
              rows.length > 0 && stats.data
                ? formatNumber(rows.filter((r) => !played.has(r.championId)).length)
                : "—",
            sub: queue === undefined ? "champions with mastery" : "in this mode",
          },
        ]}
      />
      <Panel variant="featured">
        {loading && !data && <EmptyState variant="roomy" text="Loading masteries..." />}
        {error && !data && (
          <>
            <EmptyState variant="roomy" text="Masteries could not be loaded." />
            <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </>
        )}
        {data && rows.length === 0 && (
          <EmptyState
            variant="roomy"
            text={
              scoped.length === 0
                ? "No saved account matches this selection."
                : "No mastery saved yet. Refresh account data in Tools › Accounts to fetch it from Riot."
            }
          />
        )}

        {rows.length > 0 && (
          <>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-section font-semibold tracking-[-0.044em] text-lol-text-bright">
                  All champions
                </h2>
                <p className="mt-1 text-caption text-lol-text">
                  {account === ALL_ACCOUNTS_SENTINEL
                    ? "All accounts combined: points are added up, the highest level is shown. "
                    : ""}
                  Riot data from {newest > 0 ? formatTimeAgo(newest) : "an unknown date"}.
                </p>
                {stats.error && (
                  <div className="mt-1 flex items-center gap-2 text-caption text-lol-text">
                    <span role="status">Games and win rates could not be loaded.</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void stats.refetch()}
                    >
                      Retry
                    </Button>
                  </div>
                )}
              </div>
              <div className="ml-auto flex items-center gap-1">
                {(["table", "tiles"] as const).map((key) => (
                  <FilterChip key={key} active={layout === key} onClick={() => setLayout(key)}>
                    {{ table: "Table", tiles: "Tiles" }[key]}
                  </FilterChip>
                ))}
                <span className="mx-2 h-5 w-px bg-line" />
                {(["points", "level", "name"] as const).map((key) => (
                  <FilterChip key={key} active={sort === key} onClick={() => setSort(key)}>
                    {{ points: "Points", level: "Level", name: "Name" }[key]}
                  </FilterChip>
                ))}
              </div>
              <div className="w-56 max-w-full">
                <ChampionCombobox
                  value={championFilter}
                  onChange={setChampionFilter}
                  placeholder="Champion"
                  showControls
                />
              </div>
            </div>
            {layout === "tiles" && (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2">
                {visible.map((row) => {
                  const own = played.get(row.championId);
                  return (
                    <button
                      key={row.championId}
                      type="button"
                      onClick={() => navigate(`/champions/${row.championId}`)}
                      className="flex min-w-0 flex-col items-center gap-1 rounded-tile border border-lol-border/40 p-3 text-center transition-colors hover:bg-lavender/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender"
                    >
                      <ChampionIcon
                        championId={row.championId}
                        size={64}
                        className="rounded-tile"
                      />
                      <span className="line-clamp-2 w-full grow text-body leading-tight font-semibold text-lol-text-bright">
                        {getChampionName(champData, row.championId)}
                      </span>
                      <span className="text-title font-bold tabular-nums text-lol-text-bright">
                        {formatNumber(row.points)}
                      </span>
                      <span className="text-caption text-lol-text">Level {row.level}</span>
                      <span className="text-caption tabular-nums text-lol-text">
                        {own
                          ? `${((own.wins / own.games) * 100).toFixed(0)}% · ${own.games} games`
                          : "—"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {layout === "table" && (
              <div data-surface="operate" className="flex flex-col">
                <div
                  className={`${COLUMNS} rounded-tile bg-white/[0.03] px-2 py-2.5 text-caption font-bold text-lol-text`}
                >
                  <span>#</span>
                  <span />
                  <span>Champion</span>
                  <span>Level</span>
                  <span>Share of points</span>
                  <span className="text-right">Games</span>
                  <span className="text-right">Win rate</span>
                  <span className="text-right">Points</span>
                </div>
                {visible.map((row) => (
                  <MasteryRow
                    key={row.championId}
                    championId={row.championId}
                    name={getChampionName(champData, row.championId)}
                    level={row.level}
                    points={row.points}
                    share={total > 0 ? (row.points / total) * 100 : 0}
                    rank={rankOf.get(row.championId)}
                    games={stats.data ? (played.get(row.championId)?.games ?? 0) : undefined}
                    wins={played.get(row.championId)?.wins ?? 0}
                    navigate={navigate}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}
