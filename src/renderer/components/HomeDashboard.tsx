import { CountUp } from "./CountUp";
import { useState } from "react";
import { type QualityTier, qualityTier, scoreClass } from "../lib/quality";
import { QualityValue } from "./QualityValue";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { CircleHelp } from "lucide-react";
import { useActiveMode } from "../hooks/useActiveMode";
import { useDevMode } from "../hooks/useDevMode";
import type {
  AccountListItem,
  AugmentStats,
  HomeAccountFilter,
  OwnedItemStats,
  HomeDashboardPayload,
  HomeTimePeriod,
  LiveGameData,
  LiveSessionData,
} from "../../shared/api";
import {
  QUEUE_SCOPE_ARAM,
  QUEUE_SCOPE_ARENA,
  QUEUE_SCOPE_MAYHEM,
  QUEUE_SCOPE_NORMAL,
  QUEUE_SCOPE_RANKED,
} from "../../shared/queues";
import {
  getChampionName,
  getItemName,
  useAugmentData,
  useChampionData,
  useItemData,
} from "../hooks/useChampions";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { useLiveGame } from "../hooks/useLiveGame";
import { useScopedIpc } from "../hooks/useIpc";
import { PRESENCE_LABEL } from "./live/ClientState";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { formatCompact, formatNumber, formatTimeAgo, gameEndedAt } from "../lib/format";
import { recentScores } from "../lib/trendStats";
import WinRateBar from "./WinRateBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import AugmentIcon from "./AugmentIcon";
import { Hint } from "./Hint";
import { parseAugmentIds } from "./AugmentGrid";
import ChampionIcon from "./ChampionIcon";
import ItemIcon from "./ItemIcon";
import SummonerIcon from "./SummonerIcon";
import { mergeItemsByName } from "../../shared/item-merge";

const TIME_PERIODS: HomeTimePeriod[] = ["24h", "7d", "30d", "full"];

const MODES: Array<{ label: string; queue: number | undefined }> = [
  { label: "All", queue: undefined },
  { label: "Ranked", queue: QUEUE_SCOPE_RANKED },
  { label: "Normal", queue: QUEUE_SCOPE_NORMAL },
  { label: "Arena", queue: QUEUE_SCOPE_ARENA },
  { label: "ARAM", queue: QUEUE_SCOPE_ARAM },
  { label: "Mayhem", queue: QUEUE_SCOPE_MAYHEM },
];

const MILESTONES = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];

const LIVE_MODE_LABEL: Record<string, string> = {
  KIWI: "ARAM Mayhem",
  ARAM: "ARAM",
  CLASSIC: "Classic",
};

const LABEL = "font-display text-label font-bold uppercase tracking-widest text-lol-text";
const LINK_BUTTON =
  "h-auto border-lol-border py-1 text-caption font-semibold text-lol-text-bright hover:border-lol-crimson/50 hover:bg-transparent";

const compact = formatCompact;

function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}m ${Math.floor(seconds % 60)}s`;
}

// game_version looks like "16.5.123.4567"; the patch is the first two segments
function patchOf(version: string | null | undefined): string | null {
  if (!version) return null;
  const [major, minor] = version.split(".");
  return minor ? `${major}.${minor}` : major;
}

// What a hero tile's mini chart shows. Every chart carries a caption so it never reads as a bare line.
// `domain` is the fixed value range of the chart: without it every series would be stretched to fill
// the tile and a 40% and a 70% win rate would look identical.
type TileChart =
  | {
      kind: "line";
      values: Array<number | null>;
      domain: [number, number];
      reference?: number;
      caption: string;
    }
  | {
      kind: "bars";
      values: Array<number | null>;
      domain: [number, number];
      reference?: number;
      caption: string;
    }
  | { kind: "results"; results: boolean[]; caption: string }
  | {
      kind: "split";
      a: number;
      b: number;
      aLabel: string;
      bLabel: string;
      aBar: string;
      aText: string;
      bBar: string;
      bText: string;
      caption: string;
    };

const CHART_W = 120;
const CHART_H = 34;

function TileChartView({ chart, color }: { chart: TileChart; color: string }) {
  if (chart.kind === "results") {
    return (
      <div className="flex h-[34px] items-end gap-[3px]" aria-hidden="true">
        {chart.results.map((win, i) => (
          <i
            key={i}
            className={`grow-y block flex-1 rounded-item hover:brightness-125 ${win ? "h-full bg-lol-win" : "h-[55%] bg-lol-loss"}`}
          />
        ))}
      </div>
    );
  }
  if (chart.kind === "split") {
    const total = Math.max(1e-9, chart.a + chart.b);
    return (
      <div className="flex h-[34px] flex-col justify-end gap-1.5" aria-hidden="true">
        <div className="flex h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
          <i
            className={`block h-full ${chart.aBar}`}
            style={{ width: `${(chart.a / total) * 100}%` }}
          />
          <i
            className={`block h-full ${chart.bBar}`}
            style={{ width: `${(chart.b / total) * 100}%` }}
          />
        </div>
        <div className="flex justify-between text-caption font-bold">
          <span className={chart.aText}>{chart.aLabel}</span>
          <span className={chart.bText}>{chart.bLabel}</span>
        </div>
      </div>
    );
  }

  const points = chart.values
    .map((v, i) => ({ v, i }))
    .filter((p): p is { v: number; i: number } => p.v != null);
  if (points.length < (chart.kind === "line" ? 2 : 1)) return <div className="h-[34px]" />;
  const [min, max] = chart.domain;
  const range = max - min || 1;
  const n = chart.values.length;
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * CHART_W : 0);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const y = (v: number) => CHART_H - 3 - ((clamp(v) - min) / range) * (CHART_H - 6);
  const refY = chart.reference != null ? y(chart.reference) : null;
  const refLine =
    refY != null ? (
      <line
        x1="0"
        x2={CHART_W}
        y1={refY}
        y2={refY}
        stroke="white"
        strokeOpacity="0.45"
        strokeDasharray="3 3"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
    ) : null;

  if (chart.kind === "bars") {
    const barW = CHART_W / n;
    return (
      <svg
        aria-hidden="true"
        className="h-[34px] w-full"
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        preserveAspectRatio="none"
      >
        {points.map(({ v, i }) => {
          const above = chart.reference == null || v >= chart.reference;
          return (
            <rect
              key={i}
              x={i * barW + barW * 0.15}
              width={barW * 0.7}
              y={y(v)}
              height={Math.max(1.5, CHART_H - 1 - y(v))}
              rx="1"
              fill="currentColor"
              opacity={above ? 0.95 : 0.4}
              className={color}
            />
          );
        })}
        {refLine}
      </svg>
    );
  }

  const line = points.map((p) => `${x(p.i)},${y(p.v)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <svg
      aria-hidden="true"
      className={`h-[34px] w-full ${color}`}
      viewBox={`0 0 ${CHART_W} ${CHART_H}`}
      preserveAspectRatio="none"
    >
      <polygon
        points={`0,${CHART_H} ${line} ${CHART_W},${CHART_H}`}
        fill="currentColor"
        opacity="0.13"
      />
      {refLine}
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={x(last.i)} cy={y(last.v)} r="2.6" fill="currentColor" />
    </svg>
  );
}
// Stat tile: big value, a labelled mini chart and a one-line caption that says what the chart is.
function HeroStat({
  label,
  value,
  chart,
  tone,
  quality,
  note,
  actions,
  available,
}: {
  label: string;
  value: string;
  chart: TileChart;
  tone?: "win" | "loss";
  quality?: QualityTier | null;
  note?: string;
  actions?: ReactNode;
  available: boolean;
}) {
  // Lines and bars are neutral; only the results chart and the W/L split carry colour
  const color = "text-fg-subtle";
  const valueColor =
    tone === "win"
      ? "text-lol-win"
      : tone === "loss"
        ? "text-lol-loss-text"
        : "text-lol-text-bright";
  return (
    <Card className="glass-card relative overflow-hidden rounded-card px-4 pb-3 pt-3.5">
      <div className="flex items-center justify-between gap-1">
        <CardTitle className="font-display text-label font-bold uppercase tracking-widest text-lol-crimson-bright">
          {label}
        </CardTitle>
        {actions}
      </div>
      <CardContent>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <Hint text={note}>
            <QualityValue
              tier={quality ?? null}
              className={`font-display text-headline font-bold leading-none ${quality ? "" : valueColor}`}
            >
              {available ? (
                typeof value === "string" || typeof value === "number" ? (
                  <CountUp value={value} />
                ) : (
                  value
                )
              ) : (
                "—"
              )}
            </QualityValue>
          </Hint>
        </div>
        <div className={available ? undefined : "invisible"} aria-hidden={!available}>
          <div className="mt-2.5">
            <TileChartView chart={chart} color={color} />
          </div>
          <div className="mt-1.5 text-caption leading-tight text-fg-subtle">{chart.caption}</div>
        </div>
      </CardContent>
    </Card>
  );
}

