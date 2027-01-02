import { LoadingSkeleton } from "./LoadingSkeleton";
import { artStyle, useHeaderArt } from "./ProfileSplash";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, CircleHelp, HistoryIcon } from "lucide-react";
import type {
  AccountListItem,
  HomeAccountFilter,
  HomeDashboardPayload,
  HomeSession,
  HomeTimePeriod,
  MatchDetail,
  MatchListItem,
} from "../../shared/api";
import {
  isAugmentQueue,
  modeLabel,
  qualityMode,
  QUEUE_SCOPE_ARAM,
  QUEUE_SCOPE_ARENA,
  QUEUE_SCOPE_MAYHEM,
  QUEUE_SCOPE_NORMAL,
  QUEUE_SCOPE_RANKED,
} from "../../shared/queues";
import { mergeItemsByName } from "../../shared/item-merge";
import {
  getChampionName,
  getItemName,
  useAugmentData,
  useChampionData,
  useItemData,
} from "../hooks/useChampions";
import { useActiveMode } from "../hooks/useActiveMode";
import { useScopedIpc } from "../hooks/useIpc";
import { CHAMPION_CENTERED_URL, CHAMPION_SPLASH_URL } from "../lib/constants";
import {
  formatCompact,
  formatNumber,
  formatMatchLength,
  formatDate,
  formatPlaytime,
  formatPlaytimeExact,
  formatTimeAgo,
  gameEndedAt,
  kdaRatio,
} from "../lib/format";
import { MODES, modeHasAugments } from "../lib/dataMode";
import { breakdown, uniqueGames } from "../lib/matchSessions";
import { type QualityTier, qualityTier, scoreClass } from "../lib/quality";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { parseAugmentIds } from "./AugmentGrid";
import AugmentIcon from "./AugmentIcon";
import ChampionIcon from "./ChampionIcon";
import { CountUp } from "./CountUp";
import { EmptyState } from "./EmptyState";
import { FilterChip } from "./FilterChip";
import ItemIcon from "./ItemIcon";
import { QualityValue } from "./QualityValue";
import { scopeLabel } from "./QueueSelect";
import { ShareImage, ShareStats } from "./ShareImage";
import SummonerIcon from "./SummonerIcon";
import { WeeklyMissions } from "./WeeklyMissions";
import { PersonalGoals } from "./PersonalGoals";

const TIME_PERIODS: HomeTimePeriod[] = ["24h", "7d", "30d", "full"];

const QUEUE_FILTERS: Array<{ label: string; queue: number | undefined }> = [
  { label: "All", queue: undefined },
  { label: "Ranked", queue: QUEUE_SCOPE_RANKED },
  { label: "Normal", queue: QUEUE_SCOPE_NORMAL },
  { label: "Arena", queue: QUEUE_SCOPE_ARENA },
  { label: "ARAM", queue: QUEUE_SCOPE_ARAM },
  { label: "Mayhem", queue: QUEUE_SCOPE_MAYHEM },
];

const LINK_BUTTON =
  "h-auto border-lol-border py-1 text-caption font-semibold text-lol-text-bright hover:border-lol-crimson/50 hover:bg-transparent";

const ROW_LINK =
  "flex items-center gap-2.5 border-b border-line pb-1.5 transition-colors last:border-0 last:pb-0 hover:bg-white/[0.05]";
const TRACK_GAMES = 30;
const MIN_CHAMPION_GAMES = 5;

const RARITIES = [
  { key: "kPrismatic", label: "Prismatic", text: "text-fuchsia-300" },
  { key: "kGold", label: "Gold", text: "text-yellow-300" },
  { key: "kSilver", label: "Silver", text: "text-slate-200" },
];

// Records worth announcing: nobody celebrates most deaths
const BROKEN_RECORDS = [
  ["mostKills", "Most kills"],
  ["mostAssists", "Most assists"],
  ["mostDamage", "Highest damage"],
  ["biggestCrit", "Biggest crit"],
  ["mostGold", "Most gold"],
  ["damageTaken", "Most damage taken"],
] as const;

type FormGame = HomeDashboardPayload["summary"]["recentForm"][number];

type HomeMatchPreview = Pick<
  MatchListItem,
  | "game_id"
  | "puuid"
  | "queue_id"
  | "game_creation"
  | "game_duration"
  | "is_remake"
  | "game_version"
  | "champion_id"
  | "win"
  | "kills"
  | "deaths"
  | "assists"
  | "total_damage_dealt"
  | "gold_earned"
  | "item0"
  | "item1"
  | "item2"
  | "item3"
  | "item4"
  | "item5"
  | "score"
  | "score_badge"
  | "augment_ids"
>;

function homeMatchPreview(detail: MatchDetail | null, expected: FormGame): HomeMatchPreview | null {
  if (!detail?.stats || detail.game.game_id !== expected.game_id) return null;
  const { game, stats } = detail;
  const puuid = detail.viewPuuid ?? game.puuid ?? null;
  if (puuid !== (expected.puuid ?? null)) return null;
  return {
    game_id: game.game_id,
    puuid,
    queue_id: game.queue_id,
    game_creation: game.game_creation,
    game_duration: game.game_duration,
    is_remake: game.is_remake ?? 0,
    game_version: game.game_version ?? null,
    champion_id: stats.champion_id,
    win: stats.win,
    kills: stats.kills,
    deaths: stats.deaths,
    assists: stats.assists,
    total_damage_dealt: stats.total_damage_dealt,
    gold_earned: stats.gold_earned,
    item0: stats.item0,
    item1: stats.item1,
    item2: stats.item2,
    item3: stats.item3,
    item4: stats.item4,
    item5: stats.item5,
    score: stats.score ?? null,
    score_badge: stats.score_badge ?? null,
    augment_ids: detail.augments.map((augment) => augment.augment_id).join(",") || null,
  };
}

type HoverPreview = {
  scope: string;
  game: FormGame;
  match: HomeMatchPreview | null;
  loading: boolean;
};

const TRACK_METRICS = {
  Rating: {
    value: (g: FormGame) => g.score,
    floor: 100,
    format: (v: number) => v.toFixed(0),
  },
  KDA: {
    value: (g: FormGame) => (g.kills + g.assists) / Math.max(1, g.deaths),
    floor: 8,
    format: (v: number) => v.toFixed(2),
  },
  Damage: { value: (g: FormGame) => g.total_damage_dealt, floor: 1, format: formatCompact },
};

// Only Mayhem has win rate steps; other modes get no colour
function useWinRateMode(): "mayhem" | null {
  return useActiveMode()[0] === "mayhem" ? "mayhem" : null;
}

function HubCard({
  title,
  to,
  linkLabel,
  scope,
  aside,
  children,
}: {
  title: string;
  to: string;
  linkLabel: string;
  scope?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="app-tile min-w-0 rounded-[var(--tile-radius)] p-[var(--tile-padding)]">
      <CardHeader className="mb-3 flex-wrap gap-2 border-b border-line pb-2">
        <CardTitle className="flex items-baseline gap-2 whitespace-nowrap text-title font-bold text-lol-text-bright">
          {title}
          {scope && <span className="text-caption font-normal text-fg-subtle">{scope}</span>}
        </CardTitle>
        <div className="flex items-center gap-4">
          {aside}
          <Button
            asChild
            variant="ghost"
            className="h-auto p-0 text-caption font-semibold text-lol-text-bright hover:bg-transparent hover:text-lavender"
          >
            <Link to={to}>{linkLabel} →</Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">{children}</CardContent>
    </Card>
  );
}

