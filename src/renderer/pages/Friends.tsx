import { useViewState } from "../hooks/useViewState";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { TeammateChampionStats, TeammateStats } from "../lib/types";
import { useScopedIpc } from "../hooks/useIpc";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useHistoryScopeQueue } from "../lib/historyScope";
import { formatNumber, formatTimeAgo } from "../lib/format";
import { QueueFilterChips } from "../components/QueueFilterChips";
import ChampionIcon from "../components/ChampionIcon";
import SummonerIcon from "../components/SummonerIcon";
import { FilterChip } from "../components/FilterChip";
import { EmptyState } from "../components/EmptyState";
import { Panel } from "../components/Panel";
import { Button } from "../components/ui/button";
import { SearchInput } from "../components/SearchInput";
import { UsersIcon } from "../components/icons";
import type { TeammateGroup } from "../../shared/groups";
import ScrollMore, { SCROLL_PAGE } from "../components/ScrollMore";

type Relation = "friends" | "enemies";
type Subject = "players" | "champions" | "groups";
type SortKey = "name" | "games" | "winRate" | "kda" | "lastPlayed";

// One line of the list, whether it stands for a player or for a champion
type Row = {
  id: string;
  name: string;
  to: string;
  icon: (size: number) => ReactNode;
  games: number;
  // From your side: games you won with a friend, or won against a foe
  wins: number;
  kda: number;
  lastPlayed?: number;
};

// The three rows on top of the current sort get a medal: gold, then plain
const PODIUM = [
  "border-lol-gold/70 bg-lol-gold/15 text-lol-gold-light",
  "border-lol-border text-lol-text-bright",
  "border-lol-border text-lol-text-bright",
];

const winRate = (row: Row) => (row.games > 0 ? (row.wins / row.games) * 100 : 0);

