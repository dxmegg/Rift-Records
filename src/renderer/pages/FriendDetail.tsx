import { useViewState } from "../hooks/useViewState";
import { useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import { useParams, Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useScopedIpc } from "../hooks/useIpc";
import { useChampionData, getChampionName, useItemData } from "../hooks/useChampions";
import type {
  TeammateChampionStats,
  TeammateDetail,
  TeammateMatch,
  MatchDetail,
} from "../lib/types";
import ChampionIcon from "../components/ChampionIcon";
import { EmptyState } from "../components/EmptyState";
import { Button } from "../components/ui/button";
import ItemIcon from "../components/ItemIcon";
import { MatchRow } from "../components/MatchRow";
import { Panel } from "../components/Panel";
import ScrollMore, { SCROLL_PAGE } from "../components/ScrollMore";
import { queueLabel } from "../components/QueueSelect";
import StatCard from "../components/StatCard";
import SummonerIcon from "../components/SummonerIcon";
import { SplashHero } from "../components/SplashHero";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { formatNumber, formatTimeAgo, kdaRatio } from "../lib/format";
import { qualityTier, type QualityMode } from "../lib/quality";
import { QualityValue } from "../components/QualityValue";
import { rateBarColor } from "../components/TrendRate";
import { useScopedQueue } from "../lib/historyScope";
import { isArenaQueue, qualityMode } from "../../shared/queues";
import { PeriodButtons } from "../components/PeriodButtons";
import { FriendImpact } from "../components/FriendImpact";
import { FilterChip } from "../components/FilterChip";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import type { HomeTimePeriod } from "../../shared/api";

export default function FriendDetail() {
  const { key = "" } = useParams();
  const [searchParams] = useSearchParams();
  const enemies = searchParams.get("relation") === "enemies";
  const navigate = useNavigate();
  const [localQueue] = useViewState<number | undefined>("friendsExp.queue", undefined);
  const { state } = useLocation();
  const homeQueue = state?.homeQueue;
  const scopedQueue = useScopedQueue(
    homeQueue === undefined ? localQueue : (homeQueue ?? undefined),
  );
  const champData = useChampionData();
  const itemData = useItemData();
  const [savedPeriod, setSavedPeriod] = useViewState<HomeTimePeriod>("friends.timePeriod", "full");
  const [activeAccount] = useActiveAccount();
  // Home's Friends card counts every account over Home's period, until either is changed here
  const [homePeriod, setHomePeriod] = useState<HomeTimePeriod | undefined>(state?.homePeriod);
  const [entryAccount] = useState(activeAccount);
  const timePeriod = homePeriod ?? savedPeriod;
  const setTimePeriod = (period: HomeTimePeriod) => {
    setHomePeriod(undefined);
    setSavedPeriod(period);
  };
  const fromHome = state?.homePeriod !== undefined && activeAccount === entryAccount;
  const account = fromHome || activeAccount === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccount;
  const [compare, setCompare] = useViewState("friendDetail.compare", false);
  const { data, loading, error, refetch } = useScopedIpc<TeammateDetail | null>(
    () =>
      window.api.getTeammateDetail(
        key,
        scopedQueue,
        enemies ? "enemies" : "friends",
        timePeriod,
        account,
      ),
    [key, scopedQueue, enemies ? 1 : 0, timePeriod, account],
  );
  const [puuids, setPuuids] = useState<string[] | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [switchMessage, setSwitchMessage] = useState<string | null>(null);
  const [championSort, setChampionSort] = useViewState<"games" | "winRate" | "kda">(
    "friendDetail.championSort",
    "games",
  );
  const [showAllChampions, setShowAllChampions] = useState(false);
  const [visibleMatches, setVisibleMatches] = useState(SCROLL_PAGE);
  const openId = useRef<TeammateMatch | null>(null);
  useEffect(() => {
    openId.current = null;
    setExpandedId(null);
    setDetail(null);
    setVisibleMatches(SCROLL_PAGE);
  }, [key, scopedQueue, enemies, timePeriod, account]);

  const switchRelation = useCallback(
    async (target: "friends" | "enemies") => {
      if ((enemies && target === "enemies") || (!enemies && target === "friends")) return;
      const asked = window.location.hash;
      const result = await window.api.getTeammateDetail(
        key,
        scopedQueue,
        target,
        timePeriod,
        account,
      );
      // Left the page while it was being asked: do not pull the user back
      if (window.location.hash !== asked) return;
      if (!result) {
        setSwitchMessage("This player has no games in the other relation.");
        window.setTimeout(() => setSwitchMessage(null), 2200);
        return;
      }
      navigate(
        target === "enemies"
          ? `/friends/${encodeURIComponent(key)}?relation=enemies`
          : `/friends/${encodeURIComponent(key)}`,
        { state },
      );
    },
    [enemies, key, navigate, scopedQueue, timePeriod, account, state],
  );

  useEffect(() => {
    window.api
      .getAllSummonerPuuids()
      .then(setPuuids)
      .catch((err: unknown) => console.warn("Could not load the saved accounts:", err));
  }, []);

  // The game whose details were asked for last; a late answer for another one is dropped
  const toggleExpand = useCallback(
    async (match: TeammateMatch) => {
      const { game_id: gameId, puuid } = match;
      if (expandedId === gameId) {
        openId.current = null;
        setExpandedId(null);
        setDetail(null);
        return;
      }
      openId.current = match;
      setExpandedId(gameId);
      setDetail(null);
      setDetailLoading(true);
      try {
        const next = await window.api.getMatchDetail(gameId, puuid ?? undefined);
        if (openId.current === match) setDetail(next);
      } catch (err) {
        console.error("Could not load the match:", err);
      } finally {
        if (openId.current === match) setDetailLoading(false);
      }
    },
    [expandedId],
  );

  if (loading) {
    return <EmptyState variant="roomy" text="Loading player..." />;
  }

  if (!data) {
    return (
      <div className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)]">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/friends"
            className="rounded-tile border border-lol-border bg-lol-card px-3 py-1.5 text-body font-medium text-lol-text-bright transition-colors hover:border-lavender"
          >
            ← {enemies ? "Enemies" : "Friends"}
          </Link>
          <RelationChips enemies={enemies} onSelect={switchRelation} />
          <PeriodButtons value={timePeriod} onChange={setTimePeriod} />
          {switchMessage && (
            <span className="rounded-tile border border-lol-border bg-card-active text-lol-text-bright px-3 py-1.5 text-caption">
              {switchMessage}
            </span>
          )}
        </div>
        <Panel>
          <EmptyState
            variant="roomy"
            text={
              error
                ? `Could not load this player: ${error}`
                : "No games with this player for this queue, period and account."
            }
          />
          {error && (
            <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          )}
        </Panel>
      </div>
    );
  }

  const { player, matches } = data;
  const displayWins = enemies ? player.games - player.wins : player.wins;
  const displayLosses = enemies ? player.wins : player.games - player.wins;
  const avg = (total: number) => (player.games > 0 ? (total / player.games).toFixed(1) : "0.0");
  const ratio =
    player.deaths > 0
      ? (player.kills + player.assists) / player.deaths
      : player.kills + player.assists;
  // The row holds one side and `friend` the other: theirs is the row among enemies
  const theirs = (m: TeammateMatch) => (enemies ? m : m.friend);
  const yours = (m: TeammateMatch) => (enemies ? m.friend : m);
  const their = sideTotals(matches, theirs);
  const your = sideTotals(matches, yours);
  const mvps = matches.filter((m) => theirs(m).score_badge === "MVP").length;
  const aces = matches.filter((m) => theirs(m).score_badge === "ACE").length;
  const yourChampions = championTotals(matches, yours);
  const displayWinRate = player.games > 0 ? (displayWins / player.games) * 100 : 0;
  const sortedChampions = [...player.champions].sort((a, b) => {
    if (championSort === "winRate") {
      const aWins = enemies ? a.games - a.wins : a.wins;
      const bWins = enemies ? b.games - b.wins : b.wins;
      return bWins / Math.max(b.games, 1) - aWins / Math.max(a.games, 1);
    }
    if (championSort === "kda") {
      const aKda = a.deaths > 0 ? (a.kills + a.assists) / a.deaths : a.kills + a.assists;
      const bKda = b.deaths > 0 ? (b.kills + b.assists) / b.deaths : b.kills + b.assists;
      return bKda - aKda;
    }
    return b.games - a.games;
  });
  const visibleChampions = showAllChampions ? sortedChampions : sortedChampions.slice(0, 20);
  const queueBreakdown = Array.from(
    matches
      .reduce(
        (groups, match) => {
          const current = groups.get(match.queue_id) ?? {
            queueId: match.queue_id,
            games: 0,
            wins: 0,
            kills: 0,
            deaths: 0,
            assists: 0,
            yourKills: 0,
            yourDeaths: 0,
            yourAssists: 0,
          };
          current.games += 1;
          current.wins += match.win ? 1 : 0;
          current.kills += theirs(match).kills;
          current.deaths += theirs(match).deaths;
          current.assists += theirs(match).assists;
          current.yourKills += yours(match).kills;
          current.yourDeaths += yours(match).deaths;
          current.yourAssists += yours(match).assists;
          groups.set(match.queue_id, current);
          return groups;
        },
        new Map<
          number,
          {
            queueId: number;
            games: number;
            wins: number;
            kills: number;
            deaths: number;
            assists: number;
            yourKills: number;
            yourDeaths: number;
            yourAssists: number;
          }
        >(),
      )
      .values(),
  ).sort((a, b) => b.games - a.games);
  const isArenaOnly = matches.length > 0 && matches.every((m) => isArenaQueue(m.queue_id));
  // No wards in ARAM, so the card shows only when some game has a vision score
  const hasVision = matches.some((m) => (theirs(m).vision_score ?? 0) > 0);

  const topChampionId = player.champions.reduce<TeammateChampionStats | null>(
    (best, c) => (!best || c.games > best.games ? c : best),
    null,
  )?.champion_id;
  const metrics: { label: string; value: ReactNode; sub: string }[] = [
    {
      label: enemies ? "Your record" : "Record together",
      value: `${displayWins}W / ${displayLosses}L`,
      sub: `${displayWinRate.toFixed(1)}% win rate`,
    },
    {
      label: "Their KDA",
      value: (
        <QualityValue tier={qualityTier("kda", ratio, qualityMode(scopedQueue))}>
          {kdaRatio(player.kills, player.deaths, player.assists)}
        </QualityValue>
      ),
      sub: compare
        ? `You: ${kdaRatio(your.kills, your.deaths, your.assists)}`
        : `${avg(player.kills)} / ${avg(player.deaths)} / ${avg(player.assists)} per game`,
    },
    {
      label: "Their avg score",
      value: their.score != null ? their.score.toFixed(0) : "—",
      sub: compare ? `You: ${your.score?.toFixed(0) ?? "—"}` : `${mvps} MVP · ${aces} ACE`,
    },
    {
      label: enemies ? "Games against" : "Games together",
      value: String(player.games),
      sub: enemies ? "Shared match history" : "Shared team history",
    },
    {
      label: "Last played",
      value: formatTimeAgo(player.lastPlayed),
      sub: "Most recent shared game",
    },
    ...(enemies
      ? [
          {
            label: "Your win rate",
            value: `${displayWinRate.toFixed(1)}%`,
            sub: `${displayWins} wins in ${matches.length} games`,
          },
        ]
      : []),
  ];

  return (
    <div className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)]">
      <SplashHero championId={topChampionId}>
        <div className="min-w-0 lg:col-span-2">
          <div className="mb-8 flex flex-wrap items-center gap-2">
            <Link
              to="/friends"
              className="rounded-item border border-line bg-black/45 px-4 py-2 text-nav font-semibold text-lol-text-bright backdrop-blur transition-colors hover:border-lavender"
            >
              ← {enemies ? "Foes" : "Friends"}
            </Link>
            <RelationChips enemies={enemies} onSelect={switchRelation} />
            {switchMessage && (
              <span className="rounded-tile border border-lol-border bg-card-active text-lol-text-bright px-3 py-1.5 text-caption">
                {switchMessage}
              </span>
            )}
          </div>
          <div className="flex min-w-0 items-center gap-6">
            <span className="shrink-0 overflow-hidden rounded-panel border border-line">
              <SummonerIcon iconId={player.profileIcon} size={112} className="rounded-panel" />
            </span>
            <div className="min-w-0">
              <h1 className="text-[length:var(--rr-display)] [overflow-wrap:anywhere] font-[650] leading-[1.01] tracking-[-0.079em] text-lol-text-bright">
                {player.name}
              </h1>
              <p className="mt-2 text-[length:var(--rr-context)] font-semibold text-lol-text">
                {player.games} {enemies ? "games against" : "games together"} · last played{" "}
                {formatTimeAgo(player.lastPlayed)}
              </p>
            </div>
          </div>
          <div className="mt-8 pb-1 text-caption font-semibold text-lol-text-bright">
            Key metrics
          </div>
          <dl className="mt-2 grid grid-cols-2 divide-line rounded-panel border border-line bg-lol-card/85 backdrop-blur-md md:grid-cols-3 lg:flex lg:divide-x">
            {metrics.map((m) => (
              <div
                key={m.label}
                className="min-w-0 px-[var(--theme-space-panel)] py-6 lg:flex-1 lg:[&:nth-child(-n+2)]:flex-[1.15]"
              >
                <dt className="text-caption font-medium text-lol-text-bright">{m.label}</dt>
                <dd className="mt-3 text-[clamp(23px,calc(var(--cw,1200px)*0.0192),40px)] [overflow-wrap:anywhere] font-semibold leading-none tracking-[-0.03em] tabular-nums text-lol-text-bright">
                  {m.value}
                </dd>
                <dd className="mt-2.5 min-h-4 text-caption text-lol-text">{m.sub}</dd>
              </div>
            ))}
          </dl>
        </div>
      </SplashHero>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-tile border border-line bg-lol-card p-1">
          <FilterChip active={!compare} onClick={() => setCompare(false)}>
            Theirs
          </FilterChip>
          <FilterChip active={compare} onClick={() => setCompare(true)}>
            Compare with yours
          </FilterChip>
        </div>
        <PeriodButtons value={timePeriod} onChange={setTimePeriod} />
      </div>
      {!enemies && (
        <FriendImpact
          friend={key}
          name={player.name.split("#")[0]}
          queue={scopedQueue}
          timePeriod={timePeriod}
          account={account}
        />
      )}
      <SectionHeading title="Their champions" aside={`${player.champions.length} champions`} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-caption text-lol-text">
          Showing {visibleChampions.length} of {player.champions.length}
        </div>
        <div className="flex items-center gap-1 rounded-tile border border-line bg-lol-card p-1">
          {(["games", "winRate", "kda"] as const).map((sort) => (
            <button
              key={sort}
              type="button"
              onClick={() => setChampionSort(sort)}
              className={`rounded-item px-3 py-1 text-caption font-semibold transition-colors ${
                championSort === sort
                  ? "bg-button text-on-button"
                  : "text-lol-text hover:text-lol-text-bright"
              }`}
            >
              {sort === "winRate" ? "Win rate" : sort === "kda" ? "KDA" : "Games"}
            </button>
          ))}
        </div>
      </div>
      {visibleChampions.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {visibleChampions.map((c, i) => (
            <ChampionRow
              key={c.champion_id}
              champ={c}
              champData={champData}
              invertWinRate={enemies}
              mode={qualityMode(scopedQueue)}
              featured={i < 4}
            />
          ))}
        </div>
      ) : (
        <EmptyState variant="roomy" text="No champion data available." />
      )}
      {player.champions.length > 20 && (
        <button
          type="button"
          onClick={() => setShowAllChampions((value) => !value)}
          className="w-fit rounded-tile border border-lol-border bg-lol-card px-3 py-1.5 text-caption text-lol-text transition-colors hover:border-line-hover hover:text-lol-text-bright"
        >
          {showAllChampions ? "Show top 20" : `Show all ${player.champions.length}`}
        </button>
      )}

      {compare && (
        <>
          <SectionHeading
            title="Your champions"
            aside={
              yourChampions.length > 8
                ? `top 8 of ${yourChampions.length}`
                : `${yourChampions.length} champions`
            }
          />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {yourChampions.slice(0, 8).map((c) => (
              <ChampionRow
                key={c.champion_id}
                champ={c}
                champData={champData}
                mode={qualityMode(scopedQueue)}
              />
            ))}
          </div>
        </>
      )}

      <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] lg:grid-cols-2">
        <div className={compare ? "lg:col-span-2" : ""}>
          <SectionHeading title="Queue breakdown" source="MATCH-V5" />
          <Panel>
            <div className="space-y-2">
              <div className={`${queueColumns(compare)} text-caption font-bold text-lol-text`}>
                <span>Queue</span>
                <span className="text-right">Games</span>
                <span className="text-right">{enemies ? "You win" : "Win rate"}</span>
                <span className="text-right">Their KDA</span>
                {compare && <span className="text-right">Your KDA</span>}
              </div>
              {queueBreakdown.map((queue) => {
                const relationWins = enemies ? queue.games - queue.wins : queue.wins;
                return (
                  <div
                    key={queue.queueId}
                    className={`${queueColumns(compare)} border-b border-white/[0.04] py-2 last:border-b-0`}
                  >
                    <span className="truncate text-caption font-semibold text-lol-text-bright">
                      {queueLabel(queue.queueId)}
                    </span>
                    <span className="text-right text-caption font-mono tabular-nums text-lol-text">
                      {queue.games}
                    </span>
                    <span className="text-right text-caption font-mono tabular-nums text-lol-text">
                      {((relationWins / queue.games) * 100).toFixed(1)}%
                    </span>
                    <span className="text-right text-caption font-mono tabular-nums text-lol-text">
                      {kdaRatio(queue.kills, queue.deaths, queue.assists)}
                    </span>
                    {compare && (
                      <span className="text-right text-caption font-mono tabular-nums text-lol-text">
                        {kdaRatio(queue.yourKills, queue.yourDeaths, queue.yourAssists)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>

        <div>
          <SectionHeading title="Their multikills" source="MATCH-V5" />
          <Panel>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ["Double", "double"],
                  ["Triple", "triple"],
                  ["Quadra", "quadra"],
                  ["Penta", "penta"],
                ] as const
              ).map(([label, kind]) => (
                <div
                  key={label}
                  className="rounded-tile border border-lol-border/60 bg-black/10 p-3"
                >
                  <div className="text-label font-bold text-lol-text">{label}</div>
                  <div className="mt-1 text-section font-bold font-mono tabular-nums text-lol-text-bright">
                    {their.multikills[kind]}
                  </div>
                  {compare && (
                    <div className="text-caption text-lol-text">You: {your.multikills[kind]}</div>
                  )}
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <div>
          <SectionHeading
            title={enemies ? "Their average against you" : "Their average with you"}
            source="MATCH-V5"
          />
          <div className="grid grid-cols-2 gap-3">
            <StatCard
              label="Avg KDA"
              value={kdaRatio(their.kills, their.deaths, their.assists)}
              subtext={
                compare
                  ? `You: ${kdaRatio(your.kills, your.deaths, your.assists)}`
                  : `${avg(their.kills)} / ${avg(their.deaths)} / ${avg(their.assists)} per game`
              }
            />
            <StatCard
              label="Avg CS/min"
              value={isArenaOnly ? "—" : (their.csPerMin?.toFixed(1) ?? "—")}
              subtext={
                isArenaOnly
                  ? "Not applicable (Arena)"
                  : compare
                    ? `You: ${your.csPerMin?.toFixed(1) ?? "—"}`
                    : their.csPerMin != null
                      ? `Games counted: ${their.csGames}`
                      : "CS unavailable"
              }
            />
            {hasVision && (
              <StatCard
                label="Avg vision"
                value={their.vision?.toFixed(1) ?? "—"}
                subtext={compare ? `You: ${your.vision?.toFixed(1) ?? "—"}` : "Per game"}
              />
            )}
            <StatCard
              label="Avg damage"
              value={formatNumber(Math.round(their.damage))}
              subtext={
                compare ? `You: ${formatNumber(Math.round(your.damage))}` : "Damage dealt per game"
              }
            />
          </div>
        </div>

        {(compare ? [their, your] : [their]).map(
          (side, i) =>
            side.topItems.length > 0 && (
              <div key={i}>
                <SectionHeading
                  title={i === 0 ? "Their top items" : "Your top items"}
                  source="MATCH-V5"
                />
                <Panel>
                  <div className="space-y-2">
                    {side.topItems.map(([itemId, picks]) => (
                      <div
                        key={itemId}
                        className="flex items-center gap-3 border-b border-white/[0.04] py-2 last:border-b-0"
                      >
                        <ItemIcon itemId={itemId} size={36} />
                        <span className="min-w-0 flex-1 truncate text-caption font-semibold text-lol-text-bright">
                          {itemData[itemId]?.name ?? `Item ${itemId}`}
                        </span>
                        <span className="text-caption font-mono tabular-nums text-lol-text">
                          {picks}x
                        </span>
                      </div>
                    ))}
                  </div>
                </Panel>
              </div>
            ),
        )}
      </div>
      <SectionHeading title={enemies ? "Match history against them" : "Match history together"} />
      <Panel>
        {matches.length > 0 ? (
          <div className="space-y-1">
            {matches.slice(0, visibleMatches).map((m) => (
              <MatchRow
                key={m.game_id}
                match={m}
                championName={getChampionName(champData, m.champion_id)}
                secondaryParticipant={{
                  championId: m.friend.champion_id,
                  championName: getChampionName(champData, m.friend.champion_id),
                }}
                champData={champData}
                expanded={expandedId === m.game_id}
                detail={expandedId === m.game_id ? detail : null}
                detailLoading={expandedId === m.game_id && detailLoading}
                puuids={puuids}
                onToggle={() => toggleExpand(m)}
                onPlayerClick={(clickedPlayer) => {
                  if (!clickedPlayer.puuid) return;
                  const encodedPuuid = encodeURIComponent(clickedPlayer.puuid);
                  navigate(`/friends/${encodedPuuid}${enemies ? "?relation=enemies" : ""}`, {
                    state,
                  });
                }}
              />
            ))}
            {matches.length > visibleMatches && (
              <ScrollMore onMore={() => setVisibleMatches((n) => n + SCROLL_PAGE)} />
            )}
          </div>
        ) : (
          <EmptyState variant="roomy" text="No shared matches found." />
        )}
      </Panel>
    </div>
  );
}

const queueColumns = (compare: boolean) =>
  `grid items-center gap-2 ${compare ? "grid-cols-[minmax(0,1fr)_48px_72px_72px_72px]" : "grid-cols-[minmax(0,1fr)_48px_72px_72px]"}`;

type ChampionTotals = Pick<
  TeammateChampionStats,
  "champion_id" | "games" | "wins" | "kills" | "deaths" | "assists"
>;

type SideOf = (m: TeammateMatch) => TeammateMatch | TeammateMatch["friend"];

// One side's numbers over the shared games
function sideTotals(matches: TeammateMatch[], side: SideOf) {
  const sum = (list: TeammateMatch[], pick: (m: TeammateMatch) => number) =>
    list.reduce((total, m) => total + pick(m), 0);
  const scored = matches.filter((m) => side(m).score != null);
  const csMatches = matches.filter(
    (m) => !isArenaQueue(m.queue_id) && typeof side(m).cs === "number",
  );
  const csDuration = sum(csMatches, (m) => m.game_duration);
  const visionMatches = matches.filter((m) => side(m).vision_score != null);
  const items = new Map<number, number>();
  for (const match of matches) {
    const s = side(match);
    for (const id of [s.item0, s.item1, s.item2, s.item3, s.item4, s.item5, s.item6]) {
      if (id && id > 0) items.set(id, (items.get(id) ?? 0) + 1);
    }
  }
  return {
    kills: sum(matches, (m) => side(m).kills),
    deaths: sum(matches, (m) => side(m).deaths),
    assists: sum(matches, (m) => side(m).assists),
    score: scored.length ? sum(scored, (m) => side(m).score ?? 0) / scored.length : null,
    multikills: {
      double: sum(matches, (m) => side(m).double_kills ?? 0),
      triple: sum(matches, (m) => side(m).triple_kills ?? 0),
      quadra: sum(matches, (m) => side(m).quadra_kills ?? 0),
      penta: sum(matches, (m) => side(m).penta_kills ?? 0),
    },
    csGames: csMatches.length,
    csPerMin: csDuration > 0 ? (sum(csMatches, (m) => side(m).cs ?? 0) * 60) / csDuration : null,
    vision: visionMatches.length
      ? sum(visionMatches, (m) => side(m).vision_score ?? 0) / visionMatches.length
      : null,
    damage: matches.length ? sum(matches, (m) => side(m).total_damage_dealt) / matches.length : 0,
    topItems: Array.from(items.entries())
      .sort(([, a], [, b]) => b - a)
      .slice(0, 8),
  };
}

function championTotals(matches: TeammateMatch[], side: SideOf): ChampionTotals[] {
  const totals = new Map<number, ChampionTotals>();
  for (const match of matches) {
    const s = side(match);
    const champ = totals.get(s.champion_id) ?? {
      champion_id: s.champion_id,
      games: 0,
      wins: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
    };
    champ.games++;
    if (s.win) champ.wins++;
    champ.kills += s.kills;
    champ.deaths += s.deaths;
    champ.assists += s.assists;
    totals.set(s.champion_id, champ);
  }
  return Array.from(totals.values()).sort((a, b) => b.games - a.games);
}

function SectionHeading({
  title,
  aside,
  source,
}: {
  title: string;
  aside?: string;
  source?: string;
}) {
  return (
    <div className="flex items-center gap-3 pb-1 pt-1 text-[clamp(24px,calc(var(--cw,1200px)*0.022),44px)] font-semibold tracking-[-0.044em] text-lol-text-bright">
      <span>{title}</span>
      {source && (
        <span className="rounded-tile border border-lol-border/60 px-2 py-0.5 text-caption font-semibold text-lol-text">
          {source}
        </span>
      )}
      {aside && (
        <span className="ml-auto text-caption font-normal tracking-normal text-lol-text">
          {aside}
        </span>
      )}
    </div>
  );
}

function RelationChips({
  enemies,
  onSelect,
}: {
  enemies: boolean;
  onSelect: (relation: "friends" | "enemies") => void;
}) {
  return (
    <div className="flex items-center gap-1 rounded-tile border border-line bg-lol-card p-1">
      {(["friends", "enemies"] as const).map((relation) => {
        const active = relation === (enemies ? "enemies" : "friends");
        return (
          <button
            key={relation}
            type="button"
            onClick={() => onSelect(relation)}
            className={`rounded-item px-3.5 py-1.5 text-label font-semibold uppercase transition-colors ${
              active ? "bg-button text-on-button" : "text-lol-text hover:text-lol-text-bright"
            }`}
          >
            {relation === "friends" ? "Friends" : "Foes"}
          </button>
        );
      })}
    </div>
  );
}

function ChampionRow({
  champ,
  champData,
  invertWinRate = false,
  mode,
  featured = false,
}: {
  champ: ChampionTotals;
  champData: any;
  invertWinRate?: boolean;
  mode: QualityMode | null;
  featured?: boolean;
}) {
  const ratio =
    champ.deaths > 0 ? (champ.kills + champ.assists) / champ.deaths : champ.kills + champ.assists;
  const wins = invertWinRate ? champ.games - champ.wins : champ.wins;
  const rate = champ.games > 0 ? (wins / champ.games) * 100 : 0;
  const key = champData[champ.champion_id]?.key;
  const name = getChampionName(champData, champ.champion_id);
  const stats = (
    <>
      {champ.games} {champ.games === 1 ? "game" : "games"} ·{" "}
      <QualityValue tier={qualityTier("kda", ratio, mode)}>
        {kdaRatio(champ.kills, champ.deaths, champ.assists)}
      </QualityValue>{" "}
      KDA
    </>
  );
  const pct = `${rate.toFixed(1)}%`;
  const pctTier = qualityTier("winRate", rate, mode, champ.games);
  const barStyle = { width: `${rate}%`, backgroundColor: rateBarColor(rate, champ.games, mode) };

  if (featured) {
    return (
      <div className="on-art relative flex min-h-[clamp(11rem,calc(var(--cw,1200px)*0.135),19rem)] flex-col justify-end overflow-hidden rounded-panel border border-line bg-lol-card p-4">
        {key && (
          <img
            src={CHAMPION_SPLASH_URL(key)}
            alt=""
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-[50%_20%]"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        )}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_25%,color-mix(in_srgb,var(--theme-bg)_92%,transparent)_100%)]" />
        <div className="relative">
          <div className="truncate text-[1.625rem] font-[650] leading-tight tracking-[-0.044em] text-lol-text-bright">
            {name}
          </div>
          <div className="mt-0.5 text-caption text-lol-text">{stats}</div>
          <div className="mt-2 flex items-center gap-3">
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
              <span className="block h-full" style={barStyle} />
            </span>
            <QualityValue
              tier={pctTier}
              games={champ.games}
              className="text-body font-semibold tabular-nums"
            >
              {pct}
            </QualityValue>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-inner border border-line bg-lol-card px-3 py-3.5 transition-colors hover:bg-white/[0.03]">
      <ChampionIcon championId={champ.champion_id} size={48} className="rounded-tile" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-body font-semibold text-lol-text-bright">{name}</div>
        <div className="truncate text-caption text-lol-text">{stats}</div>
      </div>
      <span className="hidden h-1 w-12 shrink-0 overflow-hidden rounded-full bg-white/10 min-[120rem]:block">
        <span className="block h-full" style={barStyle} />
      </span>
      <QualityValue
        tier={pctTier}
        games={champ.games}
        className="w-16 shrink-0 text-right text-[17px] font-semibold tabular-nums"
      >
        {pct}
      </QualityValue>
    </div>
  );
}
