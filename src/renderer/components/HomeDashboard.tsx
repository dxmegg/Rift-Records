import { useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, CircleHelp } from "lucide-react";
import type {
  AccountListItem,
  HomeAccountFilter,
  HomeDashboardPayload,
  HomeTimePeriod,
} from "../../shared/api";
import {
  modeLabel,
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
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import {
  formatCompact,
  formatNumber,
  formatPlaytime,
  formatTimeAgo,
  gameEndedAt,
  kdaRatio,
} from "../lib/format";
import { breakdown, latestSession, uniqueGames } from "../lib/matchSessions";
import { type QualityTier, qualityTier } from "../lib/quality";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { parseAugmentIds } from "./AugmentGrid";
import AugmentIcon from "./AugmentIcon";
import ChampionIcon from "./ChampionIcon";
import { CountUp } from "./CountUp";
import { EmptyState } from "./EmptyState";
import { FilterChip } from "./FilterChip";
import ItemIcon from "./ItemIcon";
import { QualityValue } from "./QualityValue";
import SummonerIcon from "./SummonerIcon";

const TIME_PERIODS: HomeTimePeriod[] = ["24h", "7d", "30d", "full"];

const MODES: Array<{ label: string; queue: number | undefined }> = [
  { label: "All", queue: undefined },
  { label: "Ranked", queue: QUEUE_SCOPE_RANKED },
  { label: "Normal", queue: QUEUE_SCOPE_NORMAL },
  { label: "Arena", queue: QUEUE_SCOPE_ARENA },
  { label: "ARAM", queue: QUEUE_SCOPE_ARAM },
  { label: "Mayhem", queue: QUEUE_SCOPE_MAYHEM },
];

const LINK_BUTTON =
  "h-auto border-lol-border py-1 text-caption font-semibold text-lol-text-bright hover:border-lol-crimson/50 hover:bg-transparent";

const TRACK_GAMES = 30;
const MIN_CHAMPION_GAMES = 3;
const MIN_AUGMENT_PICKS = 5;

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

// Win rate steps follow the Mayhem view; ALL mixes modes and gets no colour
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
      <CardHeader className="mb-3 flex-wrap gap-2">
        <CardTitle className="flex items-baseline gap-2 whitespace-nowrap font-display text-body font-bold uppercase tracking-widest text-lol-crimson-bright">
          {title}
          {scope && (
            <span className="font-sans font-normal normal-case tracking-normal text-fg-subtle">
              {scope}
            </span>
          )}
        </CardTitle>
        <div className="flex items-center gap-4">
          {aside}
          <Button
            asChild
            variant="ghost"
            className="h-auto p-0 text-title font-semibold text-lol-text hover:bg-transparent hover:text-lol-crimson"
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
      className={`inline-flex items-center gap-0.5 whitespace-nowrap text-caption font-bold ${diff > 0 ? "text-lol-win" : "text-lol-loss-text"}`}
    >
      <Icon className="size-3.5" aria-label={diff > 0 ? "Up" : "Down"} />
      {text}
      <span className="ml-1 font-normal text-fg-subtle">vs all time</span>
    </span>
  );
}

function StatTile({
  label,
  value,
  quality,
  note,
  hover,
  action,
  children,
}: {
  label: string;
  value: string;
  quality?: QualityTier | null;
  note?: string;
  hover?: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Card
      title={hover}
      className="app-tile min-w-0 rounded-[var(--tile-radius)] px-4 py-3 text-center"
    >
      {/* The help button floats, so the title stays centred */}
      <div className="relative flex items-center justify-center">
        <CardTitle className="font-display text-label font-bold uppercase tracking-widest text-lol-crimson-bright">
          {label}
        </CardTitle>
        {action && <div className="absolute -right-1 -top-0.5">{action}</div>}
      </div>
      <CardContent>
        <QualityValue
          tier={quality ?? null}
          className={`mt-1 block font-display text-section font-bold leading-tight tabular-nums 2xl:text-headline ${quality ? "" : "text-lol-text-bright"}`}
        >
          {value === "—" ? value : <CountUp value={value} />}
        </QualityValue>
        <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 text-caption leading-tight empty:hidden">
          {children}
        </div>
        {note && <div className="mt-1 text-body leading-tight text-lol-text">{note}</div>}
      </CardContent>
    </Card>
  );
}

