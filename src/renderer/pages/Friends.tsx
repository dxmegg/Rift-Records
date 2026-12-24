import { recentTeammates } from "../lib/matchSessions";

import { rateColor, rateTier } from "../components/TrendRate";
import { QualityValue } from "../components/QualityValue";
import { qualityMode } from "../../shared/queues";
import { useViewState } from "../hooks/useViewState";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { TeammateChampionStats, TeammateStats } from "../lib/types";
import { useScopedIpc } from "../hooks/useIpc";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useScopedQueue } from "../lib/historyScope";
import { formatDate, formatNumber, formatTimeAgo } from "../lib/format";
import { QueueFilterChips } from "../components/QueueFilterChips";
import { PeriodButtons } from "../components/PeriodButtons";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import type { HomeTimePeriod } from "../../shared/api";
import ChampionIcon from "../components/ChampionIcon";
import SummonerIcon from "../components/SummonerIcon";
import { FilterChip } from "../components/FilterChip";
import { EmptyState } from "../components/EmptyState";
import { Button } from "../components/ui/button";
import { SearchInput } from "../components/SearchInput";
import { UsersIcon } from "../components/icons";
import type { TeammateGroup } from "../../shared/groups";
import ScrollMore, { SCROLL_PAGE } from "../components/ScrollMore";
import { PageHeader } from "../components/SplashHero";
import { CHAMPION_SPLASH_URL } from "../lib/constants";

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
  // Champion whose art backs a leader tile: the player's most played one, or the champion itself
  artChampionId?: number;
};

// The three rows on top of the current sort get a medal: gold, then plain
const PODIUM = [
  "border-lol-gold/70 bg-lol-gold/15 text-lol-gold-light",
  "border-lol-border text-lol-text-bright",
  "border-lol-border text-lol-text-bright",
];

// Leader tile: champion art behind the name and win rate, falling back to the plain card
function LeaderTile({ row, caption, big }: { row: Row; caption: string; big?: boolean }) {
  const champData = useChampionData();
  const key = row.artChampionId != null ? champData[row.artChampionId]?.key : undefined;
  const rate = winRate(row);
  return (
    <Link
      to={row.to}
      className={`on-art group relative flex min-w-0 overflow-hidden rounded-panel border border-line bg-lol-card transition-colors hover:border-lavender/60 ${
        big ? "min-h-[22rem] xl:min-h-0" : "min-h-[7.5rem] xl:min-h-0"
      }`}
    >
      {key && (
        <img
          key={key}
          src={CHAMPION_SPLASH_URL(key)}
          alt=""
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover object-[60%_20%] transition-transform duration-300 group-hover:scale-[1.03]"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
      {!big && (
        <div className="absolute inset-0 bg-[linear-gradient(90deg,color-mix(in_srgb,var(--theme-bg)_75%,transparent)_20%,transparent_70%)]" />
      )}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-bg)_30%,transparent)_0%,transparent_35%,color-mix(in_srgb,var(--theme-bg)_90%,transparent)_100%)]" />
      <div className="relative flex w-full flex-col justify-between p-4">
        <span className="w-fit rounded-item border border-line bg-black/55 px-3 py-1 text-caption font-semibold text-lol-text-bright backdrop-blur">
          {caption} · {formatNumber(row.games)} games
        </span>
        <span className="flex items-center gap-3">
          <span className="shrink-0">{row.icon(big ? 72 : 48)}</span>
          <span className="min-w-0">
            <span
              className={`block truncate font-[650] leading-tight tracking-[-0.044em] text-lol-text-bright ${
                big ? "text-[1.875rem] leading-[1.1]" : "text-[1.625rem]"
              }`}
            >
              {row.name.split("#")[0]}
              {row.name.includes("#") && (
                <span className="text-[0.55em] font-semibold tracking-normal text-lol-text">
                  #{row.name.split("#")[1]}
                </span>
              )}
            </span>
            <span
              className={`block font-semibold tabular-nums text-lol-text-bright ${big ? "text-name" : "text-[1rem]"}`}
            >
              <span className={big ? "" : "text-lavender"}>{rate.toFixed(1)}%</span> {row.wins}W{" "}
              {row.games - row.wins}L
            </span>
          </span>
        </span>
      </div>
    </Link>
  );
}