export default function Friends() {
  const scopedQueue = useHistoryScopeQueue();
  const championData = useChampionData();
  // The keys keep their old prefix, so remembered filters survive the update
  const [queue, setQueue] = useViewState<number | undefined>("friendsExp.queue", scopedQueue);
  const [relation, setRelation] = useViewState<Relation>("friendsExp.relation", "friends");
  const [subject, setSubject] = useViewState<Subject>("friendsExp.subject", "players");
  const [minGames, setMinGames] = useViewState("friendsExp.minGames", 0);
  const [search, setSearch] = useViewState("friendsExp.search", "");
  const [sort, setSort] = useViewState<{ key: SortKey; desc: boolean }>("friendsExp.sort", {
    key: "games",
    desc: true,
  });
  const [visible, setVisible] = useState(SCROLL_PAGE);

  const players = useScopedIpc<TeammateStats[]>(
    () => window.api.getTeammateStats(queue, relation),
    [queue, relation],
  );
  const champions = useScopedIpc<TeammateChampionStats[]>(
    () => window.api.getTeammateChampions(queue, relation),
    [queue, relation],
  );

  const groups = useScopedIpc<TeammateGroup[]>(() => window.api.getTeammateGroups(queue), [queue]);
  // Only your own side forms groups
  const shownSubject: Subject =
    relation === "enemies" && subject === "groups" ? "players" : subject;

  useEffect(() => {
    if (scopedQueue !== undefined) setQueue(scopedQueue);
  }, [scopedQueue, setQueue]);
  useEffect(() => setVisible(SCROLL_PAGE), [queue, relation, subject, minGames, search, sort]);

  const rows = useMemo<Row[]>(() => {
    const mine = (wins: number, games: number) => (relation === "enemies" ? games - wins : wins);
    if (shownSubject === "groups") {
      return (groups.data ?? []).map((g) => ({
        id: g.id,
        name: g.names.join(", "),
        // A group has no page of its own, so it opens the last game it played
        to: `/match/${g.lastGameId}`,
        icon: (size) => <UsersIcon width={size * 0.7} height={size * 0.7} />,
        games: g.games,
        wins: g.wins,
        kda: (g.kills + g.assists) / Math.max(g.deaths, 1),
        lastPlayed: g.lastPlayed,
      }));
    }
    if (shownSubject === "players") {
      return (players.data ?? []).map((p) => ({
        id: p.key,
        name: p.name,
        to: `/friends/${encodeURIComponent(p.key)}${relation === "enemies" ? "?relation=enemies" : ""}`,
        icon: (size) => <SummonerIcon iconId={p.profileIcon} size={size} />,
        games: p.games,
        wins: mine(p.wins, p.games),
        kda: (p.kills + p.assists) / Math.max(p.deaths, 1),
        lastPlayed: p.lastPlayed,
      }));
    }
    return (champions.data ?? []).map((c) => ({
      id: String(c.champion_id),
      name: getChampionName(championData, c.champion_id),
      to: `/champions/${c.champion_id}`,
      icon: (size) => <ChampionIcon championId={c.champion_id} size={size} />,
      games: c.games,
      wins: mine(c.wins, c.games),
      kda: c.kda,
    }));
  }, [shownSubject, relation, players.data, champions.data, groups.data, championData]);

  const shown = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const value = (r: Row) =>
      sort.key === "winRate" ? winRate(r) : sort.key === "name" ? 0 : (r[sort.key] ?? 0);
    return rows
      .filter((r) => r.games >= minGames && r.name.toLocaleLowerCase().includes(query))
      .sort((a, b) => {
        const diff = sort.key === "name" ? a.name.localeCompare(b.name) : value(a) - value(b);
        return (sort.desc ? -diff : diff) || b.games - a.games;
      });
  }, [rows, search, minGames, sort]);

  // Highlights ignore the filters, so they stay a stable summary of the relation
  const highlights = useMemo(() => {
    const regulars = rows.filter((r) => r.games >= 10);
    const best = (list: Row[], score: (r: Row) => number) =>
      list.reduce<Row | null>((a, b) => (!a || score(b) > score(a) ? b : a), null);
    const tied = (list: Row[], row: Row | null, score: (r: Row) => number) => {
      const others = row ? list.filter((r) => score(r) === score(row)).length - 1 : 0;
      return others > 0 ? ` · tied with ${formatNumber(others)} more` : "";
    };
    const friends = relation === "friends";
    const most = best(rows, (r) => r.games);
    const top = best(regulars, winRate);
    const bottom = best(regulars, (r) => -winRate(r));
    // One qualifier, or everyone level: there is no best and worst, only one shared result
    const flat = !!top && !!bottom && winRate(top) === winRate(bottom);
    const percent = (r: Row) => `${winRate(r).toFixed(1)}%`;
    return [
      {
        label: friends ? "Most played with" : "Most faced",
        row: most,
        value: (r: Row) => `${formatNumber(r.games)} games`,
        note: tied(rows, most, (r) => r.games),
        empty: "No games recorded",
      },
      {
        label: flat
          ? regulars.length === 1
            ? "Only one with 10+ games"
            : "Same win rate for all"
          : friends
            ? "Best duo"
            : "Easiest opponent",
        row: top,
        value: percent,
        note: tied(regulars, top, winRate),
        empty: "10 games needed",
      },
      {
        label: friends ? "Worst luck together" : "Your nemesis",
        row: flat ? null : bottom,
        value: percent,
        note: flat ? "" : tied(regulars, bottom, winRate),
        empty: flat ? "Needs two different win rates" : "10 games needed",
      },
    ];
  }, [rows, relation]);

  const { data, loading, error, refetch } = { players, champions, groups }[shownSubject];
  const failed = !loading && !!error;
  const columns =
    "grid grid-cols-[2.75rem_minmax(12rem,2fr)_4.5rem_6rem_minmax(10rem,1.5fr)_4.5rem_6rem] items-center gap-3 px-4";
  const header = (key: SortKey, label: string, align = "text-right") => (
    <button
      type="button"
      onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== "name" }))}
      className={`${align} text-label font-bold uppercase tracking-wider hover:text-lol-text-bright ${
        sort.key === key ? "text-fg-subtle" : "text-lol-text"
      }`}
    >
      {label}
      {sort.key === key && (sort.desc ? " ▾" : " ▴")}
    </button>
  );

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <Panel variant="featured">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-headline font-bold leading-none text-lol-text-bright">
              Friends & Foes
            </h1>
            <p className="mt-2 text-body text-lol-text">
              {relation === "friends"
                ? "People on your team and how you do together"
                : "People on the other team and how often you beat them"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <QueueFilterChips value={queue} onChange={setQueue} />
            {(["friends", "enemies"] as const).map((value) => (
              <FilterChip
                key={value}
                active={relation === value}
                onClick={() => setRelation(value)}
                className="h-9 px-5"
              >
                {value === "friends" ? "Friends" : "Foes"}
              </FilterChip>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          {highlights.map(({ label, row, value, note, empty }) => {
            const rate = row ? winRate(row) : 0;
            return (
              <Link
                key={label}
                to={row?.to ?? "#"}
                className="group flex min-w-0 flex-col gap-3 rounded-card border border-lol-crimson/30 bg-[linear-gradient(160deg,color-mix(in_srgb,var(--theme-crimson)_16%,var(--theme-card)),var(--theme-card))] p-4 transition-colors hover:border-lol-crimson/70"
              >
                <span className="text-label font-bold uppercase tracking-widest text-lol-crimson-bright">
                  {label}
                </span>
                <span className="flex items-center gap-4">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center">
                    {row?.icon(56)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-title font-bold text-lol-text-bright [overflow-wrap:anywhere]">
                      {row?.name ?? "—"}
                    </span>
                    <span className="block text-caption text-lol-text">
                      {row
                        ? `${row.wins}W ${row.games - row.wins}L${note}`
                        : !data
                          ? loading
                            ? "Loading…"
                            : "Not loaded"
                          : empty}
                    </span>
                  </span>
                  <span className="shrink-0 font-display text-headline font-bold tabular-nums text-lol-text-bright">
                    {row ? value(row) : "—"}
                  </span>
                </span>
                {row && (
                  <span className="h-1.5 overflow-hidden rounded-full bg-lol-loss/40">
                    <span className="block h-full bg-lol-win" style={{ width: `${rate}%` }} />
                  </span>
                )}
              </Link>
            );
          })}
        </div>

        <p className="mt-3 text-caption text-lol-text">
          The cards count the selected queue and {relation === "friends" ? "Friends" : "Foes"}.
          Search and Min games narrow only the list below.
        </p>
      </Panel>

      <Panel>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {(["players", "champions", "groups"] as const)
            .filter((value) => value !== "groups" || relation === "friends")
            .map((value) => (
              <FilterChip
                key={value}
                active={shownSubject === value}
                onClick={() => setSubject(value)}
              >
                {value}
              </FilterChip>
            ))}
          <span className="ml-3 text-label font-bold uppercase tracking-wider text-lol-text">
            Min games
          </span>
          {[0, 3, 10, 25].map((n) => (
            <FilterChip key={n} active={minGames === n} onClick={() => setMinGames(n)}>
              {n ? `${n}+` : "Any"}
            </FilterChip>
          ))}
          <span className="ml-auto text-caption text-lol-text">
            {formatNumber(shown.length)} {shownSubject}
          </span>
          <SearchInput
            className="w-56"
            placeholder={`Search ${shownSubject}`}
            aria-label={`Search ${shownSubject}`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className={`${columns} !pl-[17px] pb-2`}>
          <span className="text-right text-caption font-bold text-lol-text">#</span>
          {header(
            "name",
            { players: "Player", champions: "Champion", groups: "Group" }[shownSubject],
            "text-left",
          )}
          {header("games", "Games")}
          <span className="text-right text-label font-bold uppercase tracking-wider text-lol-text">
            Record
          </span>
          {header("winRate", "Win rate", "text-left")}
          {header("kda", "KDA")}
          {shownSubject !== "champions" ? header("lastPlayed", "Last played") : <span />}
        </div>

        {failed && (
          <div className="flex flex-wrap items-center justify-center gap-2 p-4 text-body text-lol-text">
            <p role="status">
              {data
                ? `Could not refresh ${shownSubject}. Showing last loaded results.`
                : `Could not load ${shownSubject}.`}
            </p>
            <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        )}

        {loading || shown.length === 0 ? (
          (loading || !failed || data) && (
            <EmptyState
              variant="roomy"
              text={
                loading
                  ? "Loading…"
                  : rows.length === 0
                    ? `No ${shownSubject} recorded for this selection.`
                    : "Nobody matches these filters."
              }
            />
          )
        ) : (
          <div className="flex flex-col gap-2">
            {shown.slice(0, visible).map((row, index) => {
              const rate = winRate(row);
              const win = rate >= 50;
              return (
                <Link
                  key={row.id}
                  to={row.to}
                  className={`${columns} rounded-card border py-2.5 transition-colors hover:border-lol-crimson/60 ${
                    win
                      ? "border-lol-win/30 bg-[linear-gradient(90deg,color-mix(in_srgb,var(--theme-win)_16%,var(--theme-card)),var(--theme-card)_50%)]"
                      : "border-lol-loss/30 bg-[linear-gradient(90deg,color-mix(in_srgb,var(--theme-loss)_16%,var(--theme-card)),var(--theme-card)_50%)]"
                  }`}
                >
                  <span
                    className={`mx-auto grid size-8 place-items-center rounded-tile border font-display text-caption font-bold tabular-nums ${PODIUM[index] ?? "border-transparent text-fg-subtle"}`}
                  >
                    {index + 1}
                  </span>
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="shrink-0">{row.icon(index < 3 ? 46 : 38)}</span>
                    <span className="text-title font-semibold text-lol-text-bright [overflow-wrap:anywhere]">
                      {row.name}
                    </span>
                  </span>
                  <span className="text-right text-body font-mono tabular-nums text-lol-text-bright">
                    {formatNumber(row.games)}
                  </span>
                  <span className="text-right text-caption font-mono tabular-nums">
                    <span className="text-lol-win">{row.wins}W</span>{" "}
                    <span className="text-lol-loss-text">{row.games - row.wins}L</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span
                      className={`w-14 font-display text-title font-bold tabular-nums ${win ? "text-lol-win" : "text-lol-loss-text"}`}
                    >
                      {rate.toFixed(1)}%
                    </span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-lol-loss/40">
                      <span className="block h-full bg-lol-win" style={{ width: `${rate}%` }} />
                    </span>
                  </span>
                  <span className="text-right text-body font-mono tabular-nums text-lol-text">
                    {row.kda.toFixed(2)}
                  </span>
                  <span className="text-right text-caption text-lol-text">
                    {row.lastPlayed ? formatTimeAgo(row.lastPlayed) : ""}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
        {!loading && shown.length > visible && (
          <ScrollMore onMore={() => setVisible((n) => n + SCROLL_PAGE)} />
        )}
      </Panel>
    </div>
  );
}