// Arrow and difference against the all-time value of the same mode and account
function Delta({ diff, format }: { diff: number | null; format: (abs: number) => string }) {
  if (diff === null || !Number.isFinite(diff)) return null;
  const text = format(Math.abs(diff));
  if (parseFloat(text) === 0) {
    return <span className="text-caption text-fg-subtle">Level with all time</span>;
  }
  const Icon = diff > 0 ? ArrowUp : ArrowDown;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-item bg-black/55 px-1.5 py-0.5 whitespace-nowrap text-caption font-bold ${diff > 0 ? "text-lol-win" : "text-lol-loss-text"}`}
    >
      <Icon className="size-3.5" aria-label={diff > 0 ? "Up" : "Down"} />
      {text}
      <span className="ml-1 font-normal text-fg-subtle">vs all time</span>
    </span>
  );
}

const SEGMENT = (active: boolean) =>
  `h-7 rounded-tile px-2.5 text-nav font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-lavender ${
    active ? "bg-button text-on-button" : "text-lol-text hover:text-lol-text-bright"
  }`;

// One line of the Overview panel: the label left, the figure and its context right
function OverviewRow({
  label,
  value,
  quality,
  action,
  children,
}: {
  label: string;
  value: string;
  quality?: QualityTier | null;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line py-1.5">
      <dt className="flex items-center gap-1.5 text-body font-medium text-lol-text-bright">
        {label}
        {action}
      </dt>
      <dd className="flex min-w-0 flex-col items-end text-right">
        <QualityValue
          tier={quality ?? null}
          className={`text-[clamp(18px,1.2vw,22px)] font-bold leading-tight tabular-nums ${quality ? "" : "text-lol-text-bright"}`}
        >
          {value === "—" ? value : <CountUp value={value} />}
        </QualityValue>
        <span className="flex flex-col items-end text-label leading-tight text-lol-text empty:hidden">
          {children}
        </span>
      </dd>
    </div>
  );
}

function RatingHelp({ score }: { score: number | null }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="size-5 p-0"
          aria-label="How Rift Rating works"
        >
          <CircleHelp className="size-4" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="How Rift Rating works"
        className="w-96 max-w-[calc(100vw-16px)] space-y-3 rounded-panel p-5 text-body"
        side="top"
        align="end"
        sideOffset={10}
        collisionPadding={8}
      >
        <p className="text-title font-semibold">How Rift Rating works</p>
        {score != null && (
          <div>
            <div className="flex items-baseline justify-between">
              Average rating{" "}
              <strong className="text-section">
                {score.toFixed(0)} <span className="text-body text-lol-text">/100</span>
              </strong>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-card-active">
              <div className="h-full bg-lavender" style={{ width: score + "%" }} />
            </div>
          </div>
        )}
        <p>Each match is scored from 0 to 100. The number is your average for these filters.</p>
        <p>
          It grades how you played, not whether you won. The weights follow your play style in that
          match: tank, bruiser, support or damage.
        </p>
        <p>Open the score breakdown in Match History for the exact points in a match.</p>
      </PopoverContent>
    </Popover>
  );
}

// One bar per game, oldest to newest
function FormTrack({
  games,
  sessionIds,
  recordIds,
}: {
  games: FormGame[];
  sessionIds: Set<number>;
  recordIds: Set<number>;
}) {
  const champData = useChampionData();
  const [metric, setMetric] = useState<keyof typeof TRACK_METRICS>("Rating");
  const { value, floor, format } = TRACK_METRICS[metric];
  const max = Math.max(floor, ...games.map((g) => value(g) ?? 0));
  const shaded = games.some((g) => !sessionIds.has(g.game_id));
  return (
    <HubCard
      title="Form"
      scope={`Last ${games.length} games`}
      to="/match-history"
      linkLabel="Full history"
      aside={
        <div className="flex gap-1" role="group" aria-label="Bar height">
          {(["Rating", "KDA", "Damage"] as const).map((key) => (
            <FilterChip key={key} active={key === metric} onClick={() => setMetric(key)}>
              {key}
            </FilterChip>
          ))}
        </div>
      }
    >
      <div role="group" aria-label="Recent form, oldest first" className="flex gap-1 pt-1">
        {games.map((game) => {
          const v = value(game);
          const label = `${getChampionName(champData, game.champion_id)} · ${game.win ? "Win" : "Loss"} · ${game.kills}/${game.deaths}/${game.assists} · ${metric} ${v == null ? "n/a" : format(v)} · ${formatTimeAgo(gameEndedAt(game))}${recordIds.has(game.game_id) ? " · New record" : ""}`;
          return (
            <Link
              key={game.game_id}
              to={`/match/${game.game_id}`}
              state={{ account: game.puuid }}
              aria-label={label}
              title={label}
              className={`flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-tile px-0.5 py-1 outline-none transition-colors hover:bg-white/[0.12] focus-visible:ring-2 focus-visible:ring-lavender ${shaded && sessionIds.has(game.game_id) ? "bg-white/[0.06]" : ""}`}
            >
              <span className="flex h-32 w-full shrink-0 items-end justify-center">
                <i
                  className={`grow-y block w-full max-w-4 rounded-t-tile ${
                    v == null
                      ? "border border-dashed border-lol-border"
                      : game.win
                        ? "bg-positive"
                        : "bg-lol-loss-text"
                  }`}
                  style={{ height: v == null ? "12%" : `${Math.max(3, (v / max) * 100)}%` }}
                />
              </span>
              <ChampionIcon
                championId={game.champion_id}
                size={36}
                className={`aspect-square h-auto! w-full! max-w-9 rounded-tile ${recordIds.has(game.game_id) ? "record-frame-ring" : ""}`}
              />
            </Link>
          );
        })}
      </div>
    </HubCard>
  );
}

// A game from the last session worth opening; a new record wears the gold prestige frame
function Highlight({
  gameId,
  account,
  championId,
  label,
  value,
  record = false,
}: {
  gameId: number;
  account?: string;
  championId: number;
  label: string;
  value: string;
  record?: boolean;
}) {
  return (
    <Link
      to={`/match/${gameId}`}
      state={account ? { account } : undefined}
      className={`flex items-center gap-2 rounded-tile border bg-black/40 px-2.5 py-1 text-caption text-lol-text-bright transition-colors ${record ? "record-frame" : "border-lol-border hover:border-lol-crimson/50"}`}
    >
      <ChampionIcon championId={championId} size={28} className="rounded-tile" />
      {label}
      <b
        className={`font-semibold tabular-nums ${record ? "text-lol-gold" : "text-lol-text-bright"}`}
      >
        {value}
      </b>
    </Link>
  );
}

function ChampionRows({
  title,
  rows,
}: {
  title: string;
  rows: HomeDashboardPayload["topChampions"];
}) {
  const champData = useChampionData();
  const mode = useWinRateMode();
  if (rows.length === 0) return null;
  return (
    <div className="mb-3 last:mb-0">
      <h3 className="mb-2 text-body font-semibold text-fg-subtle">{title}</h3>
      <div className="flex flex-col gap-2">
        {rows.map((champion) => {
          const name = getChampionName(champData, champion.championId);
          return (
            <Link
              key={champion.championId}
              to={`/champions/${champion.championId}`}
              className={ROW_LINK}
            >
              <ChampionIcon championId={champion.championId} size={32} className="rounded-tile" />
              <span className="min-w-0 flex-1 truncate text-body font-semibold text-lol-text-bright">
                {name}
              </span>
              <span className="w-[4.5rem] whitespace-nowrap text-right text-body tabular-nums text-lol-text">
                {champion.games} games
              </span>
              <QualityValue
                tier={qualityTier("winRate", champion.winRate * 100, mode, champion.games)}
                className="w-16 text-right text-body font-bold tabular-nums"
              >
                {(champion.winRate * 100).toFixed(1)}%
              </QualityValue>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// Shown under Work in progress; it used to sit on Home, below the mode and period filters
export function YourRecord({
  wins,
  losses,
  games,
  periodText,
}: {
  wins: number;
  losses: number;
  games: number;
  periodText: string;
}) {
  return (
    <Card className="glass-card flex-row flex-wrap items-center justify-between gap-3 rounded-card px-5 py-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="font-display text-label font-bold uppercase tracking-widest text-lol-crimson-bright">
          Your record
        </span>
        <span className="font-display text-title font-semibold text-lol-text-bright">
          {formatNumber(wins)}W – {formatNumber(losses)}L
          {games > 0 ? `, ${Math.round((wins / games) * 100)}% winrate` : ""}
        </span>
        <span className="text-caption text-lol-text">
          {formatNumber(games)} games, {periodText}
        </span>
      </div>
      <Button asChild variant="outline" size="sm" className={LINK_BUTTON}>
        <Link to="/data">Open stats →</Link>
      </Button>
    </Card>
  );
}

export function HomeDashboard({
  account,
  queue,
  onQueueChange,
  timePeriod,
  onTimePeriodChange,
  dashboard,
  loading,
  refreshing,
  failed,
  onRetry,
  full,
  fullError,
  refetchFull,
  savedAccounts,
}: {
  account: HomeAccountFilter;
  queue: number | undefined;
  onQueueChange: (queue: number | undefined) => void;
  timePeriod: HomeTimePeriod;
  onTimePeriodChange: (period: HomeTimePeriod) => void;
  dashboard: HomeDashboardPayload | null;
  loading: boolean;
  refreshing?: boolean;
  failed: boolean;
  onRetry: () => void;
  full: HomeDashboardPayload | null;
  fullError: string | null;
  refetchFull: () => Promise<void>;
  savedAccounts: AccountListItem[];
}) {
  const champData = useChampionData();
  const augmentData = useAugmentData(undefined);
  const itemData = useItemData(undefined);
  const [mode] = useActiveMode();
  const winRateMode = useWinRateMode();

  const {
    data: lastMatches,
    loading: lastMatchLoading,
    error: lastMatchError,
    refetch: refetchLastMatch,
  } = useScopedIpc(
    // The visible match list and form chart can differ when the list includes remakes.
    async () => (await window.api.getHomeMatchList(account, queue, 48)).matches,
    [account, queue],
  );
  const lastMatch = lastMatches?.[0] ?? null;
  const previewScope = `${account}:${queue ?? "all"}`;
  const previewRequest = useRef(0);
  const [preview, setPreview] = useState<HoverPreview | null>(null);
  useEffect(() => {
    previewRequest.current += 1;
    setPreview(null);
  }, [account, queue]);
  const activePreview = preview?.scope === previewScope ? preview : null;
  // A missing chart row is loaded by its exact game and participant, never replaced by another game.
  const previewUnavailable = activePreview !== null && activePreview.match === null;
  // Keep the last match's space while loading so the chart stays under the pointer.
  const shown = activePreview?.match ?? lastMatch;
  const shownGameId = activePreview?.game.game_id ?? lastMatch?.game_id;
  const shownPuuid = activePreview?.game.puuid ?? lastMatch?.puuid;
  const previewGame = async (game: FormGame) => {
    const request = ++previewRequest.current;
    const cached = lastMatches?.find(
      (match) => match.game_id === game.game_id && match.puuid === game.puuid,
    );
    if (cached) {
      setPreview({ scope: previewScope, game, match: cached, loading: false });
      return;
    }
    setPreview({ scope: previewScope, game, match: null, loading: true });
    let match: HomeMatchPreview | null = null;
    try {
      match = homeMatchPreview(await window.api.getMatchDetail(game.game_id, game.puuid), game);
    } catch {
      // The selected game stays unavailable when its details cannot be read.
    }
    if (request === previewRequest.current) {
      setPreview({ scope: previewScope, game, match, loading: false });
    }
  };
  const clearPreview = () => {
    previewRequest.current += 1;
    setPreview(null);
  };
  const {
    data: augments,
    error: augmentsError,
    refetch: refetchAugments,
  } = useScopedIpc(
    () => window.api.getAugmentStats(undefined, undefined, queue, account, timePeriod),
    [account, queue, timePeriod],
  );
  const {
    data: itemRows,
    error: itemsError,
    refetch: refetchItems,
  } = useScopedIpc(async () => {
    const result = await window.api.getOwnedItemStats(undefined, queue, account, timePeriod);
    return (result.rows ?? result).filter((row) => !row.isTrinket);
  }, [account, queue, timePeriod]);
  const {
    data: friends,
    error: friendsError,
    refetch: refetchFriends,
  } = useScopedIpc(
    () => window.api.getTeammateStats(queue, "friends", timePeriod, undefined, { limit: 6 }),
    [queue, timePeriod],
  );

  const selectedAccount = savedAccounts.find((item) => item.puuid === account);
  const periodText = timePeriod === "full" ? "All time" : `Last ${timePeriod}`;

  const summary = dashboard?.summary;
  const allTime = full?.summary;
  const games = summary?.totalGames ?? 0;
  const wins = summary?.wins ?? 0;
  const losses = summary?.losses ?? 0;
  const winRate = games > 0 ? (wins / games) * 100 : 0;
  const avgKda = summary?.avgKda ?? 0;
  const score = summary?.avgScore ?? null;
  const damage = summary?.statsEligibleGames ? summary.avgDamageDealt : null;
  // Under Full the period is all time, so there is nothing to compare
  const base = timePeriod !== "full" && games > 0 && allTime?.totalGames ? allTime : null;
  const streak = allTime?.recentStreak ?? 0;

  const form = uniqueGames(allTime?.recentForm ?? []);
  const sessionData = full?.lastSession;
  const session = sessionData?.games ?? [];
  const sessionIds = new Set(session.map((game) => game.game_id));
  const sessionScore = sessionData?.totals.avgScore ?? null;
  const countedSession = session.filter((game) => !game.is_remake);
  const broken = BROKEN_RECORDS.flatMap(([key, label]) => {
    const record = full?.records[key];
    return record && sessionIds.has(record.gameId) ? [{ label, ...record }] : [];
  });
  const sessionBest = countedSession
    .filter((g) => g.score != null)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 3);
  const heroGame = sessionBest[0];
  let winRun = 0;
  let bestRun = 0;
  for (const g of countedSession) {
    winRun = g.win ? winRun + 1 : 0;
    bestRun = Math.max(bestRun, winRun);
  }
  const recordIds = new Set(broken.map((record) => record.gameId));
  // All queues split by mode, one queue by day; a single row would only repeat the record above
  const byMode = queue === undefined;
  const split = breakdown(countedSession, (g) =>
    byMode
      ? modeLabel(g.queue_id)
      : new Date(g.game_creation).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
  );
  if (byMode) split.sort((a, b) => b.wins + b.losses - (a.wins + a.losses));
  const heroKey = heroGame ? champData[heroGame.champion_id]?.key : undefined;
  const lastMatchKey = lastMatch ? champData[lastMatch.champion_id]?.key : undefined;
  const coverKey = lastMatchKey ?? heroKey;
  const shownKey = shown && !previewUnavailable ? champData[shown.champion_id]?.key : undefined;
  const items = shown
    ? [shown.item0, shown.item1, shown.item2, shown.item3, shown.item4, shown.item5]
    : [];
  const shownAugments = parseAugmentIds(shown?.augment_ids ?? null);
  const header = useHeaderArt(coverKey, undefined, false);
  const recentGames = form.slice(0, 24).reverse();
  const counted = recentGames.filter((g) => !g.is_remake);
  const recentWins = counted.filter((g) => g.win).length;
  const rated = counted.flatMap((g) => (g.score == null ? [] : [g.score]));
  const recentAvg = rated.length ? rated.reduce((sum, x) => sum + x, 0) / rated.length : null;
  const recentBest = rated.length ? Math.max(...rated) : null;
  const mostPlayed = [...(dashboard?.topChampions ?? [])]
    .sort((a, b) => b.games - a.games)
    .slice(0, 5);
  const playedSeconds = summary?.totalTimeSeconds || summary?.totalDuration || 0;

  const ranked = (dashboard?.topChampions ?? [])
    .filter((c) => c.games >= MIN_CHAMPION_GAMES)
    .sort((a, b) => b.winRate - a.winRate || b.games - a.games);
  const best = ranked.slice(0, 4);
  // Never the same champion in both lists
  const worst = ranked.slice(Math.max(4, ranked.length - 4)).reverse();
  const topItems = mergeItemsByName(itemRows ?? [], (id) => getItemName(itemData, id)).slice(0, 10);
  // Only Mayhem and Arena have augments
  const showAugments =
    modeHasAugments(mode) && (mode !== "all" || augments === null || augments.length > 0);

  return (
    <div className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)] [--theme-space-gap:12px] [--theme-space-panel:16px] [--tile-padding:14px] [--tile-radius:var(--theme-radius-card)] [&>*]:shrink-0">
      <section className="on-art relative isolate @container rounded-card border border-line bg-lol-card">
        <div className="hero-art hero-art-home h-full! rounded-card">
          {header.art && (
            <div className="absolute inset-0 bg-no-repeat" style={artStyle(header.art)} />
          )}
          {!header.art && header.place && (
            <img
              key={header.place}
              src={header.place}
              alt=""
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          )}
        </div>
        <div className="relative border-b border-line px-[var(--theme-space-panel)] py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5 rounded-card border border-line bg-black/45 py-1.5 pl-2 pr-3 text-nav backdrop-blur">
              {selectedAccount && (
                <SummonerIcon
                  iconId={selectedAccount.profileIconId ?? null}
                  size={32}
                  className="rounded-tile bg-lol-dark object-cover"
                />
              )}
              <span className="min-w-0 truncate font-semibold text-lol-text-bright">
                {account === "all"
                  ? "All accounts"
                  : selectedAccount?.gameName || "Selected account"}
              </span>
              <span className="whitespace-nowrap text-lol-text">
                {account === "all"
                  ? savedAccounts.length > 0 &&
                    `${savedAccounts.length} ${savedAccounts.length === 1 ? "account" : "accounts"} tracked`
                  : selectedAccount?.tagLine && `#${selectedAccount.tagLine}`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div role="status" className="text-body text-lol-text">
                {failed && (
                  <>
                    {dashboard
                      ? "Could not refresh. Showing last results."
                      : "Could not load Home."}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="ml-1 text-lavender"
                      onClick={onRetry}
                    >
                      Retry
                    </Button>
                  </>
                )}
              </div>
              <div
                className="flex items-center gap-1 rounded-card border border-line bg-black/45 p-1 backdrop-blur"
                role="group"
                aria-label="Statistics period"
              >
                {TIME_PERIODS.map((period) => (
                  <button
                    key={period}
                    type="button"
                    aria-pressed={period === timePeriod}
                    onClick={() => onTimePeriodChange(period)}
                    className={SEGMENT(period === timePeriod)}
                  >
                    {period === "full" ? "Full" : period}
                  </button>
                ))}
                {/* A single mode pins the queue for the whole app, so there is nothing to choose */}
                {mode !== "all" ? (
                  <span className="px-3 text-nav font-semibold text-lol-text-bright">
                    {MODES[mode].label}
                  </span>
                ) : (
                  <span className="mx-1 h-5 w-px bg-line" aria-hidden />
                )}
                {mode === "all" &&
                  QUEUE_FILTERS.map((m) => (
                    <button
                      key={m.label}
                      type="button"
                      aria-pressed={m.queue === queue}
                      onClick={() => onQueueChange(m.queue)}
                      className={SEGMENT(m.queue === queue)}
                    >
                      {m.label}
                    </button>
                  ))}
              </div>
              <div className="relative z-30">{header.picker}</div>
            </div>
          </div>
        </div>
        <div className="grid gap-[var(--theme-space-gap)] p-[var(--theme-space-panel)] @min-[1100px]:grid-cols-2">
          <section className="flex min-w-0 flex-col gap-2.5">
            <h1 className="font-display text-[clamp(28px,2.4vw,40px)] font-bold leading-tight text-lol-text-bright">
              Last Session
            </h1>

            {sessionData && session.length > 0 ? (
              <>
                <p className="text-nav text-lol-text">
                  {sessionDate(sessionData)} ·{" "}
                  {formatTimeAgo(sessionData.endMs ?? gameEndedAt(session[0]))}
                </p>
                <div className="flex w-fit max-w-full flex-wrap items-center gap-x-5 gap-y-1 rounded-card border border-line bg-black/45 px-3 py-2 text-title font-semibold leading-tight tabular-nums">
                  <span className="text-lol-text-bright">
                    {session.length} {session.length === 1 ? "game" : "games"}
                  </span>
                  <span>
                    <span className="text-positive">{sessionData.totals.wins}W</span>{" "}
                    <span className="text-negative">{sessionData.totals.losses}L</span>
                  </span>
                  <span className="text-lol-text-bright">
                    {formatPlaytime(sessionData.totals.playedSec)} played
                  </span>
                  <span className="flex items-baseline gap-2">
                    <QualityValue tier={qualityTier("score", sessionScore, null)}>
                      {sessionScore === null ? "—" : sessionScore.toFixed(1)}
                    </QualityValue>
                    <span className="text-lol-text-bright">avg rating</span>
                    <span className="text-caption text-lol-text">
                      {sessionData.totals.ratedGames} rated
                    </span>
                    <Delta
                      diff={
                        sessionScore !== null && allTime?.avgScore != null
                          ? sessionScore - allTime.avgScore
                          : null
                      }
                      format={(v) => v.toFixed(1)}
                    />
                  </span>
                </div>
                {sessionData.truncated && (
                  <p className="text-caption text-lol-text">
                    Partial session · showing the latest {session.length} games.
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    to={`/match/${session[0].game_id}`}
                    state={{ account: session[0].puuid }}
                    className="inline-flex h-8 items-center rounded-item bg-button px-3 text-nav font-semibold text-on-button outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-lavender"
                  >
                    Last match ↗
                  </Link>
                  <Link
                    to="/match-history"
                    className="inline-flex h-8 items-center gap-2 rounded-tile border border-line bg-black/45 px-3 text-nav font-semibold text-lol-text-bright outline-none backdrop-blur transition-colors hover:bg-card-active focus-visible:ring-2 focus-visible:ring-lavender"
                  >
                    <HistoryIcon size={15} />
                    Match history
                  </Link>
                  <ShareImage className="h-8 !rounded-tile !bg-black/45 !text-nav !font-semibold !text-lol-text-bright">
                    {() => (
                      <SessionCard
                        session={sessionData}
                        best={heroGame}
                        scope={queue == null ? MODES[mode].label : scopeLabel(queue)}
                      />
                    )}
                  </ShareImage>
                </div>
                {split.length > 1 && (
                  <ul
                    className="grid max-w-md grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-2 text-caption text-lol-text"
                    aria-label={byMode ? "Session by mode" : "Session by day"}
                  >
                    {split.map((row) => (
                      <li
                        key={row.label}
                        className="col-span-4 grid grid-cols-subgrid items-center"
                      >
                        <span className="whitespace-nowrap text-lol-text-bright">{row.label}</span>
                        <span
                          aria-hidden="true"
                          className="flex h-1.5 overflow-hidden rounded-full bg-negative/70"
                        >
                          <i
                            className="grow-x block bg-positive"
                            style={{ width: `${(row.wins / (row.wins + row.losses)) * 100}%` }}
                          />
                        </span>
                        <span className="whitespace-nowrap text-right tabular-nums">
                          {row.wins}W {row.losses}L
                        </span>
                        <QualityValue
                          tier={qualityTier("score", row.avgScore, null)}
                          className="min-w-6 text-right font-semibold tabular-nums"
                        >
                          {row.avgScore === null ? "—" : row.avgScore.toFixed(0)}
                        </QualityValue>
                      </li>
                    ))}
                  </ul>
                )}
                <ul className="flex flex-wrap items-center gap-2" aria-label="Session highlights">
                  {broken.map((record) => (
                    <li key={record.label}>
                      <Highlight
                        gameId={record.gameId}
                        account={record.puuid}
                        championId={record.championId}
                        record
                        label={`New record: ${record.label}`}
                        value={formatNumber(record.value)}
                      />
                    </li>
                  ))}
                  {session.length > 1 && heroGame?.score != null && (
                    <li>
                      <Highlight
                        gameId={heroGame.game_id}
                        account={heroGame.puuid}
                        championId={heroGame.champion_id}
                        label={`Best game: ${getChampionName(champData, heroGame.champion_id)}`}
                        value={heroGame.score.toFixed(0)}
                      />
                    </li>
                  )}
                  {bestRun >= 3 && (
                    <li className="px-1 text-caption text-lol-text">
                      Best run this session:{" "}
                      <b className="font-semibold tabular-nums text-positive">{bestRun}</b> wins
                    </li>
                  )}
                </ul>
                <SessionDetails session={sessionData} />
              </>
            ) : (
              <div className="text-body text-lol-text" role="status">
                {full
                  ? `No ${mode === "all" ? "" : `${MODES[mode].label} `}matches yet. Your first game shows up here when it ends.`
                  : fullError
                    ? "Could not load your last session."
                    : "Loading your last session…"}
                {fullError && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="ml-1 text-lavender"
                    onClick={() => void refetchFull()}
                  >
                    Retry
                  </Button>
                )}
              </div>
            )}
          </section>
          <section
            className={`on-art relative min-w-0 overflow-hidden rounded-[var(--tile-radius)] border border-l-4 border-line bg-lol-card ${previewUnavailable || !shown || shown.is_remake ? "border-l-line" : shown.win ? "border-l-positive" : "border-l-negative"}`}
          >
            {shownKey && (
              <img
                key={shownKey}
                src={CHAMPION_SPLASH_URL(shownKey)}
                alt=""
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover object-[50%_23%]"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            )}
            <div className="absolute inset-0 bg-[linear-gradient(0deg,var(--theme-card)_0%,color-mix(in_srgb,var(--theme-card)_93%,transparent)_26%,color-mix(in_srgb,var(--theme-card)_27%,transparent)_68%),linear-gradient(90deg,color-mix(in_srgb,var(--theme-bg)_87%,transparent)_0%,transparent_80%)]" />
            <div className="relative flex h-full flex-col gap-3 p-[var(--theme-space-panel)]">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-title font-bold">
                  {activePreview && activePreview.game.game_id !== lastMatch?.game_id
                    ? "Earlier game"
                    : "Last game"}
                </h2>
                <Link
                  to={shownGameId == null ? "/match-history" : `/match/${shownGameId}`}
                  state={shownGameId == null ? undefined : { account: shownPuuid }}
                  className="text-caption font-semibold text-lol-text-bright hover:text-lavender"
                >
                  {shownGameId == null ? "Match history" : "Match details ↗"}
                </Link>
              </div>
              <div className="relative flex flex-1 flex-col gap-5">
                {shown ? (
                  <div
                    className={`flex flex-1 flex-col justify-between gap-6 ${previewUnavailable ? "invisible" : ""}`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-caption text-lol-text">
                        <span
                          className={`rounded-item px-2 py-0.5 font-bold ${
                            shown.is_remake
                              ? "bg-white/10 text-lol-text-bright"
                              : shown.win
                                ? "bg-positive text-on-win"
                                : "bg-negative text-on-loss"
                          }`}
                        >
                          {shown.is_remake ? "Remake" : shown.win ? "Win" : "Loss"}
                        </span>
                        <span>
                          {formatDate(shown.game_creation)} ·{" "}
                          {formatMatchLength(shown.game_duration)} ·{" "}
                          {formatTimeAgo(gameEndedAt(shown))}
                          {shown.score_badge && ` · ${shown.score_badge}`}
                        </span>
                      </div>
                      <div className="mt-1 truncate text-[clamp(24px,1.8vw,32px)] font-bold leading-tight tracking-tight text-lol-text-bright">
                        {getChampionName(champData, shown.champion_id)}
                      </div>
                      <div className="mt-2 min-h-[103px]">
                        <dl className="w-fit max-w-full divide-y divide-line rounded-tile border border-line bg-bg-base/60 text-caption text-lol-text">
                          <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-2 p-2">
                            <dt>Build</dt>
                            <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
                              {items.some(Boolean)
                                ? items.map((id, i) =>
                                    id ? (
                                      <ItemIcon
                                        key={i}
                                        itemId={id}
                                        size={34}
                                        patch={shown.game_version}
                                        tip={false}
                                      />
                                    ) : null,
                                  )
                                : "Build unavailable"}
                            </dd>
                          </div>
                          {(shownAugments.length > 0 || isAugmentQueue(shown.queue_id)) && (
                            <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-2 p-2">
                              <dt>Augments</dt>
                              <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
                                {shownAugments.length > 0
                                  ? shownAugments.map((augmentId) => (
                                      <AugmentIcon
                                        key={augmentId}
                                        augmentId={augmentId}
                                        size={34}
                                        patch={shown.game_version}
                                        tip={false}
                                      />
                                    ))
                                  : "Augments unavailable"}
                              </dd>
                            </div>
                          )}
                        </dl>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-stretch gap-2">
                      <MatchFigure
                        label="Rift Rating"
                        value={shown.score != null ? shown.score.toFixed(0) : "—"}
                        tier={qualityTier("score", shown.score, null)}
                      />
                      <MatchFigure
                        label={`${kdaRatio(shown.kills, shown.deaths, shown.assists)} KDA`}
                        value={`${shown.kills} / ${shown.deaths} / ${shown.assists}`}
                      />
                      <MatchFigure label="Damage" value={formatNumber(shown.total_damage_dealt)} />
                      <MatchFigure label="Gold" value={formatNumber(shown.gold_earned)} />
                    </div>
                  </div>
                ) : !activePreview ? (
                  <PanelNote
                    failed={lastMatchError !== null}
                    what="the last match"
                    onRetry={() => void refetchLastMatch()}
                    empty={lastMatchLoading ? null : "No match to show."}
                  />
                ) : null}
                {previewUnavailable && (
                  <p
                    role="status"
                    className={`text-caption text-lol-text ${shown ? "absolute inset-x-0 top-0" : ""}`}
                  >
                    {activePreview.loading
                      ? "Loading match details…"
                      : "Match details unavailable."}
                  </p>
                )}
                {recentGames.length > 0 && (
                  <div className="border-t border-line pt-3">
                    <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 text-caption text-lol-text">
                      <span>
                        Last {recentGames.length} games ·{" "}
                        <b className="font-semibold text-positive">{recentWins}W</b>{" "}
                        <b className="font-semibold text-negative">
                          {counted.length - recentWins}L
                        </b>
                      </span>
                      {recentAvg != null && (
                        <span>
                          Average rating{" "}
                          <b className="font-semibold tabular-nums text-lol-text-bright">
                            {recentAvg.toFixed(0)}
                          </b>{" "}
                          (dashed line)
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      {recentAvg != null && (
                        <span
                          aria-hidden
                          className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-lol-text/50"
                          style={{ top: 80 - recentAvg * 0.56 }}
                        />
                      )}
                      <ol
                        className="flex gap-0.5"
                        aria-label="Recent games, oldest first"
                        onMouseLeave={clearPreview}
                        onBlur={(event) => {
                          if (!event.currentTarget.contains(event.relatedTarget)) clearPreview();
                        }}
                      >
                        {recentGames.map((game) => {
                          const name = getChampionName(champData, game.champion_id);
                          const result = game.is_remake ? "Remake" : game.win ? "Win" : "Loss";
                          const best = game.score != null && game.score === recentBest;
                          return (
                            <li key={game.game_id} className="flex min-w-0 flex-1 justify-center">
                              <Link
                                to={`/match/${game.game_id}`}
                                state={{ account: game.puuid }}
                                aria-label={`${name}, ${result}`}
                                onMouseEnter={() => void previewGame(game)}
                                onFocus={() => void previewGame(game)}
                                className={`flex w-full flex-col items-center gap-1 rounded-tile px-0.5 pb-1 outline-none focus-visible:ring-2 focus-visible:ring-lavender ${shownGameId === game.game_id ? "bg-white/10" : ""}`}
                              >
                                <span className="flex h-20 flex-col items-center justify-end gap-1">
                                  <span
                                    // Above the dashed average line, on a backing that covers it
                                    className={`relative z-20 rounded-item bg-lol-card/85 px-0.5 text-caption leading-tight tabular-nums ${best ? `font-bold ${scoreClass(game.score ?? 0)}` : "text-lol-text"}`}
                                  >
                                    {game.score == null ? "—" : game.score.toFixed(0)}
                                  </span>
                                  <span
                                    aria-hidden
                                    className={`w-2.5 rounded-t-full ${game.is_remake ? "bg-white/30" : game.win ? "bg-positive" : "bg-lol-loss-text"}`}
                                    style={{
                                      height: Math.max(4, Math.round((game.score ?? 0) * 0.56)),
                                    }}
                                  />
                                </span>
                                <ChampionIcon
                                  championId={game.champion_id}
                                  size={36}
                                  className="aspect-square h-auto! w-full! max-w-9 rounded-tile"
                                />
                              </Link>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </section>

      <section
        aria-label={`Overview, ${periodText}`}
        aria-busy={loading || refreshing}
        data-stale-data={refreshing}
        className="min-w-0 rounded-card border border-line bg-lol-card p-[var(--theme-space-panel)]"
      >
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <h2 className="text-title font-bold">Overview</h2>
          <span className="text-caption text-lol-text">{periodText}</span>
        </div>
        <dl className="grid gap-x-8 lg:grid-cols-2 [&>div]:min-h-[76px] [&>div:nth-child(-n+2)]:min-h-[93px]">
          <OverviewRow label="Matches" value={dashboard ? formatNumber(games) : "—"}>
            {base && <span>of {formatNumber(base.totalGames)} all time</span>}
          </OverviewRow>
          <OverviewRow
            label="Win rate"
            value={games > 0 ? `${winRate.toFixed(1)}%` : "—"}
            quality={games > 0 ? qualityTier("winRate", winRate, winRateMode, games) : null}
          >
            <Delta
              diff={base ? winRate - (base.wins / base.totalGames) * 100 : null}
              format={(v) => `${v.toFixed(1)} pts`}
            />
            {Math.abs(streak) >= 2 && (
              <span className={streak > 0 ? "text-positive" : "text-negative"}>
                Now on a {Math.abs(streak)}-game {streak > 0 ? "win" : "loss"} streak
              </span>
            )}
            {games > 0 && (
              <span>
                {formatNumber(wins)}W {formatNumber(losses)}L
              </span>
            )}
          </OverviewRow>
          <OverviewRow
            label="Avg KDA"
            value={games > 0 ? avgKda.toFixed(2) : "—"}
            quality={games > 0 ? qualityTier("kda", avgKda, qualityMode(queue)) : null}
          >
            <Delta diff={base ? avgKda - base.avgKda : null} format={(v) => v.toFixed(2)} />
            {summary && games > 0 && (
              <span>
                {summary.avgKills.toFixed(1)} / {summary.avgDeaths.toFixed(1)} /{" "}
                {summary.avgAssists.toFixed(1)}
              </span>
            )}
          </OverviewRow>
          <OverviewRow
            label="Rift Rating"
            value={score === null ? "—" : score.toFixed(0)}
            quality={qualityTier("score", score, null)}
            action={<RatingHelp score={score} />}
          >
            <Delta
              diff={score !== null && base?.avgScore != null ? score - base.avgScore : null}
              format={(v) => v.toFixed(1)}
            />
          </OverviewRow>
          <OverviewRow
            label="Damage / game"
            value={damage === null ? "—" : formatNumber(Math.round(damage))}
          >
            <Delta
              diff={damage !== null && base ? damage - base.avgDamageDealt : null}
              format={formatCompact}
            />
            {damage !== null && summary && (
              <span>{formatNumber(Math.round(summary.avgDamageTaken))} taken</span>
            )}
          </OverviewRow>
          <OverviewRow
            label="Time played"
            value={playedSeconds > 0 ? formatPlaytimeExact(playedSeconds) : "—"}
          />
        </dl>
      </section>

      <div className="@container">
        <div
          className={`grid gap-[var(--theme-space-gap)] ${form.length > 0 ? "@min-[1180px]:grid-cols-[minmax(0,2fr)_minmax(360px,1fr)]" : ""}`}
        >
          {form.length > 0 && (
            <FormTrack
              games={form.slice(0, TRACK_GAMES).reverse()}
              sessionIds={sessionIds}
              recordIds={recordIds}
            />
          )}
          <HubCard title="This week" to="/achievements" linkLabel="Achievements">
            <div className="@container/missions">
              <WeeklyMissions account={account} queue={queue} />
            </div>
          </HubCard>
        </div>
      </div>
      <PersonalGoals account={account ?? "all"} queue={queue} />

      <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] lg:grid-cols-[minmax(0,1.9fr)_minmax(285px,1fr)] xl:grid-cols-[minmax(0,2.52fr)_minmax(299px,1fr)]">
        <HubCard title="Most played" scope={periodText} to="/champions" linkLabel="All champions">
          {mostPlayed.length > 0 ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              {mostPlayed.map((champion) => {
                const key = champData[champion.championId]?.key;
                const rate = champion.winRate * 100;
                return (
                  <li key={champion.championId} className="min-w-0">
                    <Link
                      to={`/champions/${champion.championId}`}
                      className="on-art group relative flex aspect-[0.84] flex-col justify-end overflow-hidden rounded-inner border border-line bg-lol-card p-2.5 outline-none focus-visible:ring-2 focus-visible:ring-lavender"
                    >
                      {key && (
                        <img
                          src={CHAMPION_CENTERED_URL(key)}
                          alt=""
                          decoding="async"
                          className="absolute inset-0 h-full w-full object-cover object-center transition-[scale] duration-300 ease-out group-hover:scale-110 group-focus-visible:scale-110"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      )}
                      <span className="absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,var(--theme-bg)_100%)]" />
                      <span className="relative line-clamp-2 text-body font-semibold leading-tight text-lol-text-bright">
                        {getChampionName(champData, champion.championId)}
                      </span>
                      <span className="relative flex items-baseline justify-between gap-2 text-caption tabular-nums text-lol-text">
                        {champion.games} games
                        <QualityValue
                          tier={qualityTier("winRate", rate, winRateMode, champion.games)}
                          className="font-semibold"
                        >
                          {rate.toFixed(1)}%
                        </QualityValue>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <PanelNote
              failed={failed && !dashboard}
              what="champions"
              onRetry={onRetry}
              empty={dashboard ? "No games in this period." : null}
            />
          )}
        </HubCard>

        <HubCard title="Session best" to="/records" linkLabel="Personal Best">
          {sessionBest.length > 0 ? (
            <ol className="flex flex-col gap-4">
              {sessionBest.map((game) => (
                <li key={game.game_id}>
                  <Link
                    to={`/match/${game.game_id}`}
                    state={{ account: game.puuid }}
                    className="flex items-center gap-3 rounded-inner outline-none focus-visible:ring-2 focus-visible:ring-lavender"
                  >
                    <ChampionIcon
                      championId={game.champion_id}
                      size={44}
                      className="rounded-item"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-nav font-semibold text-lol-text-bright">
                        {getChampionName(champData, game.champion_id)}
                      </span>
                      <span className="text-caption tabular-nums text-lol-text">
                        {game.kills} / {game.deaths} / {game.assists}
                      </span>
                    </span>
                    <QualityValue
                      tier={qualityTier("score", game.score, null)}
                      className="text-title font-semibold tabular-nums"
                    >
                      {game.score?.toFixed(0)}
                    </QualityValue>
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState text="No rated games in the last session." />
          )}
        </HubCard>
      </div>

      <div
        className={`grid grid-cols-1 gap-[var(--theme-space-gap)] ${showAugments ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}
      >
        <HubCard title="Champions" scope={periodText} to="/champions" linkLabel="All champions">
          {best.length > 0 ? (
            <>
              <ChampionRows title="Best" rows={best} />
              <ChampionRows title="Worst" rows={worst} />
            </>
          ) : (
            <PanelNote
              failed={failed && !dashboard}
              what="champions"
              onRetry={onRetry}
              empty={
                !dashboard
                  ? null
                  : games === 0
                    ? "No games in this period."
                    : `No champion with ${MIN_CHAMPION_GAMES}+ games in this period.`
              }
            />
          )}
        </HubCard>

        {showAugments && (
          <HubCard title="Augments" scope={periodText} to="/augments" linkLabel="All augments">
            {augments ? (
              RARITIES.map((rarity) => {
                const rows = augments
                  .filter((a) => augmentData[a.augment_id]?.rarity === rarity.key)
                  .sort((a, b) => b.picks - a.picks)
                  .slice(0, 3);
                return (
                  <div key={rarity.key} className="mb-3 last:mb-0">
                    <h3 className={`mb-2 text-body font-semibold ${rarity.text}`}>
                      {rarity.label}
                    </h3>
                    {rows.length === 0 && <p className="text-body text-fg-subtle">None picked.</p>}
                    <div className="flex flex-col gap-2">
                      {rows.map((aug) => {
                        const name =
                          augmentData[aug.augment_id]?.name ?? `Augment ${aug.augment_id}`;
                        return (
                          <Link
                            key={aug.augment_id}
                            to={`/augments/${aug.augment_id}`}
                            className={ROW_LINK}
                          >
                            {/* The row is the link: the icon must not take the click */}
                            <span className="pointer-events-none flex">
                              <AugmentIcon augmentId={aug.augment_id} size={28} tip={false} />
                            </span>
                            <span className="min-w-0 flex-1 text-body font-semibold leading-tight text-lol-text-bright [overflow-wrap:anywhere]">
                              {name}
                            </span>
                            <span className="w-[4.5rem] whitespace-nowrap text-right text-body tabular-nums text-lol-text">
                              {aug.picks} picks
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            ) : (
              <PanelNote
                failed={augmentsError !== null}
                what="augments"
                onRetry={() => void refetchAugments()}
              />
            )}
          </HubCard>
        )}

        <HubCard title="Items" scope={periodText} to="/items" linkLabel="All items">
          {topItems.length > 0 ? (
            <div className="flex flex-col gap-2">
              {topItems.map((row) => {
                const rate = (row.wins / Math.max(1, row.picks)) * 100;
                const name = itemData[row.item_id]?.name ?? `Item ${row.item_id}`;
                return (
                  <Link key={row.item_id} to={`/items/${row.item_id}`} className={ROW_LINK}>
                    <span className="pointer-events-none flex">
                      <ItemIcon itemId={row.item_id} size={28} tip={false} />
                    </span>
                    <span className="min-w-0 flex-1 text-body font-semibold leading-tight text-lol-text-bright [overflow-wrap:anywhere]">
                      {name}
                    </span>
                    <span className="w-[4.5rem] whitespace-nowrap text-right text-body tabular-nums text-lol-text">
                      {row.picks} games
                    </span>
                    <QualityValue
                      tier={qualityTier("winRate", rate, winRateMode, row.picks)}
                      className="w-16 text-right text-body font-bold tabular-nums"
                    >
                      {rate.toFixed(1)}%
                    </QualityValue>
                  </Link>
                );
              })}
            </div>
          ) : (
            <PanelNote
              failed={itemsError !== null}
              what="items"
              onRetry={() => void refetchItems()}
              empty={itemRows ? "No build data yet." : null}
            />
          )}
        </HubCard>
      </div>

      <HubCard
        title="Friends"
        scope={`All accounts · ${periodText}`}
        to="/friends"
        linkLabel="All friends"
      >
        {friends && friends.length > 0 ? (
          <div className="grid grid-cols-1 gap-x-6 gap-y-2 md:grid-cols-2 xl:grid-cols-3">
            {friends.map((friend) => {
              const rate = (friend.wins / Math.max(1, friend.games)) * 100;
              return (
                <Link
                  key={friend.key}
                  to={`/friends/${encodeURIComponent(friend.key)}`}
                  state={{ homeQueue: queue ?? null }}
                  className="flex min-w-0 items-center gap-2 rounded-tile px-1.5 py-1 transition-colors hover:bg-white/[0.05]"
                >
                  <SummonerIcon iconId={friend.profileIcon} size={40} className="rounded-tile" />
                  <span className="min-w-0 flex-1 text-body font-semibold leading-tight text-lol-text-bright [overflow-wrap:anywhere]">
                    {friend.name}
                  </span>
                  <span className="whitespace-nowrap text-right text-body tabular-nums text-lol-text">
                    {friend.games} games
                  </span>
                  <QualityValue
                    tier={qualityTier("winRate", rate, winRateMode, friend.games)}
                    className="w-16 text-right text-body font-bold tabular-nums"
                  >
                    {rate.toFixed(1)}%
                  </QualityValue>
                </Link>
              );
            })}
          </div>
        ) : (
          <PanelNote
            failed={friendsError !== null}
            what="teammates"
            onRetry={() => void refetchFriends()}
            empty={friends ? "No frequent teammates yet." : null}
          />
        )}
      </HubCard>
    </div>
  );
}

const SESSION_ICONS = 40;

function SessionDetails({ session }: { session: HomeSession }) {
  const champions = useChampionData();
  const names = new Map(session.accounts.map((account) => [account.puuid, account.name]));
  return (
    // Takes the height left beside the last match; the list scrolls and never makes the panel taller
    <section className="flex min-h-48 w-full max-w-xl flex-1 flex-col gap-2 rounded-card border border-line bg-lol-card px-3 py-2">
      <h2 className="text-nav font-semibold text-lol-text-bright">
        {session.accounts.length ? "Session matches and accounts" : "Session matches"}
      </h2>
      <div className="relative flex-1">
        <div className="absolute inset-0 grid content-start gap-3 overflow-y-auto">
          {session.accounts.length > 0 && (
            <section aria-label="Session by account">
              <p className="mb-1 text-caption text-lol-text">
                A shared match counts once in the total, using the saved account’s result or another
                visible account’s if it’s hidden. Each account shows its own results.
              </p>
              <ul className="divide-y divide-line">
                {session.accounts.map(({ puuid, name, totals }) => (
                  <li
                    key={puuid}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-1 text-caption tabular-nums"
                  >
                    <span
                      className="min-w-0 flex-1 truncate font-semibold text-lol-text-bright"
                      title={name}
                    >
                      {name}
                    </span>
                    <span>
                      {totals.games} {totals.games === 1 ? "game" : "games"}
                    </span>
                    <span>
                      {totals.wins}W {totals.losses}L
                    </span>
                    <span>{formatPlaytime(totals.playedSec)}</span>
                    <span>
                      {totals.avgScore?.toFixed(1) ?? "—"} avg · {totals.ratedGames} rated
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <ol aria-label="Session matches" className="divide-y divide-line">
            {session.games.map((game) => (
              <li key={game.game_id}>
                <Link
                  to={`/match/${game.game_id}`}
                  state={{ account: game.puuid }}
                  className="flex items-center gap-2 rounded-item p-1.5 text-caption hover:bg-card-active focus-visible:outline-2"
                >
                  <ChampionIcon championId={game.champion_id} size={26} className="rounded-item" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-lol-text-bright">
                      {getChampionName(champions, game.champion_id)}
                    </span>
                    {names.has(game.puuid) && (
                      <span className="block truncate">{names.get(game.puuid)}</span>
                    )}
                  </span>
                  <time
                    className="tabular-nums"
                    dateTime={new Date(game.game_creation).toISOString()}
                  >
                    {new Date(game.game_creation).toLocaleTimeString("en-GB", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                  <span>{game.is_remake ? "Remake" : game.win ? "Win" : "Loss"}</span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

// The card "Copy as image" copies for the last session
function SessionCard({
  session,
  best,
  scope,
}: {
  session: HomeSession;
  best?: FormGame;
  scope: string;
}) {
  const champData = useChampionData();
  const { games, totals } = session;
  const counted = games.filter((game) => !game.is_remake);
  const sum = (pick: (game: FormGame) => number) =>
    counted.reduce((total, game) => total + pick(game), 0);
  return (
    <>
      <div className="flex items-baseline justify-between gap-4">
        <div className="text-headline font-bold text-lol-text-bright">{sessionDate(session)}</div>
        <div className="text-body">
          {scope}
          {session.truncated ? " · Partial session" : ""}
        </div>
      </div>
      <ShareStats
        stats={[
          { label: "Games", value: games.length },
          { label: "Record", value: `${totals.wins}W ${totals.losses}L` },
          {
            label: "KDA",
            value: counted.length
              ? kdaRatio(
                  sum((g) => g.kills),
                  sum((g) => g.deaths),
                  sum((g) => g.assists),
                )
              : "—",
          },
          {
            label: `Average rating · ${totals.ratedGames} rated`,
            value: totals.avgScore?.toFixed(1) ?? "—",
          },
          { label: "Time played", value: formatPlaytime(totals.playedSec) },
        ]}
      />
      <div className="mt-4 flex flex-wrap gap-2">
        {[...games]
          .slice(0, SESSION_ICONS)
          .reverse()
          .map((game) => (
            <div key={game.game_id} className="flex w-11 flex-col items-center gap-1">
              <ChampionIcon
                championId={game.champion_id}
                size={44}
                className={`rounded-tile border-2 ${game.is_remake ? "border-line" : game.win ? "border-positive" : "border-negative"}`}
              />
              <span className="text-caption tabular-nums">
                {game.is_remake ? "—" : (game.score?.toFixed(0) ?? "—")}
              </span>
            </div>
          ))}
      </div>
      {best?.score != null && (
        <div className="mt-3 text-body">
          Best game:{" "}
          <b className="text-lol-text-bright">{getChampionName(champData, best.champion_id)}</b>{" "}
          {best.kills} / {best.deaths} / {best.assists}, rating {best.score.toFixed(0)}
        </div>
      )}
    </>
  );
}

// "12 December 2026", or "12 December 2026 – 13 December 2026" for a session over midnight
function sessionDate({ games, endMs }: HomeSession): string {
  const day = (ms: number) =>
    new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const from = day(games[games.length - 1].game_creation);
  const to = day(endMs ?? gameEndedAt(games[0]));
  return from === to ? to : `${from} – ${to}`;
}

// Loading, failed or empty: what a panel shows instead of its rows
function PanelNote({
  failed,
  what,
  onRetry,
  empty = null,
}: {
  failed: boolean;
  what: string;
  onRetry: () => void;
  empty?: string | null;
}) {
  if (!failed) return empty ? <EmptyState text={empty} /> : <LoadingSkeleton rows={3} />;
  return (
    <div role="status" className="text-body text-lol-text">
      Could not load {what}.
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="ml-1 text-lol-crimson-bright"
        onClick={onRetry}
      >
        Retry
      </Button>
    </div>
  );
}

function MatchFigure({
  label,
  value,
  tier = null,
}: {
  label: string;
  value: string;
  tier?: QualityTier | null;
}) {
  return (
    <div className="rounded-tile border border-line bg-bg-base/60 px-3 py-2 backdrop-blur-md">
      <div className="text-caption text-lol-text">{label}</div>
      <QualityValue
        tier={tier}
        className={`font-display text-section font-bold tabular-nums ${tier ? "" : "text-lol-text-bright"}`}
      >
        {value}
      </QualityValue>
    </div>
  );
}