const winRate = (row: Row) => (row.games > 0 ? (row.wins / row.games) * 100 : 0);

// Read just the selected game, not the player's entire history.
function RecentSession({ player }: { player: TeammateStats }) {
  const {
    data: detail,
    error,
    loading,
    refetch,
  } = useScopedIpc(() => window.api.getMatchDetail(player.lastGameId), [player.lastGameId], false);
  if (loading)
    return (
      <div role="status" className="rounded-panel bg-lol-card p-5 text-body">
        Loading match…
      </div>
    );
  const match = detail?.stats;
  if (error)
    return (
      <Button variant="outline" onClick={() => void refetch()}>
        Retry {player.name}
      </Button>
    );
  if (!match || !detail) return null;
  return (
    <Link
      to={`/match/${detail.game.game_id}`}
      className="flex min-w-0 items-center gap-3 rounded-panel bg-lol-card px-5 py-4 hover:bg-card-active"
    >
      <ChampionIcon championId={match.champion_id} size={52} className="rounded-item" />
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 break-words text-title font-semibold text-lol-text-bright">
          {player.name}
        </div>
        <div className="text-caption tabular-nums text-lol-text">
          {formatDate(detail.game.game_creation)} ·{" "}
          <span className="whitespace-nowrap">
            {match.kills} / {match.deaths} / {match.assists}
          </span>
        </div>
      </div>
      <strong
        className={`text-section tabular-nums ${match.score == null || detail.game.is_remake ? "text-lol-text" : match.win ? "text-positive" : "text-negative"}`}
      >
        {match.score?.toFixed(0) ?? "—"}
      </strong>
    </Link>
  );
}

function RecentSessions({ players }: { players: TeammateStats[] }) {
  const recent = useMemo(() => recentTeammates(players), [players]);
  if (!recent.length) return null;
  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lead font-semibold tracking-[-0.044em] text-lol-text-bright">
          Recent sessions
        </h2>
        <Link to="/match-history" className="text-body font-semibold hover:text-lavender">
          Full history ↗
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {recent.map((player) => (
          <RecentSession key={player.key} player={player} />
        ))}
      </div>
    </section>
  );
}

