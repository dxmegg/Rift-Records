import { useViewState } from "../hooks/useViewState";
import { useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import { useParams, Link, useNavigate, useSearchParams } from "react-router-dom";
import { useIpc } from "../hooks/useIpc";
import { useChampionData, getChampionName, useItemData } from "../hooks/useChampions";
import type {
  TeammateChampionStats,
  TeammateDetail,
  TeammateMatch,
  MatchDetail,
} from "../lib/types";
import ChampionIcon from "../components/ChampionIcon";
import { EmptyState } from "../components/EmptyState";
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
import { useHistoryScopeQueue } from "../lib/historyScope";
import { isArenaQueue, qualityMode } from "../../shared/queues";

export default function FriendDetail() {
  const { key = "" } = useParams();
  const [searchParams] = useSearchParams();
  const enemies = searchParams.get("relation") === "enemies";
  const navigate = useNavigate();
  const scopedQueue = useHistoryScopeQueue();
  const champData = useChampionData();
  const itemData = useItemData();
  const { data, loading, error } = useIpc<TeammateDetail | null>(
    () => window.api.getTeammateDetail(key, scopedQueue, enemies ? "enemies" : "friends"),
    [key, scopedQueue, enemies],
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
  useEffect(() => setVisibleMatches(SCROLL_PAGE), [key, scopedQueue, enemies]);

  const switchRelation = useCallback(
    async (target: "friends" | "enemies") => {
      if ((enemies && target === "enemies") || (!enemies && target === "friends")) return;
      const result = await window.api.getTeammateDetail(key, scopedQueue, target);
      if (!result) {
        setSwitchMessage("This player has no games in the other relation.");
        window.setTimeout(() => setSwitchMessage(null), 2200);
        return;
      }
      navigate(
        target === "enemies"
          ? `/friends/${encodeURIComponent(key)}?relation=enemies`
          : `/friends/${encodeURIComponent(key)}`,
      );
    },
    [enemies, key, navigate, scopedQueue],
  );

  useEffect(() => {
    window.api
      .getAllSummonerPuuids()
      .then(setPuuids)
      .catch((err: unknown) => console.warn("Could not load the saved accounts:", err));
  }, []);

  // The game whose details were asked for last; a late answer for another one is dropped
  const openId = useRef<number | null>(null);
  const toggleExpand = useCallback(
    async (gameId: number) => {
      if (expandedId === gameId) {
        openId.current = null;
        setExpandedId(null);
        setDetail(null);
        return;
      }
      openId.current = gameId;
      setExpandedId(gameId);
      setDetail(null);
      setDetailLoading(true);
      try {
        const next = await window.api.getMatchDetail(gameId);
        if (openId.current === gameId) setDetail(next);
      } catch (err) {
        console.error("Could not load the match:", err);
      } finally {
        if (openId.current === gameId) setDetailLoading(false);
      }
    },
    [expandedId],
  );

  if (loading) {
    return <div className="text-lol-text text-center mt-20">Loading...</div>;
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
              error ? `Could not load this player: ${error}` : "No games found with this player."
            }
          />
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
  // Their score is computed per game rather than stored, so average what we have
  const selectedStats = (m: TeammateMatch) => (enemies ? m.score : m.friend.score);
  const selectedBadge = (m: TeammateMatch) => (enemies ? m.score_badge : m.friend.score_badge);
  const scored = matches.filter((m) => selectedStats(m) != null);
  const avgScore = scored.length
    ? scored.reduce((sum, m) => sum + (selectedStats(m) ?? 0), 0) / scored.length
    : null;
  const mvps = matches.filter((m) => selectedBadge(m) === "MVP").length;
  const aces = matches.filter((m) => selectedBadge(m) === "ACE").length;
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
          };
          current.games += 1;
          current.wins += match.win ? 1 : 0;
          current.kills += match.kills;
          current.deaths += match.deaths;
          current.assists += match.assists;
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
          }
        >(),
      )
      .values(),
  ).sort((a, b) => b.games - a.games);
  const multikills = matches.reduce(
    (totals, match) => ({
      double: totals.double + match.double_kills,
      triple: totals.triple + match.triple_kills,
      quadra: totals.quadra + match.quadra_kills,
      penta: totals.penta + match.penta_kills,
    }),
    { double: 0, triple: 0, quadra: 0, penta: 0 },
  );
  const totalKills = matches.reduce((sum, match) => sum + match.kills, 0);
  const totalDeaths = matches.reduce((sum, match) => sum + match.deaths, 0);
  const totalAssists = matches.reduce((sum, match) => sum + match.assists, 0);
  const arenaMatches = matches.filter((match) => isArenaQueue(match.queue_id));
  const isArenaOnly = matches.length > 0 && arenaMatches.length === matches.length;
  const csMatches = matches.filter(
    (match) => !isArenaQueue(match.queue_id) && typeof match.cs === "number",
  );
  const csDuration = csMatches.reduce((sum, match) => sum + match.game_duration, 0);
  const visionMatches = matches.filter((match) => match.vision_score != null);
  const avgDamage =
    matches.length > 0
      ? matches.reduce(
          (sum, match) =>
            sum + (enemies ? match.total_damage_dealt : match.friend.total_damage_dealt),
          0,
        ) / matches.length
      : 0;
  const itemCounts = new Map<number, number>();
  for (const match of matches) {
    for (const itemId of [
      match.item0,
      match.item1,
      match.item2,
      match.item3,
      match.item4,
      match.item5,
      match.item6,
    ]) {
      if (itemId && itemId > 0) itemCounts.set(itemId, (itemCounts.get(itemId) ?? 0) + 1);
    }
  }
  const topItems = Array.from(itemCounts.entries())
    .sort(([, a], [, b]) => b - a)
    .slice(0, 8);

  const topChampionId = player.champions.reduce<TeammateChampionStats | null>(
    (best, c) => (!best || c.games > best.games ? c : best),
    null,
  )?.champion_id;
  const metrics: { label: string; value: ReactNode; sub: string }[] = [
    {
      label: "Record",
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
      sub: `${avg(player.kills)} / ${avg(player.deaths)} / ${avg(player.assists)} per game`,
    },
    {
      label: "Avg score",
      value: avgScore != null ? avgScore.toFixed(0) : "—",
      sub: `${mvps} MVP · ${aces} ACE`,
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
              className="rounded-full border border-line bg-black/45 px-4 py-2 text-nav font-semibold text-lol-text-bright backdrop-blur transition-colors hover:border-lavender"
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
              <h1 className="text-[clamp(52px,calc(var(--cw,1200px)*0.072),140px)] [overflow-wrap:anywhere] font-[650] leading-[1.01] tracking-[-0.079em] text-lol-text-bright">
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

      <SectionHeading title="Their champions" aside={`${player.champions.length} champions`} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-caption text-lol-text">
          Showing {visibleChampions.length} of {player.champions.length}
        </div>
        <div className="flex items-center gap-1 rounded-full border border-line bg-lol-card p-1">
          {(["games", "winRate", "kda"] as const).map((sort) => (
            <button
              key={sort}
              type="button"
              onClick={() => setChampionSort(sort)}
              className={`rounded-full px-3 py-1 text-caption font-semibold transition-colors ${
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

      <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] lg:grid-cols-2">
        <div>
          <SectionHeading title="Queue breakdown" source="MATCH-V5" />
          <Panel>
            <div className="space-y-2">
              {queueBreakdown.map((queue) => {
                const relationWins = enemies ? queue.games - queue.wins : queue.wins;
                return (
                  <div
                    key={queue.queueId}
                    className="grid grid-cols-[minmax(0,1fr)_48px_72px_72px] items-center gap-2 border-b border-white/[0.04] py-2 last:border-b-0"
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
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>

        <div>
          <SectionHeading title="Multikills" source="MATCH-V5" />
          <Panel>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Double", multikills.double],
                ["Triple", multikills.triple],
                ["Quadra", multikills.quadra],
                ["Penta", multikills.penta],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-tile border border-lol-border/60 bg-black/10 p-3"
                >
                  <div className="text-label font-bold text-lol-text">{label}</div>
                  <div className="mt-1 text-section font-bold font-mono tabular-nums text-lol-text-bright">
                    {value}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <div>
          <SectionHeading
            title={enemies ? "Avg performance against" : "Avg performance together"}
            source="MATCH-V5"
          />
          <div className="grid grid-cols-2 gap-3">
            <StatCard
              label="Avg KDA"
              value={kdaRatio(totalKills, totalDeaths, totalAssists)}
              subtext={`${(totalKills / matches.length).toFixed(1)} / ${(totalDeaths / matches.length).toFixed(1)} / ${(totalAssists / matches.length).toFixed(1)} per game`}
              accent="gold"
            />
            <StatCard
              label="Avg CS/min"
              value={
                isArenaOnly
                  ? "—"
                  : csMatches.length > 0 && csDuration > 0
                    ? (
                        (csMatches.reduce((sum, match) => sum + (match.cs ?? 0), 0) * 60) /
                        csDuration
                      ).toFixed(1)
                    : "—"
              }
              subtext={
                isArenaOnly
                  ? "Not applicable (Arena)"
                  : csMatches.length > 0
                    ? `${csMatches.length} games with CS data`
                    : "CS data unavailable"
              }
              accent="sky"
            />
            <StatCard
              label="Avg vision"
              value={
                visionMatches.length > 0
                  ? (
                      visionMatches.reduce((sum, match) => sum + (match.vision_score ?? 0), 0) /
                      visionMatches.length
                    ).toFixed(1)
                  : "—"
              }
              subtext={
                visionMatches.length > 0
                  ? `${visionMatches.length} games with vision data`
                  : "No vision data tracked for these games."
              }
              accent="purple"
            />
            <StatCard
              label="Avg damage"
              value={formatNumber(Math.round(avgDamage))}
              subtext="Damage dealt per game"
              accent="win"
            />
          </div>
        </div>

        {topItems.length > 0 && (
          <div>
            <SectionHeading title="Top items built" source="MATCH-V5" />
            <Panel>
              <div className="space-y-2">
                {topItems.map(([itemId, picks]) => (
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
                onToggle={() => toggleExpand(m.game_id)}
                onPlayerClick={(clickedPlayer) => {
                  if (!clickedPlayer.puuid) return;
                  const encodedPuuid = encodeURIComponent(clickedPlayer.puuid);
                  navigate(`/friends/${encodedPuuid}${enemies ? "?relation=enemies" : ""}`);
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
    <div className="flex items-center gap-1 rounded-full border border-line bg-lol-card p-1">
      {(["friends", "enemies"] as const).map((relation) => {
        const active = relation === (enemies ? "enemies" : "friends");
        return (
          <button
            key={relation}
            type="button"
            onClick={() => onSelect(relation)}
            className={`rounded-full px-3.5 py-1.5 text-label font-semibold uppercase transition-colors ${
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
  champ: TeammateChampionStats;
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
      <span className="hidden h-1 w-12 shrink-0 overflow-hidden rounded-full bg-white/10 2xl:block">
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
