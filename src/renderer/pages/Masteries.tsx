import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { MasteryChampion } from "../../shared/api";
import type { SavedAccountData } from "../../shared/account-data";
import ChampionIcon from "../components/ChampionIcon";
import { ChampionCombobox } from "../components/ChampionCombobox";
import { EmptyState } from "../components/EmptyState";
import { Panel } from "../components/Panel";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { formatNumber, formatTimeAgo } from "../lib/format";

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

export default function Masteries() {
  const navigate = useNavigate();
  const champData = useChampionData();
  const [account] = useActiveAccount();
  const [championFilter, setChampionFilter] = useState<number | null>(null);
  const { data, loading, error } = useIpc<SavedAccountData[]>(
    () => window.api.getAccountData(),
    [],
    false,
  );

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
  const visible =
    championFilter === null ? rows : rows.filter((r) => r.championId === championFilter);
  const newest = Math.max(0, ...withMastery.map((saved) => saved.riotDataAt ?? 0));

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <Panel variant="featured">
        <h1 className="mb-1 font-display text-headline font-bold text-lol-text-bright">
          Masteries
          {rows.length > 0 && (
            <span className="ml-3 font-sans text-body font-normal text-lol-text">
              {rows.length} champions · {formatNumber(total)} points
            </span>
          )}
        </h1>
        {rows.length > 0 && (
          <p className="mb-4 text-caption text-lol-text">
            {account === ALL_ACCOUNTS_SENTINEL
              ? `All accounts combined: points are added up, the highest level is shown. `
              : ""}
            Riot data from {newest > 0 ? formatTimeAgo(newest) : "an unknown date"}.
          </p>
        )}

        {loading && !data && <EmptyState variant="roomy" text="Loading masteries..." />}
        {error && !data && <EmptyState variant="roomy" text="Masteries could not be loaded." />}
        {data && rows.length === 0 && (
          <EmptyState
            variant="roomy"
            text={
              scoped.length === 0
                ? "No saved account matches this selection."
                : "No mastery saved yet. Refresh account data in the Database Manager to fetch it from Riot."
            }
          />
        )}

        {rows.length > 0 && (
          <>
            <div className="mb-3">
              <ChampionCombobox
                value={championFilter}
                onChange={setChampionFilter}
                placeholder="Champion"
                showControls
              />
            </div>
            <div className="flex flex-col">
              <div className="grid grid-cols-[40px_44px_minmax(140px,1fr)_72px_minmax(160px,2fr)_110px] items-center gap-3 px-2 pb-2 text-label font-bold uppercase tracking-widest text-lol-text">
                <span>#</span>
                <span />
                <span>Champion</span>
                <span>Level</span>
                <span>Share of points</span>
                <span className="text-right">Points</span>
              </div>
              {visible.map((row) => {
                const rank = rankOf.get(row.championId);
                const share = total > 0 ? (row.points / total) * 100 : 0;
                return (
                  <button
                    key={row.championId}
                    type="button"
                    onClick={() => navigate(`/champions/${row.championId}`)}
                    className="grid grid-cols-[40px_44px_minmax(140px,1fr)_72px_minmax(160px,2fr)_110px] items-center gap-3 border-t border-lol-border/40 px-2 py-2 text-left transition-colors hover:bg-lol-crimson/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson"
                  >
                    <span className="font-mono text-body tabular-nums text-lol-text">{rank}</span>
                    <ChampionIcon championId={row.championId} size={38} className="rounded-tile" />
                    <span className="truncate font-display text-title font-semibold text-lol-text-bright">
                      {getChampionName(champData, row.championId)}
                    </span>
                    <span className="w-fit rounded-tile border border-lol-border px-2 py-0.5 font-display text-caption font-semibold text-lol-text-bright">
                      {row.level}
                    </span>
                    <span
                      className="flex items-center gap-2"
                      title={`${share.toFixed(1)}% of all mastery points`}
                    >
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                        <span
                          className="block h-full rounded-full bg-lol-crimson"
                          style={{ width: `${share}%` }}
                        />
                      </span>
                      <span className="w-12 text-right font-mono text-caption tabular-nums text-lol-text">
                        {share.toFixed(1)}%
                      </span>
                    </span>
                    <span className="text-right font-mono text-body font-medium tabular-nums text-lol-text-bright">
                      {formatNumber(row.points)}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