function RatingHelp() {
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
        className="w-72 max-w-[calc(100vw-16px)] space-y-2"
        collisionPadding={8}
      >
        <p className="font-semibold">How Rift Rating works</p>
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
      <div className="flex items-stretch gap-1">
        {games.map((game) => {
          const v = value(game);
          const label = `${getChampionName(champData, game.champion_id)} · ${game.win ? "Win" : "Loss"} · ${game.kills}/${game.deaths}/${game.assists} · ${metric} ${v == null ? "n/a" : format(v)} · ${formatTimeAgo(gameEndedAt(game))}${recordIds.has(game.game_id) ? " · New record" : ""}`;
          return (
            <Tooltip key={game.game_id}>
              <TooltipTrigger asChild>
                <Link
                  to={`/match/${game.game_id}`}
                  aria-label={label}
                  className={`group flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-tile px-0.5 py-1 transition-colors hover:bg-white/[0.12] ${shaded && sessionIds.has(game.game_id) ? "bg-white/[0.06]" : ""}`}
                >
                  <span className="flex h-32 w-full items-end justify-center">
                    <i
                      className={`grow-y block w-full max-w-4 rounded-t-tile ${
                        v == null
                          ? "border border-dashed border-lol-border"
                          : game.win
                            ? "bg-lol-win"
                            : "bg-lol-loss"
                      }`}
                      style={{ height: v == null ? "12%" : `${Math.max(3, (v / max) * 100)}%` }}
                    />
                  </span>
                  <ChampionIcon
                    championId={game.champion_id}
                    size={28}
                    className={`max-w-full rounded-tile transition-transform duration-150 ease-out group-hover:scale-125 ${recordIds.has(game.game_id) ? "record-frame-ring" : ""}`}
                  />
                </Link>
              </TooltipTrigger>
              <TooltipContent>{label}</TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </HubCard>
  );
}

// A game from the last session worth opening; a new record wears the gold prestige frame
function Highlight({
  gameId,
  championId,
  label,
  value,
  record = false,
}: {
  gameId: number;
  championId: number;
  label: string;
  value: string;
  record?: boolean;
}) {
  return (
    <Link
      to={`/match/${gameId}`}
      className={`flex items-center gap-2 rounded-tile border bg-black/40 px-2.5 py-1 text-caption text-lol-text-bright transition-colors ${record ? "record-frame" : "border-lol-border hover:border-lol-crimson/50"}`}
    >
      <ChampionIcon championId={championId} size={20} className="rounded-tile" />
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
      <h3 className="mb-2 text-body font-semibold uppercase tracking-wider text-fg-subtle">
        {title}
      </h3>
      <div className="flex flex-col gap-2">
        {rows.map((champion) => {
          const name = getChampionName(champData, champion.championId);
          return (
            <div key={champion.championId} className="flex items-center gap-2.5">
              <ChampionIcon championId={champion.championId} size={32} className="rounded-tile" />
              <span
                title={name}
                className="min-w-0 flex-1 truncate text-title font-semibold text-lol-text-bright"
              >
                {name}
              </span>
              <span className="w-[4.5rem] whitespace-nowrap text-right text-body tabular-nums text-lol-text">
                {champion.games} games
              </span>
              <QualityValue
                tier={qualityTier("winRate", champion.winRate * 100, mode, champion.games)}
                games={champion.games}
                className="w-16 text-right text-title font-semibold tabular-nums"
              >
                {(champion.winRate * 100).toFixed(1)}%
              </QualityValue>
            </div>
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
  failed,
  onRetry,
  savedAccounts,
}: {
  account: HomeAccountFilter;
  queue: number | undefined;
  onQueueChange: (queue: number | undefined) => void;
  timePeriod: HomeTimePeriod;
  onTimePeriodChange: (period: HomeTimePeriod) => void;
  dashboard: HomeDashboardPayload | null;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  savedAccounts: AccountListItem[];
}) {
  const champData = useChampionData();
  const augmentData = useAugmentData(undefined);
  const itemData = useItemData(undefined);
  const isMayhem = useActiveMode()[0] === "mayhem";
  const winRateMode = useWinRateMode();

  // The session, the form track, records and the deltas ignore the period toggle
  const {
    data: full,
    error: fullError,
    refetch: refetchFull,
  } = useScopedIpc(() => window.api.getHomeDashboard(account, "full", queue), [account, queue]);
  const {
    data: lastMatch,
    loading: lastMatchLoading,
    error: lastMatchError,
    refetch: refetchLastMatch,
  } = useScopedIpc(
    async () => (await window.api.getHomeMatchList(account, queue, 1)).matches[0] ?? null,
    [account, queue],
  );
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
    async () =>
      [...(await window.api.getTeammateStats(queue, "friends", timePeriod))]
        .sort((a, b) => b.games - a.games)
        .slice(0, 6),
    [queue, timePeriod],
  );

  const selectedAccount = savedAccounts.find((item) => item.puuid === account);
  const periodText = timePeriod === "full" ? "All time" : `Last ${timePeriod}`;

  const summary = dashboard?.summary;
  const allTime = full?.summary;
  const games = summary?.totalGames ?? 0;
  const wins = summary?.wins ?? 0;
  const losses = summary?.losses ?? 0;
  const remakes = summary?.remakes ?? 0;
  const winRate = games > 0 ? (wins / games) * 100 : 0;
  const avgKda = summary?.avgKda ?? 0;
  const score = summary?.avgScore ?? null;
  const damage = summary?.statsEligibleGames ? summary.avgDamageDealt : null;
  // Under Full the period is all time, so there is nothing to compare
  const base = timePeriod !== "full" && games > 0 && allTime?.totalGames ? allTime : null;
  const streak = allTime?.recentStreak ?? 0;

  const form = uniqueGames(allTime?.recentForm ?? []);
  // shortcut: a session longer than the 250 games the query returns is cut there, raise the
  // limit if a real session ever gets that long
  const session = latestSession(form);
  const sessionIds = new Set(session.map((g) => g.game_id));
  const sessionWins = session.filter((g) => g.win).length;
  const scored = session.flatMap((g) => (g.score == null ? [] : [g.score]));
  const sessionScore = scored.length ? scored.reduce((a, b) => a + b, 0) / scored.length : null;
  const broken = BROKEN_RECORDS.flatMap(([key, label]) => {
    const record = full?.records[key];
    return record && sessionIds.has(record.gameId) ? [{ label, ...record }] : [];
  });
  const heroGame = [...session].sort((a, b) => (b.score ?? -1) - (a.score ?? -1))[0];
  let winRun = 0;
  let bestRun = 0;
  for (const g of session) {
    winRun = g.win ? winRun + 1 : 0;
    bestRun = Math.max(bestRun, winRun);
  }
  const recordIds = new Set(broken.map((record) => record.gameId));
  // All queues split by mode, one queue by day; a single row would only repeat the record above
  const byMode = queue === undefined;
  const split = breakdown(session, (g) =>
    byMode
      ? modeLabel(g.queue_id)
      : new Date(g.game_creation).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
  );
  if (byMode) split.sort((a, b) => b.wins + b.losses - (a.wins + a.losses));
  const heroKey = heroGame ? champData[heroGame.champion_id]?.key : undefined;

  const ranked = (dashboard?.topChampions ?? [])
    .filter((c) => c.games >= MIN_CHAMPION_GAMES)
    .sort((a, b) => b.winRate - a.winRate || b.games - a.games);
  const best = ranked.slice(0, 4);
  // Never the same champion in both lists
  const worst = ranked.slice(Math.max(4, ranked.length - 4)).reverse();
  const topItems = mergeItemsByName(itemRows ?? [], (id) => getItemName(itemData, id)).slice(0, 10);
  // Only Mayhem and Arena have augments
  const showAugments = isMayhem || augments === null || augments.length > 0;

  return (
    <div className="flex min-h-full w-full flex-col gap-4 [&>*]:shrink-0">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {selectedAccount && (
            <SummonerIcon
              iconId={selectedAccount.profileIconId ?? null}
              size={48}
              className="rounded-card border border-lol-border bg-lol-dark object-cover"
            />
          )}
          <h1 className="min-w-0 font-display text-headline font-bold leading-tight text-lol-text-bright [overflow-wrap:anywhere]">
            {account === "all" ? "All Accounts" : selectedAccount?.gameName || "Selected account"}
          </h1>
          <span className="text-body text-lol-text">
            {account === "all"
              ? `${savedAccounts.length} ${savedAccounts.length === 1 ? "account" : "accounts"} tracked`
              : selectedAccount?.tagLine && `#${selectedAccount.tagLine}`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div role="status" className="text-body text-lol-text">
            {failed && (
              <>
                {dashboard ? "Could not refresh. Showing last results." : "Could not load Home."}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="ml-1 text-lol-crimson-bright"
                  onClick={onRetry}
                >
                  Retry
                </Button>
              </>
            )}
          </div>
          <div className="flex gap-1" role="group" aria-label="Statistics period">
            {TIME_PERIODS.map((period) => (
              <FilterChip
                key={period}
                active={period === timePeriod}
                onClick={() => onTimePeriodChange(period)}
              >
                {period === "full" ? "Full" : period}
              </FilterChip>
            ))}
          </div>
          {/* Mayhem pins the queue for the whole app, so there is nothing to choose */}
          {isMayhem ? (
            <span className="font-display text-caption font-bold uppercase tracking-widest text-lol-text-bright">
              ARAM Mayhem
            </span>
          ) : (
            <div className="flex flex-wrap gap-1" role="group" aria-label="Mode">
              {MODES.map((m) => (
                <FilterChip
                  key={m.label}
                  active={m.queue === queue}
                  onClick={() => onQueueChange(m.queue)}
                >
                  {m.label}
                </FilterChip>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="relative overflow-hidden rounded-card border border-lol-border/70">
          {heroKey && (
            <img
              key={heroKey}
              src={CHAMPION_SPLASH_URL(heroKey)}
              alt=""
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover object-[50%_22%] opacity-60"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          )}
          <div className="absolute inset-0 bg-[linear-gradient(90deg,var(--theme-bg-deep)_20%,transparent_90%)]" />
          <div className="relative flex h-full min-h-64 flex-col justify-center gap-5 p-6">
            {session.length > 0 ? (
              <>
                <div>
                  <h2 className="font-display text-headline font-bold text-lol-text-bright">
                    Last session
                  </h2>
                  <p className="text-body text-lol-text">
                    {sessionDate(session)} · {formatTimeAgo(gameEndedAt(session[0]))} ·{" "}
                    {session.length} {session.length === 1 ? "game" : "games"} ·{" "}
                    {formatPlaytime(session.reduce((sum, g) => sum + g.game_duration, 0))} played
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
                  <div>
                    <div className="whitespace-nowrap font-display text-display font-bold leading-none tabular-nums">
                      <span className="text-lol-win">{sessionWins}W</span>{" "}
                      <span className="text-lol-loss-text">{session.length - sessionWins}L</span>
                    </div>
                    <div className="mt-1 text-caption text-lol-text">Record</div>
                  </div>
                  <div>
                    <div className="flex items-baseline gap-3">
                      <QualityValue
                        tier={qualityTier("score", sessionScore, null)}
                        className="font-display text-display font-bold leading-none tabular-nums"
                      >
                        {sessionScore === null ? "—" : sessionScore.toFixed(0)}
                      </QualityValue>
                      <Delta
                        diff={
                          sessionScore !== null && allTime?.avgScore != null
                            ? sessionScore - allTime.avgScore
                            : null
                        }
                        format={(v) => v.toFixed(1)}
                      />
                    </div>
                    <div className="mt-1 text-caption text-lol-text">Average Rift Rating</div>
                  </div>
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
                          className="flex h-1.5 overflow-hidden rounded-full bg-lol-loss"
                        >
                          <i
                            className="grow-x block bg-lol-win"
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
                          <span title="Average Rift Rating">
                            {row.avgScore === null ? "—" : row.avgScore.toFixed(0)}
                          </span>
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
                        championId={record.championId}
                        label={`New record: ${record.label}`}
                        value={formatNumber(record.value)}
                        record
                      />
                    </li>
                  ))}
                  {session.length > 1 && heroGame?.score != null && (
                    <li>
                      <Highlight
                        gameId={heroGame.game_id}
                        championId={heroGame.champion_id}
                        label={`Best game: ${getChampionName(champData, heroGame.champion_id)}`}
                        value={heroGame.score.toFixed(0)}
                      />
                    </li>
                  )}
                  {bestRun >= 3 && (
                    <li className="px-1 text-caption text-lol-text">
                      <b className="font-semibold tabular-nums text-lol-win">{bestRun}</b> wins in a
                      row
                    </li>
                  )}
                </ul>
              </>
            ) : (
              <div className="text-body text-lol-text" role="status">
                {full
                  ? "No matches yet. Your first game shows up here when it ends."
                  : fullError
                    ? "Could not load your last session."
                    : "Loading your last session…"}
                {fullError && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="ml-1 text-lol-crimson-bright"
                    onClick={() => void refetchFull()}
                  >
                    Retry
                  </Button>
                )}
              </div>
            )}
          </div>
        </section>

        <HubCard
          title="Last match"
          to={lastMatch ? `/match/${lastMatch.game_id}` : "/match-history"}
          linkLabel="Open match"
        >
          {lastMatch ? (
            <div className="flex flex-1 flex-col justify-center gap-6">
              <div className="flex items-center gap-4">
                <ChampionIcon
                  championId={lastMatch.champion_id}
                  size={72}
                  className={`rounded-card border-2 ${lastMatch.is_remake ? "border-lol-border" : lastMatch.win ? "border-lol-win/70" : "border-lol-loss/70"}`}
                />
                <div className="min-w-0">
                  <div className="truncate font-display text-section font-bold leading-tight text-lol-text-bright">
                    {getChampionName(champData, lastMatch.champion_id)}
                  </div>
                  <div
                    className={`text-body font-semibold ${lastMatch.is_remake ? "text-lol-text" : lastMatch.win ? "text-lol-win" : "text-lol-loss-text"}`}
                  >
                    {lastMatch.is_remake ? "Remake" : lastMatch.win ? "Victory" : "Defeat"}
                    {lastMatch.score_badge && (
                      <span
                        className={`ml-2 rounded-full px-2 py-px text-label font-bold tracking-wider ${
                          lastMatch.score_badge === "MVP"
                            ? "prestige-badge"
                            : "border border-lol-crimson text-lol-crimson-bright"
                        }`}
                      >
                        {lastMatch.score_badge}
                      </span>
                    )}
                  </div>
                  <div className="text-caption text-lol-text">
                    {formatPlaytime(lastMatch.game_duration)} ·{" "}
                    {formatTimeAgo(gameEndedAt(lastMatch))}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <div className="whitespace-nowrap font-display text-headline font-bold leading-none tabular-nums text-lol-text-bright">
                  {lastMatch.kills}
                  <span className="text-fg-subtle"> / </span>
                  <span className="text-lol-loss-text">{lastMatch.deaths}</span>
                  <span className="text-fg-subtle"> / </span>
                  {lastMatch.assists}
                  <span className="ml-3 text-caption font-normal text-lol-text">
                    {kdaRatio(lastMatch.kills, lastMatch.deaths, lastMatch.assists)} KDA
                  </span>
                </div>
                <div className="flex gap-1.5">
                  {parseAugmentIds(lastMatch.augment_ids).map((augmentId) => (
                    <AugmentIcon
                      key={augmentId}
                      augmentId={augmentId}
                      size={32}
                      patch={lastMatch.game_version}
                    />
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <MatchFigure label="Damage" value={formatCompact(lastMatch.total_damage_dealt)} />
                <MatchFigure label="Gold" value={formatCompact(lastMatch.gold_earned)} />
                <MatchFigure
                  label="Rift Rating"
                  value={lastMatch.score != null ? lastMatch.score.toFixed(0) : "—"}
                  tier={qualityTier("score", lastMatch.score, null)}
                />
              </div>
            </div>
          ) : (
            <PanelNote
              failed={lastMatchError !== null}
              what="the last match"
              onRetry={() => void refetchLastMatch()}
              empty={lastMatchLoading ? null : "No match to show."}
            />
          )}
        </HubCard>
      </div>

      <div
        role="group"
        aria-label={`Statistics, ${periodText}`}
        aria-busy={loading}
        className={`grid grid-cols-2 gap-3 transition-opacity duration-150 ease-out md:grid-cols-3 xl:grid-cols-5 ${loading ? "opacity-75" : ""}`}
      >
        <StatTile
          label="Matches"
          value={dashboard ? formatNumber(games) : "—"}
          hover={
            remakes > 0
              ? `+${formatNumber(remakes)} ${remakes === 1 ? "remake" : "remakes"} not counted`
              : undefined
          }
        >
          {base && (
            <span className="text-body text-lol-text">
              of {formatNumber(base.totalGames)} all time
            </span>
          )}
        </StatTile>
        <StatTile
          label="Win rate"
          value={games > 0 ? `${winRate.toFixed(1)}%` : "—"}
          quality={games > 0 ? qualityTier("winRate", winRate, winRateMode, games) : null}
          note={games > 0 ? `${formatNumber(wins)}W ${formatNumber(losses)}L` : undefined}
        >
          <Delta
            diff={base ? winRate - (base.wins / base.totalGames) * 100 : null}
            format={(v) => `${v.toFixed(1)} pts`}
          />
          {Math.abs(streak) >= 2 && (
            <span className={`text-caption ${streak > 0 ? "text-lol-win" : "text-lol-loss-text"}`}>
              Now on a {Math.abs(streak)}-game {streak > 0 ? "win" : "loss"} streak
            </span>
          )}
        </StatTile>
        <StatTile
          label="Avg KDA"
          value={games > 0 ? avgKda.toFixed(2) : "—"}
          quality={games > 0 ? qualityTier("kda", avgKda, isMayhem ? "mayhem" : null) : null}
          note={
            summary && games > 0
              ? `${summary.avgKills.toFixed(1)} / ${summary.avgDeaths.toFixed(1)} / ${summary.avgAssists.toFixed(1)}`
              : undefined
          }
        >
          <Delta diff={base ? avgKda - base.avgKda : null} format={(v) => v.toFixed(2)} />
        </StatTile>
        <StatTile
          label="Rift Rating"
          value={score === null ? "—" : score.toFixed(0)}
          quality={qualityTier("score", score, null)}
          action={<RatingHelp />}
        >
          <Delta
            diff={score !== null && base?.avgScore != null ? score - base.avgScore : null}
            format={(v) => v.toFixed(1)}
          />
        </StatTile>
        <StatTile
          label="Damage / game"
          value={damage === null ? "—" : formatCompact(damage)}
          note={
            damage === null || !summary
              ? undefined
              : `${formatCompact(summary.avgDamageTaken)} taken`
          }
        >
          <Delta
            diff={damage !== null && base ? damage - base.avgDamageDealt : null}
            format={formatCompact}
          />
        </StatTile>
      </div>

      {form.length > 0 && (
        <FormTrack
          games={form.slice(0, TRACK_GAMES).reverse()}
          sessionIds={sessionIds}
          recordIds={recordIds}
        />
      )}

      <div
        className={`grid grid-cols-1 gap-4 ${showAugments ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}
      >
        <HubCard title="Champions" scope={periodText} to="/champions" linkLabel="All champions">
          {best.length > 0 ? (
            <>
              <ChampionRows title="Best" rows={best} />
              <ChampionRows title="Worst" rows={worst} />
            </>
          ) : (
            <EmptyState
              text={
                !dashboard
                  ? "Loading champions…"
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
                  .filter(
                    (a) =>
                      augmentData[a.augment_id]?.rarity === rarity.key &&
                      a.picks >= MIN_AUGMENT_PICKS,
                  )
                  .sort((a, b) => b.wins / b.picks - a.wins / a.picks || b.picks - a.picks)
                  .slice(0, 3);
                return (
                  <div key={rarity.key} className="mb-3 last:mb-0">
                    <h3
                      className={`mb-2 text-body font-semibold uppercase tracking-wider ${rarity.text}`}
                    >
                      {rarity.label}
                    </h3>
                    {rows.length === 0 && (
                      <p className="text-body text-fg-subtle">
                        None with {MIN_AUGMENT_PICKS}+ picks.
                      </p>
                    )}
                    <div className="flex flex-col gap-2">
                      {rows.map((aug) => {
                        const rate = (aug.wins / aug.picks) * 100;
                        const name =
                          augmentData[aug.augment_id]?.name ?? `Augment ${aug.augment_id}`;
                        return (
                          <div key={aug.augment_id} className="flex items-center gap-2.5">
                            <AugmentIcon augmentId={aug.augment_id} size={28} />
                            <span
                              title={name}
                              className="min-w-0 flex-1 text-title font-semibold leading-tight text-lol-text-bright [overflow-wrap:anywhere]"
                            >
                              {name}
                            </span>
                            <span className="w-[4.5rem] whitespace-nowrap text-right text-body tabular-nums text-lol-text">
                              {aug.picks} picks
                            </span>
                            <QualityValue
                              tier={qualityTier("winRate", rate, winRateMode, aug.picks)}
                              games={aug.picks}
                              className="w-16 text-right text-title font-semibold tabular-nums"
                            >
                              {rate.toFixed(1)}%
                            </QualityValue>
                          </div>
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
                  <div key={row.item_id} className="flex items-center gap-2.5">
                    <ItemIcon itemId={row.item_id} size={32} />
                    <span
                      title={name}
                      className="min-w-0 flex-1 text-title font-semibold leading-tight text-lol-text-bright [overflow-wrap:anywhere]"
                    >
                      {name}
                    </span>
                    <span className="w-[4.5rem] whitespace-nowrap text-right text-body tabular-nums text-lol-text">
                      {row.picks} games
                    </span>
                    <QualityValue
                      tier={qualityTier("winRate", rate, winRateMode, row.picks)}
                      games={row.picks}
                      className="w-16 text-right text-title font-semibold tabular-nums"
                    >
                      {rate.toFixed(1)}%
                    </QualityValue>
                  </div>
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
                  className="flex min-w-0 items-center gap-2 rounded-tile px-1.5 py-1 transition-colors hover:bg-white/[0.05]"
                >
                  <SummonerIcon iconId={friend.profileIcon} size={32} className="rounded-tile" />
                  <span
                    title={friend.name}
                    className="min-w-0 flex-1 text-title font-semibold leading-tight text-lol-text-bright [overflow-wrap:anywhere]"
                  >
                    {friend.name}
                  </span>
                  <span className="whitespace-nowrap text-right text-body tabular-nums text-lol-text">
                    {friend.games} games
                  </span>
                  <QualityValue
                    tier={qualityTier("winRate", rate, winRateMode, friend.games)}
                    games={friend.games}
                    className="w-16 text-right text-title font-semibold tabular-nums"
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

// "12 December 2026", or "12 December 2026 – 13 December 2026" for a session over midnight
function sessionDate(newestFirst: FormGame[]): string {
  const day = (ms: number) =>
    new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const from = day(newestFirst[newestFirst.length - 1].game_creation);
  const to = day(newestFirst[0].game_creation);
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
  if (!failed) return <EmptyState text={empty ?? `Loading ${what}…`} />;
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
    <div>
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