const RARITIES: Array<{ key: string; label: string; text: string; dot: string; border: string }> = [
  {
    key: "kPrismatic",
    label: "Prismatic",
    text: "text-fuchsia-300",
    dot: "bg-fuchsia-400",
    border: "border-fuchsia-400/40",
  },
  {
    key: "kGold",
    label: "Gold",
    text: "text-yellow-300",
    dot: "bg-yellow-400",
    border: "border-yellow-400/40",
  },
  {
    key: "kSilver",
    label: "Silver",
    text: "text-slate-200",
    dot: "bg-slate-300",
    border: "border-slate-300/30",
  },
];

// Win rate steps follow the Mayhem view; ALL mixes modes and gets no colour
function useWinRateMode(): "mayhem" | null {
  return useActiveMode()[0] === "mayhem" ? "mayhem" : null;
}

function winRateOf(row: { wins: number; picks: number }): number {
  return row.picks > 0 ? (row.wins / row.picks) * 100 : 0;
}

// One row per rarity: the five most picked augments, plus the best win rate among those with enough picks.
function AugmentRarityRows({ stats }: { stats: AugmentStats[] }) {
  const mode = useWinRateMode();
  const augmentData = useAugmentData(undefined);
  return (
    <div className="flex flex-col gap-3">
      {RARITIES.map((rarity) => {
        const rows = stats.filter((s) => augmentData[s.augment_id]?.rarity === rarity.key);
        const top = [...rows].sort((a, b) => b.picks - a.picks).slice(0, 5);
        // A few lucky picks would top a raw win-rate list, so require a minimum sample.
        const best = rows
          .filter((r) => r.picks >= 5)
          .sort((a, b) => winRateOf(b) - winRateOf(a))[0];
        return (
          <div
            key={rarity.key}
            className={`grid grid-cols-1 items-stretch gap-3 rounded-card border bg-black/20 p-3 xl:grid-cols-[120px_minmax(0,1fr)_220px] ${rarity.border}`}
          >
            <div className="flex flex-row items-center gap-2 xl:flex-col xl:items-start xl:justify-center">
              <span
                className={`flex items-center gap-2 font-display text-title font-bold ${rarity.text}`}
              >
                <i className={`block h-2.5 w-2.5 rounded-full ${rarity.dot}`} />
                {rarity.label}
              </span>
              <span className="text-caption text-lol-text">
                {rows.reduce((sum, r) => sum + r.picks, 0)} picks
              </span>
            </div>

            {top.length > 0 ? (
              <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
                {top.map((aug) => {
                  const rate = winRateOf(aug);
                  return (
                    <div
                      key={aug.augment_id}
                      className="flex min-w-0 items-center gap-2.5 rounded-card bg-white/[0.04] px-2.5 py-2"
                    >
                      <AugmentIcon augmentId={aug.augment_id} size={36} />
                      <div className="min-w-0">
                        <div
                          title={augmentData[aug.augment_id]?.name}
                          className="text-body font-semibold leading-tight text-lol-text-bright [overflow-wrap:anywhere]"
                        >
                          {augmentData[aug.augment_id]?.name ?? `Augment ${aug.augment_id}`}
                        </div>
                        <div className="whitespace-nowrap text-caption text-lol-text">
                          {aug.picks}× ·{" "}
                          <QualityValue
                            tier={qualityTier("winRate", rate, mode, aug.picks)}
                            games={aug.picks}
                            className="font-display font-bold"
                          >
                            {rate.toFixed(1)}%
                          </QualityValue>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center text-body text-lol-text">
                No augments of this rarity yet.
              </div>
            )}

            <div className="flex items-center gap-3 rounded-card bg-white/[0.04] px-3 py-2">
              {best ? (
                <>
                  <AugmentIcon augmentId={best.augment_id} size={36} />
                  <div className="min-w-0">
                    <div className="text-label font-bold uppercase tracking-widest text-fg-subtle">
                      Best win rate
                    </div>
                    <div className="text-body font-semibold text-lol-text-bright [overflow-wrap:anywhere]">
                      {augmentData[best.augment_id]?.name ?? `Augment ${best.augment_id}`}
                    </div>
                    <div className="text-caption text-lol-text">
                      <QualityValue
                        tier={qualityTier("winRate", winRateOf(best), mode, best.picks)}
                        games={best.picks}
                        className="font-display text-title font-bold"
                      >
                        {winRateOf(best).toFixed(1)}%
                      </QualityValue>{" "}
                      · {best.picks} picks
                    </div>
                  </div>
                </>
              ) : (
                <div className="text-caption text-lol-text">Needs 5+ picks for a win rate.</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Most built items with how often each was built and the win rate when it was.
function TopItemsList({ rows }: { rows: OwnedItemStats[] }) {
  const mode = useWinRateMode();
  const items = useItemData(undefined);
  // Merged before the cut, or two mode variants of one item take two of the five places
  const top = mergeItemsByName(rows, (id) => getItemName(items, id)).slice(0, 5);
  if (rows.length === 0) return <div className="text-body text-lol-text">No build data yet.</div>;
  return (
    <div className="flex flex-col gap-2">
      {top.map((row) => {
        const rate = winRateOf(row);
        return (
          <div key={row.item_id} className="flex items-center gap-2.5">
            <ItemIcon itemId={row.item_id} size={32} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-title font-semibold text-lol-text-bright">
                {items[row.item_id]?.name ?? `Item ${row.item_id}`}
              </div>
              <div className="text-caption text-lol-text">{row.picks} games</div>
            </div>
            <QualityValue
              tier={qualityTier("winRate", rate, mode, row.picks)}
              games={row.picks}
              className="font-display text-title font-bold"
            >
              {rate.toFixed(1)}%
            </QualityValue>
          </div>
        );
      })}
    </div>
  );
}
type LiveTone = "off" | "idle" | "active" | "hot";

// Human label for what the player is doing, from the LCU gameflow phase. Unknown phases fall back to
// the raw phase name so a new client state is visible instead of silently hidden.
function describeLiveStatus(
  connected: boolean,
  session: LiveSessionData | null,
  game: LiveGameData | null,
): { title: string; detail: string; tone: LiveTone } {
  if (!connected) {
    return { title: "Offline", detail: "", tone: "off" };
  }
  if (game) {
    const minutes = Math.floor(game.gameTimeSec / 60);
    const seconds = String(Math.floor(game.gameTimeSec % 60)).padStart(2, "0");
    return {
      title: "In game",
      detail: `${game.activePlayer.championName} · ${LIVE_MODE_LABEL[game.gameMode] ?? game.gameMode} · ${minutes}:${seconds}`,
      tone: "hot",
    };
  }
  const queue = session?.queueLabel ?? "";
  switch (session?.phase) {
    case "Lobby": {
      const size =
        session.lobbySize != null
          ? `${session.lobbySize}/${session.lobbyMaxSize ?? "?"} players`
          : "";
      return {
        title: "In lobby",
        detail: [queue, size].filter(Boolean).join(" · ") || "Waiting in the lobby",
        tone: "active",
      };
    }
    case "Matchmaking":
      return { title: "In queue", detail: queue || "Searching for a match", tone: "active" };
    case "ReadyCheck":
      return { title: "Match found", detail: "Accept the match in the client", tone: "hot" };
    case "ChampSelect":
      return { title: "Champion select", detail: queue || "Picking a champion", tone: "hot" };
    case "GameStart":
    case "InProgress":
      return { title: "Loading into game", detail: queue || "Game is starting", tone: "hot" };
    case "WaitingForStats":
    case "PreEndOfGame":
    case "EndOfGame":
      return { title: "Post-game", detail: "Game finished, results screen", tone: "active" };
    case "Reconnect":
      return { title: "Reconnecting", detail: "Rejoining your game", tone: "hot" };
    case undefined:
    case "None":
      return { title: "In client", detail: "Idle, not in a lobby", tone: "idle" };
    default:
      return { title: session?.phase ?? "Unknown", detail: queue, tone: "idle" };
  }
}

const LIVE_TONE_STYLE: Record<LiveTone, { dot: string; text: string }> = {
  off: { dot: "bg-lol-text/40", text: "text-lol-text" },
  idle: { dot: "bg-lol-win", text: "text-lol-text-bright" },
  active: { dot: "bg-amber-400 animate-pulse", text: "text-amber-300" },
  hot: { dot: "bg-lol-crimson animate-pulse", text: "text-lol-crimson" },
};

function HubCard({
  title,
  to,
  linkLabel,
  scope,
  className = "",
  children,
}: {
  title: string;
  to: string;
  linkLabel: string;
  scope?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card
      className={`app-tile min-w-0 rounded-[var(--tile-radius)] p-[var(--tile-padding)] ${className}`}
    >
      <CardHeader className="mb-3">
        <CardTitle className="flex items-center gap-2 whitespace-nowrap font-display text-caption font-bold uppercase tracking-widest text-lol-crimson-bright">
          {title}
        </CardTitle>
        <Button
          asChild
          variant="ghost"
          className="h-auto whitespace-normal p-0 text-right text-body font-semibold text-lol-text hover:bg-transparent hover:text-lol-crimson"
        >
          <Link to={to}>{linkLabel} →</Link>
        </Button>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {scope && (
          <p className="mb-2 text-caption text-fg-subtle first-letter:uppercase">{scope}</p>
        )}
        {children}
      </CardContent>
    </Card>
  );
}

function StatRow({
  label,
  value,
  championId,
  // Records are prestige, so gold; a record nobody wants stays plain
  tone = "text-lol-gold",
}: {
  label: string;
  value: string;
  championId?: number;
  tone?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-lol-border/40 py-1.5 last:border-b-0">
      <span className="flex items-center gap-2 text-body text-lol-text">
        {championId ? (
          <ChampionIcon championId={championId} size={22} className="rounded-tile" />
        ) : null}
        {label}
      </span>
      <b
        className={`font-display text-section font-bold ${value === "—" ? "text-lol-text" : tone}`}
      >
        {value}
      </b>
    </div>
  );
}

// Small label/value pair for text values that would be too loud in a StatRow
function MiniRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-lol-border/30 py-1">
      <span className="text-caption text-lol-text">{label}</span>
      <b className="truncate text-body font-semibold text-lol-text-bright">{value}</b>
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
  liveGame,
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
  liveGame: LiveGameData | null;
  savedAccounts: AccountListItem[];
}) {
  const champData = useChampionData();
  const lcuStatus = useLcuStatus();
  const live = useLiveGame();
  const [dataMode] = useActiveMode();
  const isMayhem = dataMode === "mayhem";
  const winRateMode = useWinRateMode();
  const [devMode] = useDevMode();
  // The Runes page is under Work in progress, and Mayhem has no runes
  const showRunes = devMode && !isMayhem;
  const [sortScore, setSortScore] = useState(false);

  const mode = MODES.find((m) => m.queue === queue) ?? MODES[0];
  const modeName = mode.queue === undefined ? "all modes" : mode.label;

  const {
    data: lastMatch,
    loading: lastMatchLoading,
    error: lastMatchError,
  } = useScopedIpc(
    async () => (await window.api.getHomeMatchList(account, queue, 1)).matches[0] ?? null,
    [account, queue],
    false,
  );

  // The period toggle narrows the dashboard, but a milestone counts the whole library.
  const { data: allTimeGames, loading: milestoneLoading } = useScopedIpc(
    async () => (await window.api.getHomeDashboard(account, "full", queue)).summary.totalGames,
    [account, queue],
    false,
  );
  const {
    data: friends,
    loading: friendsLoading,
    error: friendsError,
  } = useScopedIpc(
    async () =>
      [...(await window.api.getTeammateStats(queue, "friends"))]
        .sort((a, b) => b.games - a.games)
        .slice(0, 4),
    [queue],
    false,
  );
  const { data: augments, loading: augmentsLoading } = useScopedIpc(
    () => window.api.getAugmentStats(undefined, undefined, queue, account, timePeriod),
    [account, queue, timePeriod],
    false,
  );
  const {
    data: itemRows,
    loading: itemsLoading,
    error: itemsError,
  } = useScopedIpc(
    async () => {
      const result = await window.api.getOwnedItemStats(undefined, queue, account);
      return (result.rows ?? result).filter((row) => !row.isTrinket);
    },
    [account, queue],
    false,
  );
  const isAllAccounts = !account || account === "all";
  const selectedAccount = savedAccounts.find((item) => item.puuid === account);

  const summary = dashboard?.summary;
  const records = dashboard?.records;
  const games = summary?.totalGames ?? 0;
  const remakes = summary?.remakes ?? 0;
  const wins = summary?.wins ?? 0;
  const losses = summary?.losses ?? 0;
  const winRate = games > 0 ? (wins / games) * 100 : 0;
  const avgKda = summary?.avgKda ?? 0;
  const avgDamage = summary?.statsEligibleGames ? compact(summary.avgDamageDealt) : "—";
  const periodText = timePeriod === "full" ? "all time" : `last ${timePeriod}`;
  const periodStatus = loading
    ? "Updating statistics…"
    : dashboard && games === 0
      ? "No games in this period."
      : null;
  const connected = lcuStatus === "connected" || lcuStatus === "ingame";
  const liveStatus = describeLiveStatus(connected, live.session, live.game ?? liveGame);
  const liveStyle = LIVE_TONE_STYLE[liveStatus.tone];
  const lastMatchLink = lastMatch ? `/match/${lastMatch.game_id}` : "/match-history";
  const lastMatchAugments = lastMatch ? parseAugmentIds(lastMatch.augment_ids) : [];
  const recentForm = [...(summary?.recentForm ?? [])].slice(0, 20).reverse();
  const topChampions = (dashboard?.topChampions ?? []).slice(0, 5);
  const heroChampionId = topChampions[0]?.championId ?? lastMatch?.champion_id ?? null;
  const heroSplashKey = heroChampionId != null ? champData[heroChampionId]?.key : undefined;
  const lastFive = (summary?.recentForm ?? []).slice(0, 5);
  // Per-game series for the hero tiles, oldest to newest.
  const kdaSeries = recentForm.map((g) => (g.kills + g.assists) / Math.max(1, g.deaths));
  const runningWinRate = (() => {
    let won = 0;
    return recentForm.map((g, i) => {
      won += g.win ? 1 : 0;
      return (won / (i + 1)) * 100;
    });
  })();
  const periodScore = summary?.avgScore ?? null;
  const scoreSeries = recentScores(summary?.recentForm ?? [], sortScore);
  const n = recentForm.length;
  const WIN_SPLIT = {
    aBar: "bg-lol-win",
    aText: "text-lol-win",
    bBar: "bg-lol-loss",
    bText: "text-lol-loss-text",
  };
  const heroStats: Array<{
    label: string;
    value: string;
    chart: TileChart;
    tone?: "win" | "loss";
    quality?: QualityTier | null;
    note?: string;
    actions?: ReactNode;
  }> = [
    {
      label: "Matches",
      value: formatNumber(games),
      // Remakes are stored but never counted, so the scan's total is higher by exactly these
      note:
        remakes > 0
          ? `+${formatNumber(remakes)} ${remakes === 1 ? "remake" : "remakes"} not counted`
          : undefined,
      chart: {
        kind: "results",
        results: recentForm.map((g) => Boolean(g.win)),
        caption: `Last ${n} results, newest right`,
      },
    },
    {
      label: "Win rate",
      value: games > 0 ? `${winRate.toFixed(1)}%` : "—",
      tone: winRate >= 50 ? "win" : "loss",
      chart: {
        kind: "line",
        values: runningWinRate,
        domain: [30, 70],
        reference: 50,
        caption: `Running win rate, last ${n} games · dashed = 50%`,
      },
    },
    {
      label: "Avg KDA",
      value: games > 0 ? avgKda.toFixed(2) : "—",
      // Thresholds are per mode; ALL mixes modes, so its average stays plain
      quality: games > 0 ? qualityTier("kda", avgKda, isMayhem ? "mayhem" : null) : null,
      chart: {
        kind: "bars",
        values: kdaSeries,
        domain: [0, Math.max(8, ...kdaSeries)],
        reference: avgKda || undefined,
        caption: `KDA per game, last ${n} · dashed = period avg`,
      },
    },
    {
      label: "Rift Rating",
      value: periodScore != null ? periodScore.toFixed(0) : "—",
      quality: qualityTier("score", periodScore, null),
      actions: (
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            className="h-5 px-1 text-label text-lol-text"
            aria-label="Sort recent scores highest first"
            aria-pressed={sortScore}
            disabled={scoreSeries.length < 2}
            onClick={() => setSortScore((value) => !value)}
          >
            {sortScore ? "Highest first" : "By date"}
          </Button>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="size-6 p-0"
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
              <p>
                Each match is scored from 0 to 100. The large number and dashed line show your
                average for the selected filters. Each bar is one of your recent scored matches.
              </p>
              <p>
                It grades how you played, not whether you won. The weights follow your play style in
                that match: tank, bruiser, support or damage.
              </p>
              <p>Open the score breakdown in Match History for the exact points in a match.</p>
            </PopoverContent>
          </Popover>
        </div>
      ),
      chart: {
        kind: "bars",
        values: scoreSeries,
        domain: [0, 100],
        reference: periodScore ?? undefined,
        caption: scoreSeries.length
          ? `Last ${scoreSeries.length} scored · ${sortScore ? "highest first" : "newest right"}`
          : "No scored matches in this period",
      },
    },
    {
      label: "Damage / game",
      value: avgDamage,
      chart: {
        kind: "split",
        a: summary?.avgDamageDealt ?? 0,
        b: summary?.avgDamageTaken ?? 0,
        aLabel: `${compact(summary?.avgDamageDealt ?? 0)} dealt`,
        bLabel: `${compact(summary?.avgDamageTaken ?? 0)} taken`,
        aBar: "bg-lol-text-bright",
        aText: "text-lol-text-bright",
        bBar: "bg-fg-subtle",
        bText: "text-fg-subtle",
        caption: "Average per game · dealt vs taken",
      },
    },
    {
      label: "Record",
      value: `${formatNumber(wins)}W ${formatNumber(losses)}L`,
      tone: wins >= losses ? "win" : "loss",
      chart: {
        kind: "split",
        a: wins,
        b: losses,
        aLabel: `${wins} W`,
        bLabel: `${losses} L`,
        ...WIN_SPLIT,
        caption: `Wins vs losses, ${periodText}`,
      },
    },
  ];
  const nextMilestone = allTimeGames === null ? null : MILESTONES.find((m) => m > allTimeGames);
  const milestonePct =
    allTimeGames !== null && nextMilestone
      ? Math.min(100, (allTimeGames / nextMilestone) * 100)
      : 100;

  return (
    <div className="flex min-h-full w-full flex-col gap-5 [&>*]:shrink-0">
      {/* 1. Hero: splash-art banner with identity, quick launch and stat tiles */}
      <section className="relative overflow-hidden rounded-card border border-lol-border/70">
        {heroSplashKey && (
          <img
            src={CHAMPION_SPLASH_URL(heroSplashKey)}
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-[50%_22%] opacity-75"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = "none";
            }}
          />
        )}
        <div className="absolute inset-0 bg-[linear-gradient(90deg,var(--theme-bg-deep)_4%,rgba(0,0,0,0.1)_48%,rgba(0,0,0,0.45)_100%),linear-gradient(to_top,var(--theme-bg-base),transparent_55%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(720px_380px_at_92%_-12%,var(--theme-crimson-glow),transparent_70%)]" />

        <div className="relative grid grid-cols-1 gap-6 p-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <div className="flex flex-col justify-center gap-6">
            <div className="flex items-center gap-4">
              {selectedAccount ? (
                <SummonerIcon
                  iconId={selectedAccount.profileIconId ?? null}
                  size={92}
                  className="rounded-card border border-lol-crimson/50 bg-lol-dark object-cover"
                />
              ) : (
                <div className="grid shrink-0 grid-cols-3 gap-1 rounded-card border border-lol-border/70 bg-black/40 p-1.5">
                  {savedAccounts.slice(0, 9).map((saved) => (
                    <SummonerIcon
                      key={saved.puuid}
                      iconId={saved.profileIconId ?? null}
                      size={28}
                      className="rounded-tile bg-lol-dark object-cover"
                    />
                  ))}
                </div>
              )}
              <div className="min-w-0">
                <div className="font-display text-display font-bold leading-none text-lol-text-bright">
                  {isAllAccounts ? "All Accounts" : selectedAccount?.gameName || "Selected account"}
                </div>
                <div className="mt-1.5 text-body text-lol-text">
                  {isAllAccounts
                    ? `${savedAccounts.length} ${savedAccounts.length === 1 ? "account" : "accounts"} tracked`
                    : selectedAccount?.tagLine && `#${selectedAccount.tagLine}`}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className="rounded-full border-lol-crimson/50 bg-lol-crimson/15 px-2.5 text-label font-bold uppercase tracking-wider text-lol-text-bright"
                  >
                    {isMayhem ? "ARAM Mayhem" : mode.label}
                  </Badge>
                  <Badge
                    variant="outline"
                    className="rounded-full border-lol-border/70 bg-black/30 px-2.5 text-label font-semibold uppercase tracking-wider text-lol-text"
                  >
                    {periodText}
                  </Badge>
                  <Badge
                    variant="outline"
                    className="gap-1.5 rounded-full border-lol-border/70 bg-black/30 px-2.5 text-label font-semibold uppercase tracking-wider text-lol-text"
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-lol-win" : "bg-lol-text/40"}`}
                    />
                    {connected ? "Live" : "Offline"}
                  </Badge>
                </div>
              </div>
            </div>
            <Tabs
              value={timePeriod}
              onValueChange={(period) => onTimePeriodChange(period as HomeTimePeriod)}
              className="self-start"
            >
              <TabsList
                aria-label="Home statistics period"
                className="h-auto rounded-tile border border-lol-border bg-lol-card p-[3px]"
              >
                {TIME_PERIODS.map((period) => (
                  <TabsTrigger
                    key={period}
                    value={period}
                    className="rounded-tile px-3 py-1 font-display text-caption font-semibold text-lol-text data-[state=active]:bg-card-active data-[state=active]:text-lol-text-bright"
                  >
                    {period === "full" ? "Full" : period}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>

          <div
            role="group"
            aria-label="Period statistics"
            aria-busy={loading}
            className={`grid grid-cols-2 gap-3 transition-opacity duration-150 ease-out sm:grid-cols-3 ${
              loading ? "opacity-75" : "opacity-100"
            }`}
          >
            {heroStats.map((stat) => (
              <HeroStat key={stat.label} {...stat} available={dashboard !== null} />
            ))}
          </div>
        </div>
        {heroChampionId != null && (
          <div className="absolute bottom-3 right-5 text-label font-semibold uppercase tracking-[0.2em] text-fg-subtle">
            Spotlight · {getChampionName(champData, heroChampionId)}
          </div>
        )}
      </section>
      {/* 2. Mode and period filters */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 ${isMayhem && !periodStatus && !failed ? "sr-only" : ""}`}
      >
        {/* Mayhem mode pins the queue globally, so the per-queue buttons are hidden */}
        {!isMayhem && (
          <Tabs
            value={mode.label}
            onValueChange={(label) => onQueueChange(MODES.find((m) => m.label === label)?.queue)}
          >
            <TabsList className="h-auto flex-wrap gap-2 bg-transparent p-0">
              {MODES.map((m) => (
                <TabsTrigger
                  key={m.label}
                  value={m.label}
                  className="rounded-tile border border-lol-border bg-lol-card px-4 py-2 font-display text-caption font-semibold uppercase tracking-wider text-lol-text data-[state=active]:border-lol-crimson/60 data-[state=active]:bg-lol-crimson/20 data-[state=active]:text-lol-text-bright"
                >
                  {m.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
        <div role="status" className="text-body text-lol-text">
          {failed
            ? dashboard
              ? "Could not refresh Home statistics. Showing last loaded results."
              : "Could not load Home statistics."
            : periodStatus}
          {failed && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ml-1 text-lol-crimson-bright"
              onClick={onRetry}
            >
              Retry
            </Button>
          )}
        </div>
      </div>

      {/* 3. Four-column stats and quick access grid; Trends spans both rows in column 4 */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4 lg:grid-rows-[auto_auto]">
        <HubCard
          title="Latest match"
          to={lastMatchLink}
          linkLabel="Detailed analysis"
          scope="All time"
        >
          {lastMatch ? (
            <div className="flex flex-1 flex-col gap-3">
              <div className="flex items-center gap-3.5">
                <div className="relative shrink-0">
                  <ChampionIcon
                    championId={lastMatch.champion_id}
                    size={64}
                    className={`rounded-card border-2 ${lastMatch.win ? "border-lol-win/70" : "border-lol-loss/70"}`}
                  />
                  {lastMatch.score_badge && (
                    <Badge
                      className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full border-0 px-2 py-px text-caption font-extrabold tracking-wider ${
                        lastMatch.score_badge === "MVP"
                          ? "prestige-badge"
                          : "border border-lol-crimson bg-lol-dark text-lol-crimson-bright"
                      }`}
                    >
                      {lastMatch.score_badge}
                    </Badge>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="truncate font-display text-section font-bold leading-tight text-lol-text-bright">
                    {getChampionName(champData, lastMatch.champion_id)}
                  </div>
                  <div
                    className={`font-display text-caption font-bold uppercase tracking-wider ${lastMatch.is_remake ? "text-lol-text" : lastMatch.win ? "text-lol-win" : "text-lol-loss-text"}`}
                  >
                    {lastMatch.is_remake ? "Remake" : lastMatch.win ? "Victory" : "Defeat"}
                  </div>
                  <div className="text-caption text-lol-text">
                    {formatDuration(lastMatch.game_duration)} ·{" "}
                    {formatTimeAgo(gameEndedAt(lastMatch))}
                  </div>
                </div>
              </div>
              <Separator className="bg-lol-border/40" />
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <div className="whitespace-nowrap font-display text-section font-bold leading-none text-lol-text-bright">
                    {lastMatch.kills}
                    <span className="text-fg-subtle"> / </span>
                    <span className="text-lol-loss-text">{lastMatch.deaths}</span>
                    <span className="text-fg-subtle"> / </span>
                    {lastMatch.assists}
                  </div>
                  <div className="mt-1 text-caption text-lol-text">
                    {(
                      (lastMatch.kills + lastMatch.assists) /
                      Math.max(1, lastMatch.deaths)
                    ).toFixed(2)}{" "}
                    KDA
                  </div>
                </div>
                {lastMatchAugments.length > 0 && (
                  <div className="flex gap-1">
                    {lastMatchAugments.slice(0, 4).map((augmentId) => (
                      <AugmentIcon
                        key={augmentId}
                        augmentId={augmentId}
                        size={24}
                        patch={lastMatch.game_version}
                      />
                    ))}
                  </div>
                )}
              </div>
              <div className="mt-auto flex flex-col gap-3">
                <Separator className="bg-lol-border/40" />
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <div className={LABEL}>Damage</div>
                    <div className="font-display text-title font-bold text-lol-text-bright">
                      {compact(lastMatch.total_damage_dealt)}
                    </div>
                  </div>
                  <div>
                    <div className={LABEL}>Gold</div>
                    <div className="font-display text-title font-bold text-lol-text-bright">
                      {compact(lastMatch.gold_earned)}
                    </div>
                  </div>
                  <div>
                    <div className={LABEL}>Rift Rating</div>
                    <div className="font-display text-title font-bold text-lol-text-bright">
                      {lastMatch.score != null ? lastMatch.score.toFixed(0) : "—"}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-body text-lol-text" role="status">
              {lastMatchLoading
                ? "Updating latest match…"
                : lastMatchError
                  ? "Could not load the latest match."
                  : "No matches recorded yet."}
            </p>
          )}
        </HubCard>
        <HubCard title="Champions" to="/champions" linkLabel="Open champions">
          {topChampions.length > 0 ? (
            <div className="flex flex-col gap-2.5">
              {topChampions.map((champion) => (
                <div key={champion.championId} className="flex items-center gap-2.5">
                  <ChampionIcon
                    championId={champion.championId}
                    size={34}
                    className="rounded-tile"
                  />
                  <span className="min-w-0 flex-1 truncate text-title font-semibold text-lol-text-bright">
                    {getChampionName(champData, champion.championId)}
                  </span>
                  <span className="text-caption text-lol-text">{champion.games}g</span>
                  <QualityValue
                    tier={qualityTier(
                      "winRate",
                      champion.winRate * 100,
                      winRateMode,
                      champion.games,
                    )}
                    games={champion.games}
                    className="w-14 text-right font-display text-title font-bold"
                  >
                    {(champion.winRate * 100).toFixed(1)}%
                  </QualityValue>
                </div>
              ))}
            </div>
          ) : (
            dashboard && <div className="text-body text-lol-text">No champions in this period.</div>
          )}
        </HubCard>

        <HubCard title="Items" to="/items" linkLabel="Open items" scope="All time">
          {itemRows ? (
            <TopItemsList rows={itemRows} />
          ) : (
            <p className="text-body text-lol-text" role="status">
              {itemsLoading ? "Updating items…" : itemsError && "Could not load items."}
            </p>
          )}
        </HubCard>
        <HubCard
          title="Trends & progress"
          to="/trends"
          linkLabel="Open trends"
          className="md:col-span-2 lg:col-span-1 lg:row-span-2"
        >
          <div className="text-body leading-snug text-lol-text">
            Each bar is one game: height = Rift Rating (0–100), green = win, red = loss. Newest on
            the right.
          </div>
          <div className="relative mt-3 min-h-[170px] flex-1">
            {[100, 50, 0].map((tick) => (
              <div
                key={tick}
                className="absolute inset-x-0 flex items-center gap-2"
                style={{ bottom: `${tick}%` }}
              >
                <span className="w-4 text-right text-caption font-bold text-fg-subtle">{tick}</span>
                <i className="block h-px flex-1 bg-white/[0.07]" />
              </div>
            ))}
            <div className="absolute inset-y-0 left-6 right-0 flex items-end gap-[3px]">
              {recentForm.map((game) => {
                const height = game.score != null ? Math.max(6, Math.min(100, game.score)) : 30;
                return (
                  <Tooltip key={game.game_id}>
                    <TooltipTrigger asChild>
                      <i
                        className={`grow-y block flex-1 rounded-t-tile hover:brightness-125 ${
                          game.win
                            ? "bg-[linear-gradient(to_top,color-mix(in_oklab,var(--theme-win)_62%,black),var(--theme-win))]"
                            : "bg-[linear-gradient(to_top,color-mix(in_oklab,var(--theme-loss)_62%,black),var(--theme-loss))]"
                        }`}
                        style={{ height: `${height}%` }}
                      />
                    </TooltipTrigger>
                    <TooltipContent>
                      {`${getChampionName(champData, game.champion_id)} · ${game.win ? "Win" : "Loss"} · score ${game.score != null ? game.score.toFixed(0) : "n/a"}`}
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-body text-lol-text">
            <span>{dashboard ? `Last ${n} games` : "—"}</span>
            {summary && summary.recentStreak !== 0 && (
              <Badge
                variant="outline"
                className={`rounded-full px-2.5 py-0.5 font-display text-caption font-bold ${
                  summary.recentStreak > 0
                    ? "border-lol-win/50 bg-lol-win/15 text-lol-win"
                    : "border-lol-loss/50 bg-lol-loss/15 text-lol-loss-text"
                }`}
              >
                {summary.recentStreak > 0 ? "W" : "L"}
                {Math.abs(summary.recentStreak)} streak
              </Badge>
            )}
          </div>
          <Separator className="mt-4 bg-lol-border/50" />
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
            <BigStatMini
              label="Win rate"
              value={games > 0 ? `${winRate.toFixed(1)}%` : "—"}
              tone={winRate >= 50 ? "win" : "loss"}
            />
            <BigStatMini label="Avg KDA" value={games > 0 ? avgKda.toFixed(2) : "—"} />
            <BigStatMini
              label="Avg score"
              value={periodScore != null ? periodScore.toFixed(0) : "—"}
            />
            <BigStatMini label="Avg damage" value={avgDamage} />
          </div>
        </HubCard>
        <HubCard title="Last 5 games" to="/match-history" linkLabel="Full history">
          {lastFive.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              {lastFive.map((game) => {
                return (
                  <Link
                    key={game.game_id}
                    to={`/match/${game.game_id}`}
                    className={`flex items-center gap-2.5 rounded-tile border-l-[3px] bg-white/[0.03] px-2 py-1.5 transition-colors hover:bg-white/[0.07] ${game.win ? "border-lol-win" : "border-lol-loss"}`}
                  >
                    <ChampionIcon
                      championId={game.champion_id}
                      size={30}
                      className="rounded-tile"
                    />
                    <span className="min-w-0 flex-1 truncate text-body font-semibold text-lol-text-bright">
                      {getChampionName(champData, game.champion_id)}
                    </span>
                    <span className="font-mono tabular-nums text-body text-lol-text-bright">
                      {game.kills}/<span className="text-lol-loss-text">{game.deaths}</span>/
                      {game.assists}
                    </span>
                    <b
                      title="Game score"
                      className={`w-9 text-right font-mono tabular-nums text-body ${game.score != null ? scoreClass(game.score) : "text-lol-text"}`}
                    >
                      {game.score != null ? game.score.toFixed(0) : "—"}
                    </b>
                  </Link>
                );
              })}
            </div>
          ) : (
            dashboard && <div className="text-body text-lol-text">No games in this period.</div>
          )}
        </HubCard>
        <HubCard title="Peaks" to="/records" linkLabel="Open records">
          <StatRow
            label="Most kills"
            value={records?.mostKills ? String(records.mostKills.value) : "—"}
            championId={records?.mostKills?.championId}
          />
          <StatRow
            label="Highest damage"
            value={records?.mostDamage ? formatNumber(records.mostDamage.value) : "—"}
            championId={records?.mostDamage?.championId}
          />
          <StatRow
            label="Most assists"
            value={records?.mostAssists ? String(records.mostAssists.value) : "—"}
            championId={records?.mostAssists?.championId}
          />
          <StatRow
            label="Biggest crit"
            value={records?.biggestCrit ? formatNumber(records.biggestCrit.value) : "—"}
            championId={records?.biggestCrit?.championId}
          />
          <StatRow
            label="Most CS"
            value={records?.mostCs ? formatNumber(records.mostCs.value) : "—"}
            championId={records?.mostCs?.championId}
          />
          <StatRow
            label="Most deaths"
            tone="text-lol-text-bright"
            value={records?.mostDeaths ? String(records.mostDeaths.value) : "—"}
            championId={records?.mostDeaths?.championId}
          />
        </HubCard>
        <HubCard title="Best milestone" to="/records" linkLabel="Open records" scope="All time">
          {allTimeGames === null ? (
            <p className="text-body text-lol-text" role="status">
              {milestoneLoading ? "Updating milestone…" : "Could not load milestone."}
            </p>
          ) : nextMilestone ? (
            <>
              <div className="font-display text-section font-bold text-lol-text-bright">
                {formatNumber(nextMilestone)} tracked games
              </div>
              <div className="text-body text-lol-text">
                {formatNumber(nextMilestone - allTimeGames)} to go in {modeName}
              </div>
              <div className="relative mt-3">
                <Progress
                  value={milestonePct}
                  className="h-1.5 bg-white/[0.06]"
                  indicatorClassName="rounded-full bg-lol-crimson"
                />
                {/* Passed thresholds; the ones under a tenth of the bar would pile up at its start */}
                <div className="relative mt-1 h-4 text-caption text-fg-subtle">
                  {MILESTONES.filter((m) => m >= nextMilestone / 10 && m <= allTimeGames).map(
                    (m) => (
                      <span
                        key={m}
                        className="absolute -translate-x-1/2 whitespace-nowrap font-mono tabular-nums"
                        style={{ left: `${(m / nextMilestone) * 100}%` }}
                      >
                        <span
                          className="absolute -top-2.5 left-1/2 h-2.5 w-0.5 -translate-x-1/2 bg-lol-text-bright"
                          aria-hidden="true"
                        />
                        ✓ {formatNumber(m)}
                      </span>
                    ),
                  )}
                </div>
              </div>
              <div className="mt-2 text-caption text-lol-text">
                {formatNumber(allTimeGames)} / {formatNumber(nextMilestone)}
              </div>
            </>
          ) : (
            <div className="text-body text-lol-text">Every milestone reached.</div>
          )}
        </HubCard>
      </div>

      {/* 5. Augments by rarity */}
      <HubCard title="Augments" to="/augments" linkLabel="All augments" scope={periodText}>
        {augments ? (
          <AugmentRarityRows stats={augments} />
        ) : (
          <p className="text-body text-lol-text" role="status">
            {augmentsLoading ? "Updating augments…" : "Could not load augments."}
          </p>
        )}
      </HubCard>

      {/* 6. Bottom row: friends and live data */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <HubCard
          title="Friends & foes"
          to="/friends"
          linkLabel="Open friends"
          scope="All accounts · All time"
        >
          {friends && friends.length > 0 ? (
            <div className="flex flex-col gap-2">
              {friends.map((friend) => {
                const rate = (friend.wins / Math.max(1, friend.games)) * 100;
                return (
                  <Link
                    key={friend.key}
                    to={`/friends/${encodeURIComponent(friend.key)}`}
                    className="flex items-center gap-3 rounded-tile px-1.5 py-1 transition-colors hover:bg-white/[0.05]"
                  >
                    <SummonerIcon iconId={friend.profileIcon} size={34} className="rounded-tile" />
                    <span className="min-w-0 flex-1 truncate text-title font-semibold text-lol-text-bright">
                      {friend.name}
                    </span>
                    <span className="w-28 shrink-0" aria-hidden="true">
                      <WinRateBar wins={friend.wins} total={friend.games} showPercent={false} />
                    </span>
                    <span className="text-caption text-lol-text">{friend.games}g</span>
                    <QualityValue
                      tier={qualityTier("winRate", rate, winRateMode, friend.games)}
                      games={friend.games}
                      className="w-14 text-right font-display text-title font-bold"
                    >
                      {rate.toFixed(1)}%
                    </QualityValue>
                  </Link>
                );
              })}
            </div>
          ) : (
            <p className="text-body text-lol-text" role="status">
              {friendsLoading
                ? "Updating teammates…"
                : friendsError
                  ? "Could not load teammates."
                  : "No frequent teammates yet."}
            </p>
          )}
        </HubCard>

        <HubCard title="Live status" to="/test" linkLabel="Open live tab">
          <div className="flex items-center gap-3">
            <span className={`h-3 w-3 shrink-0 rounded-full ${liveStyle.dot}`} />
            <div className="min-w-0">
              <div
                className={`font-display text-section font-bold leading-tight ${liveStyle.text}`}
              >
                {liveStatus.title}
              </div>
              {liveStatus.detail && (
                <div className="truncate text-body text-lol-text">{liveStatus.detail}</div>
              )}
            </div>
          </div>

          {live.session?.profile ? (
            <div className="mt-4 flex flex-col gap-3">
              <div className="flex items-center gap-3 rounded-card bg-white/[0.04] px-3 py-2.5">
                <SummonerIcon
                  iconId={live.session.profile.profileIconId}
                  size={38}
                  className="rounded-tile"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-title font-semibold text-lol-text-bright">
                    {live.session.profile.gameName}
                    <span className="text-fg-subtle">#{live.session.profile.tagLine}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-caption text-lol-text">
                    <span>Lv {live.session.profile.level}</span>
                    <Progress
                      value={live.session.profile.xpPercent}
                      className="h-1.5 flex-1 bg-white/10"
                      indicatorClassName="rounded-full bg-lol-assist"
                    />
                    <span>{live.session.profile.xpPercent}%</span>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-x-4 text-body text-lol-text">
                <MiniRow
                  label="Presence"
                  value={PRESENCE_LABEL[live.session.profile.presence] ?? "—"}
                />
                <MiniRow label="Region" value={live.session.profile.region || "—"} />
                <MiniRow
                  label="Blue Essence"
                  value={
                    live.session.profile.blueEssence != null
                      ? formatNumber(live.session.profile.blueEssence)
                      : "—"
                  }
                />
                <MiniRow
                  label="Client patch"
                  value={live.session.profile.patch || patchOf(lastMatch?.game_version) || "—"}
                />
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-card bg-white/[0.04] px-3 py-2.5 text-body leading-snug text-lol-text">
              Start the League client and its state shows up here: lobby, queue, champion select and
              your profile.
            </div>
          )}

          <div className="mt-auto flex items-center justify-between pt-4 text-body text-lol-text">
            <span>
              {live.session?.members.length
                ? `${live.session.members.length} in your lobby`
                : "Everything the client reports is on the live tab"}
            </span>
            {showRunes && (
              <Button
                asChild
                variant="ghost"
                className="h-auto p-0 text-body font-semibold text-lol-text hover:bg-transparent hover:text-lol-crimson"
              >
                <Link to="/runes">Rune statistics →</Link>
              </Button>
            )}
          </div>
        </HubCard>
      </div>
    </div>
  );
}
function BigStatMini({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "win" | "loss";
}) {
  const color =
    tone === "win"
      ? "text-lol-win"
      : tone === "loss"
        ? "text-lol-loss-text"
        : "text-lol-text-bright";
  return (
    <div>
      <div className={LABEL}>{label}</div>
      <div className={`font-display text-headline font-bold leading-tight ${color}`}>{value}</div>
    </div>
  );
}
