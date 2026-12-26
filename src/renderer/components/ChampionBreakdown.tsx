import { useViewState } from "../hooks/useViewState";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ItemDetail } from "../lib/types";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { formatDate, formatNumber, kdaRatio } from "../lib/format";
import ChampionIcon from "./ChampionIcon";
import { FilterChip } from "./FilterChip";
import { SearchInput } from "./SearchInput";
import WinRateBar from "./WinRateBar";
import { Title } from "./live/shared";

type ChampionSort = "games" | "winRate" | "name";
const CHAMPIONS_PAGE_SIZE = 15;
const SORTS: Array<{ key: ChampionSort; label: string }> = [
  { key: "games", label: "Games" },
  { key: "winRate", label: "Win rate" },
  { key: "name", label: "Name" },
];
function ChampionColumn({ label, value }: { label: string; value: string }) {
  return (
    <span className="hidden w-24 shrink-0 text-right md:block">
      <span className="block text-label font-bold text-fg-subtle">{label}</span>
      <span className="text-body font-semibold tabular-nums text-lol-text-bright">{value}</span>
    </span>
  );
}

// Searchable per-champion list of an item or augment detail page. An augment gets its share of games
// in place of win rates, which Riot forbids showing.
export function ChampionBreakdown({
  data,
  noun,
}: {
  data: Pick<ItemDetail, "champions">;
  noun: string;
}) {
  const champions = useChampionData();
  const [expandedChampion, setExpandedChampion] = useState<number | null>(null);
  const [championSearch, setChampionSearch] = useViewState("breakdown.search", "");
  const isAugment = noun === "augment";
  const [savedSort, setChampionSort] = useViewState<ChampionSort>("breakdown.sort", "games");
  // The item page may have left the sort on win rate
  const championSort = isAugment && savedSort === "winRate" ? "games" : savedSort;
  const [championSortDesc, setChampionSortDesc] = useViewState("breakdown.sortDesc", true);
  const [championPage, setChampionPage] = useState(1);
  const filteredChampions = useMemo(() => {
    const search = championSearch.trim().toLowerCase();
    const filtered = data.champions.filter((row) =>
      getChampionName(champions, row.champion_id).toLowerCase().includes(search),
    );
    filtered.sort((a, b) => {
      const aName = getChampionName(champions, a.champion_id);
      const bName = getChampionName(champions, b.champion_id);
      const aWinRate = a.games ? a.wins / a.games : 0;
      const bWinRate = b.games ? b.wins / b.games : 0;
      const result =
        championSort === "name"
          ? aName.localeCompare(bName)
          : championSort === "winRate"
            ? aWinRate - bWinRate
            : a.games - b.games;
      return (championSortDesc ? -1 : 1) * result || aName.localeCompare(bName);
    });
    return filtered;
  }, [championSearch, championSort, championSortDesc, champions, data]);

  const championPageCount = Math.max(1, Math.ceil(filteredChampions.length / CHAMPIONS_PAGE_SIZE));
  const currentChampionPage = Math.min(championPage, championPageCount);
  const championPageStart = (currentChampionPage - 1) * CHAMPIONS_PAGE_SIZE;
  const visibleChampions = filteredChampions.slice(
    championPageStart,
    championPageStart + CHAMPIONS_PAGE_SIZE,
  );

  useEffect(() => {
    setChampionPage(1);
  }, [championSearch, championSort, championSortDesc]);

  useEffect(() => {
    if (championPage > championPageCount) setChampionPage(championPageCount);
  }, [championPage, championPageCount]);

  return (
    <div className="app-tile min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Title>Champions</Title>
          <p className="-mt-3 text-caption text-lol-text">
            Champion performance in games with this {noun}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            className="w-52"
            placeholder="Search champions"
            value={championSearch}
            onChange={(event) => setChampionSearch(event.target.value)}
          />
          {SORTS.filter((s) => !isAugment || s.key !== "winRate").map(({ key, label }) => (
            <FilterChip
              key={key}
              active={championSort === key}
              onClick={() => {
                if (championSort === key) setChampionSortDesc((desc) => !desc);
                else {
                  setChampionSort(key);
                  setChampionSortDesc(key !== "name");
                }
              }}
            >
              {label}
              {championSort === key && (championSortDesc ? " ▾" : " ▴")}
            </FilterChip>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        {visibleChampions.length === 0 ? (
          <div className="p-8 text-center text-body text-lol-text">
            No champions match your search.
          </div>
        ) : (
          visibleChampions.map((row) => (
            <div key={row.champion_id}>
              <button
                type="button"
                onClick={() =>
                  setExpandedChampion((current) =>
                    current === row.champion_id ? null : row.champion_id,
                  )
                }
                aria-expanded={expandedChampion === row.champion_id}
                className={`flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left rounded-card border border-lol-border/50 bg-black/25 transition-colors hover:border-lol-border-hover hover:bg-white/[0.04]`}
              >
                <ChampionIcon
                  championId={row.champion_id}
                  size={42}
                  className="rounded-tile border border-lol-border"
                />
                <span className="min-w-0 flex-1 truncate text-body font-semibold text-lol-text-bright">
                  {getChampionName(champions, row.champion_id)}
                </span>
                <ChampionColumn
                  label={noun === "item" ? "Built" : "Taken"}
                  value={`${row.games} / ${row.championGames}`}
                />
                <ChampionColumn
                  label="KDA"
                  value={kdaRatio(
                    row.matches.reduce((n, m) => n + m.kills, 0),
                    row.matches.reduce((n, m) => n + m.deaths, 0),
                    row.matches.reduce((n, m) => n + m.assists, 0),
                  )}
                />
                <ChampionColumn
                  label="Avg damage"
                  value={formatNumber(
                    Math.round(row.matches.reduce((n, m) => n + m.damage, 0) / row.games),
                  )}
                />
                {isAugment ? (
                  <ChampionColumn
                    label="Pick rate"
                    value={`${((row.games / row.championGames) * 100).toFixed(0)}%`}
                  />
                ) : (
                  <>
                    <ChampionColumn
                      label="Without it"
                      value={
                        row.championGames > row.games
                          ? `${(((row.championWins - row.wins) / (row.championGames - row.games)) * 100).toFixed(0)}%`
                          : "—"
                      }
                    />
                    <div className="w-28 shrink-0">
                      <WinRateBar wins={row.wins} total={row.games} />
                    </div>
                  </>
                )}
              </button>
              {expandedChampion === row.champion_id && (
                <div className="mt-1 rounded-card bg-black/25 px-6 py-2">
                  {row.matches.length > 0 ? (
                    row.matches.map((match) => (
                      <Link
                        to={`/match/${match.game_id}`}
                        key={match.game_id}
                        className="flex items-center gap-3 border-b border-white/[0.04] py-2 text-caption text-lol-text last:border-0 hover:bg-white/[0.04]"
                      >
                        <span className={match.win ? "text-lol-win" : "text-lol-loss-text"}>
                          {match.win ? "WIN" : "LOSS"}
                        </span>
                        <span className="text-lol-text-bright">
                          {match.kills} / {match.deaths} / {match.assists}
                        </span>
                        <span>{Math.floor(match.game_duration / 60)}m</span>
                        <span className="ml-auto">{formatDate(match.game_creation)}</span>
                      </Link>
                    ))
                  ) : (
                    <div className="py-2 text-caption text-lol-text">No matching games found.</div>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
      {filteredChampions.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-caption text-lol-text">
          <span>
            Showing {championPageStart + 1}–
            {Math.min(championPageStart + CHAMPIONS_PAGE_SIZE, filteredChampions.length)} of{" "}
            {formatNumber(filteredChampions.length)} champions
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setChampionPage((page) => Math.max(1, page - 1))}
              disabled={currentChampionPage === 1}
              className="rounded-tile border border-lol-border px-3 py-1.5 font-semibold text-lol-text-bright transition-colors hover:border-lavender/40 hover:bg-white/[0.025] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Prev
            </button>
            <span className="font-mono tabular-nums">
              Page {currentChampionPage} of {championPageCount}
            </span>
            <button
              type="button"
              onClick={() => setChampionPage((page) => Math.min(championPageCount, page + 1))}
              disabled={currentChampionPage === championPageCount}
              className="rounded-tile border border-lol-border px-3 py-1.5 font-semibold text-lol-text-bright transition-colors hover:border-lavender/40 hover:bg-white/[0.025] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