export default function Friends() {
  const championData = useChampionData();
  // The keys keep their old prefix, so remembered filters survive the update
  const [localQueue, setQueue] = useViewState<number | undefined>("friendsExp.queue", undefined);
  const queue = useScopedQueue(localQueue);
  const [relation, setRelation] = useViewState<Relation>("friendsExp.relation", "friends");
  const [subject, setSubject] = useViewState<Subject>("friendsExp.subject", "players");
  const [minGames, setMinGames] = useViewState("friendsExp.minGames", 0);
  const [search, setSearch] = useViewState("friendsExp.search", "");
  const [sort, setSort] = useViewState<{ key: SortKey; desc: boolean }>("friendsExp.sort", {
    key: "games",
    desc: true,
  });
  const [visible, setVisible] = useState(SCROLL_PAGE);

  // Shared with a player's page, so both show the same games
  const [timePeriod, setTimePeriod] = useViewState<HomeTimePeriod>("friends.timePeriod", "full");
  const [activeAccount] = useActiveAccount();
  const account = activeAccount === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccount;

  const players = useScopedIpc<TeammateStats[]>(
    () => window.api.getTeammateStats(queue, relation, timePeriod, account),
    [queue, relation, timePeriod, account],
  );
  // Only your own side forms groups
  const shownSubject: Subject =
    relation === "enemies" && subject === "groups" ? "players" : subject;
  // Each list scans every stored game on the one reader thread, so only the one on screen is read
  const wantChampions = shownSubject === "champions";
  const wantGroups = shownSubject === "groups";
  const champions = useScopedIpc<TeammateChampionStats[] | null>(
    () =>
      wantChampions
        ? window.api.getTeammateChampions(queue, relation, timePeriod, account)
        : Promise.resolve(null),
    [queue, relation, timePeriod, account, wantChampions ? 1 : 0],
  );
  const groups = useScopedIpc<TeammateGroup[] | null>(
    () =>
      wantGroups ? window.api.getTeammateGroups(queue, timePeriod, account) : Promise.resolve(null),
    [queue, timePeriod, account, wantGroups ? 1 : 0],
  );

  useEffect(
    () => setVisible(SCROLL_PAGE),
    [queue, relation, subject, minGames, search, sort, timePeriod, account],
  );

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
        artChampionId: p.champions.reduce<{ champion_id: number; games: number } | null>(
          (a, c) => (!a || c.games > a.games ? c : a),
          null,
        )?.champion_id,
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
      artChampionId: c.champion_id,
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

  // Leaders ignore the filters too: the four most played of the current list
  const leaders = useMemo(() => [...rows].sort((a, b) => b.games - a.games).slice(0, 4), [rows]);
  const leaderCaption = relation === "friends" ? "Together" : "Against";
  const { data, loading, error, refetch } = { players, champions, groups }[shownSubject];
  const failed = !loading && !!error;
  const columns =
    "grid grid-cols-[2.75rem_minmax(12rem,2fr)_4.5rem_6rem_minmax(10rem,1.5fr)_4.5rem_6rem] items-center gap-3 px-4";
  const header = (key: SortKey, label: string, align = "text-right") => (
    <button
      type="button"
      onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== "name" }))}
      className={`${align} text-label font-bold hover:text-lol-text-bright ${
        sort.key === key ? "text-lavender" : "text-lol-text"
      }`}
    >
      {label}
      {sort.key === key && (sort.desc ? " ▾" : " ▴")}
    </button>
  );

  return (
    <div className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)]">
      <PageHeader
        artKey="Thresh"
        tip={false}
        title="Friends & Foes"
        subtitle={
          relation === "friends"
            ? "People on your team and how you do together"
            : "People on the other team and how often you beat them"
        }
        subtitleActions={
          <div className="flex items-center gap-1 rounded-tile border border-line bg-black/45 p-1 backdrop-blur">
            {(["friends", "enemies"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setRelation(value)}
                className={`rounded-item px-5 py-1.5 text-nav font-semibold transition-colors ${
                  relation === value
                    ? "bg-button text-on-button"
                    : "text-lol-text hover:text-lol-text-bright"
                }`}
              >
                {value === "friends" ? "Friends" : "Foes"}
              </button>
            ))}
          </div>
        }
      >
        <QueueFilterChips value={queue} onChange={setQueue} />
        <PeriodButtons value={timePeriod} onChange={setTimePeriod} />
      </PageHeader>
      <div
        className={`relative -mt-7 grid grid-cols-1 gap-[var(--theme-space-gap)] ${
          leaders.length > 0
            ? "xl:min-h-[clamp(24rem,calc(var(--cw,1200px)*0.326),45rem)] xl:grid-cols-[1.08fr_1fr_1.28fr]"
            : ""
        }`}
      >
        {leaders.length > 0 && (
          <>
            <LeaderTile row={leaders[0]} caption={leaderCaption} big />
            <div className="grid min-w-0 grid-cols-1 gap-[var(--theme-space-gap)] md:grid-cols-3 xl:grid-cols-1 xl:grid-rows-3">
              {leaders.slice(1).map((row) => (
                <LeaderTile key={row.id} row={row} caption={leaderCaption} />
              ))}
            </div>
          </>
        )}
        <section className="flex min-w-0 flex-col rounded-panel border border-line bg-lol-card p-[var(--theme-space-panel)]">
          <div className="flex flex-1 flex-col justify-between gap-4">
            {highlights.map(({ label, row, value, note, empty }) => {
              const rate = row ? winRate(row) : 0;
              return (
                <Link
                  key={label}
                  to={row?.to ?? "#"}
                  className="group flex min-w-0 flex-col gap-3 rounded-inner transition-colors"
                >
                  <span className="text-caption font-semibold text-lol-text-bright">{label}</span>
                  <span className="flex items-center gap-3">
                    <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-tile">
                      {row?.icon(48)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[1.25rem] font-semibold leading-tight text-lol-text-bright group-hover:text-lavender">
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
                    <span className="shrink-0 text-section font-semibold tracking-[-0.044em] tabular-nums text-lol-text-bright">
                      {row ? value(row) : "—"}
                    </span>
                  </span>
                  {row && (
                    <span className="h-1 overflow-hidden rounded-full bg-lol-loss/50">
                      <span className="block h-full bg-lol-win" style={{ width: `${rate}%` }} />
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
          <p className="-mx-[var(--theme-space-panel)] mt-4 border-t border-line px-[var(--theme-space-panel)] pt-3 text-caption text-lol-text">
            The cards count the selected queue, period, account and{" "}
            {relation === "friends" ? "Friends" : "Foes"}. Search and Min games narrow only the list
            below.
          </p>
        </section>
      </div>

      {relation === "friends" && players.data && <RecentSessions players={players.data} />}
      <section className="min-w-0 rounded-panel border border-line bg-lol-card p-[var(--theme-space-panel)]">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {(["players", "champions", "groups"] as const)
            .filter((value) => value !== "groups" || relation === "friends")
            .map((value) => (
              <FilterChip
                key={value}
                active={shownSubject === value}
                onClick={() => setSubject(value)}
                className={`px-4 py-1.5 text-nav capitalize ${shownSubject === value ? "" : "border-transparent bg-transparent"}`}
              >
                {value}
              </FilterChip>
            ))}
          <span className="ml-3 text-label font-bold text-lol-text">Min games</span>
          {[0, 3, 10, 25].map((n) => (
            <FilterChip key={n} active={minGames === n} onClick={() => setMinGames(n)}>
              {n ? `${n}+` : "Any"}
            </FilterChip>
          ))}
          <span className="ml-auto text-caption text-lol-text">
            {loading ? "" : `${formatNumber(shown.length)} ${shownSubject}`}
          </span>
          <SearchInput
            className="w-56 !bg-white/[0.065] !text-body"
            placeholder={`Search ${shownSubject}`}
            aria-label={`Search ${shownSubject}`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className={`${columns} border-t border-line pb-2 pt-5`}>
          <span className="text-right text-caption font-bold text-lol-text">#</span>
          {header(
            "name",
            { players: "Player", champions: "Champion", groups: "Group" }[shownSubject],
            "text-left",
          )}
          {header("games", "Games")}
          <span className="text-right text-label font-bold text-lol-text">Record</span>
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
          <div className="flex flex-col">
            {shown.slice(0, visible).map((row, index) => {
              const rate = winRate(row);
              return (
                <Link
                  data-surface="operate"
                  key={row.id}
                  to={row.to}
                  className={`${columns} border-b border-line py-4 transition-colors hover:bg-white/[0.03]`}
                >
                  <span
                    className={`mx-auto grid size-8 place-items-center rounded-tile border text-caption font-bold tabular-nums ${PODIUM[index] ?? "border-transparent text-fg-subtle"}`}
                  >
                    {index + 1}
                  </span>
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="shrink-0">{row.icon(42)}</span>
                    <span className="text-title font-semibold text-lol-text-bright [overflow-wrap:anywhere]">
                      {row.name}
                    </span>
                  </span>
                  <span className="text-right text-body font-semibold tabular-nums text-lol-text-bright">
                    {formatNumber(row.games)}
                  </span>
                  <span className="text-right text-body font-semibold tabular-nums">
                    <span className="text-lol-win">{row.wins}W</span>{" "}
                    <span className="text-lol-loss-text">{row.games - row.wins}L</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="w-14 text-title font-bold tabular-nums">
                      {/* No `games`: that is what adds the hover legend */}
                      <QualityValue tier={rateTier(rate, row.games, qualityMode(queue))}>
                        {rate.toFixed(1)}%
                      </QualityValue>
                    </span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                      <span
                        className="block h-full"
                        style={{
                          width: `${rate}%`,
                          backgroundColor: rateColor(rate, row.games, qualityMode(queue)),
                        }}
                      />
                    </span>
                  </span>
                  <span className="text-right text-body tabular-nums text-lol-text">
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
      </section>
    </div>
  );
}
