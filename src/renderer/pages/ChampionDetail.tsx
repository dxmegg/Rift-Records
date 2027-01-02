import { useMemo, useState, type ReactNode } from "react";
import { QualityModeContext, QualityValue, useQualityMode } from "../components/QualityValue";
import { rateColor, rateTier, WinRate } from "../components/TrendRate";
import { modeLabel, qualityMode, QUEUE_SCOPE_MAYHEM } from "../../shared/queues";
import { scoreClass } from "../lib/quality";
import { ChevronDown, History } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type {
  AugmentStats,
  ChampionAllyRow,
  ChampionDetailStats,
  ChampionKeystoneStat,
  ChampionMatchupRow,
  ChampionMeta,
  ChampionQueueStat,
  ChampionRecordsResult,
  ChampionRoleStat,
  ChampionStats,
  ChampionWeeklyWinRate,
  EnemyTeamType,
  GlobalChampionDetail,
  HomeTimePeriod,
  MatchListItem,
} from "../../shared/api";
import { QUEUE_LABELS } from "../../shared/queues";
import { useActiveAccount } from "../hooks/useActiveAccount";
import {
  getAugmentName,
  getChampionName,
  getItemName,
  useAugmentData,
  useChampionData,
  useItemData,
  useRuneData,
} from "../hooks/useChampions";
import { useIpc, useScopedIpc } from "../hooks/useIpc";
import { ChampionCounters, ChampionWinsLosses } from "../components/ChampionSplit";
import { Segmented } from "../components/ChampionMeta";
import { ENEMY_TYPE_MIN_GAMES } from "../../shared/build-order";
import { TIER_MIN_GAMES } from "../../shared/tiers";
import { useViewState } from "../hooks/useViewState";
import { useListPlace } from "../hooks/useListPlace";
import { BentoStats } from "../components/BentoStats";
import { BackLink } from "../components/BackLink";
import { DeathSummaryView } from "../components/DeathSummaryView";
import { KillMap } from "../components/KillMap";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { useSplashSrc } from "../hooks/useSplashSrc";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import {
  formatDuration,
  formatGames,
  formatNumber,
  formatPatch,
  formatPlain,
  formatPlaytime,
} from "../lib/format";
import { useScopedQueue } from "../lib/historyScope";
import OwnedBuildComparison from "../components/OwnedBuildComparison";
import { useActiveMode } from "../hooks/useActiveMode";
import {
  MODES,
  modeHasAugments,
  modeHasRoles,
  modeHasRunes,
  ROLE_LABELS,
  type DataMode,
} from "../lib/dataMode";
import { FilterChip } from "../components/FilterChip";
import AugmentIcon from "../components/AugmentIcon";
import ChampionIcon from "../components/ChampionIcon";
import ItemIcon from "../components/ItemIcon";
import { MATCH_LIST_CLASS, MatchCard, MatchCardHeader } from "../components/MatchCard";
import { ReadError } from "../components/ReadError";
import RuneIcon from "../components/RuneIcon";
import { PeriodButtons } from "../components/PeriodButtons";
import QueueSelect from "../components/QueueSelect";
import PatchSelect from "../components/PatchSelect";
import { Button } from "../components/ui/button";
import WinRateBar from "../components/WinRateBar";
import { PANEL_HEADING, Title } from "../components/live/shared";
import { mergeItemsByName } from "../../shared/item-merge";

// Record keys worth showing on a single page; the full list lives in the old Records tab
const RECORD_KEYS = [
  "kills",
  "kda",
  "damage",
  "gold",
  "cs",
  "pentaKills",
  "longestGame",
  "shortestWin",
] as const;
const DURATION_RECORDS = new Set(["longestGame", "shortestWin"]);
const MIN_MATCHUP_GAMES = 3;

// Panel titles at the design's scale; Title itself is shared, so only this page grows them
const PANEL_BIG =
  "[&>div:first-child>h2]:text-[clamp(19px,1.45vw,26px)] [&>div:first-child>h2]:tracking-[-0.045em]";

function Section({
  title,
  hint,
  children,
  className = "",
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`app-tile min-w-0 ${PANEL_BIG} ${className}`}>
      <Title aside={hint && <span className="text-caption text-lol-text">{hint}</span>}>
        {title}
      </Title>
      {children}
    </section>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-[clamp(13px,.95vw,17px)]">
      <span className="text-lol-text-bright/85">{label}</span>
      <span className="text-[12px] font-semibold font-mono tabular-nums text-lol-text-bright">
        {value}
      </span>
    </div>
  );
}

// One row of any "name + sample + win rate" list (items, augments, runes, matchups, allies)
function RateRow({
  icon,
  name,
  games,
  wins,
  to,
}: {
  icon: ReactNode;
  name: string;
  games: number;
  wins: number;
  // The page of the item or augment the row names
  to?: string;
}) {
  const className =
    "mb-1.5 flex h-10 items-center gap-2.5 rounded-tile border border-lol-border/40 bg-black/25 px-2.5 last:mb-0";
  const body = (
    <>
      <div className="shrink-0">{icon}</div>
      <span title={name} className="min-w-0 flex-1 truncate text-body text-lol-text-bright">
        {name}
      </span>
      <span className="w-10 shrink-0 text-right text-caption font-mono tabular-nums text-lol-text">
        {games}x
      </span>
      <div className="w-[9.5rem] shrink-0">
        <WinRateBar wins={wins} total={games} />
      </div>
    </>
  );
  return to ? (
    <Link to={to} className={`${className} transition-colors hover:border-lavender/60`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

function Empty({ text = "Not enough data" }: { text?: string }) {
  return <p className="py-4 text-center text-caption text-fg-subtle">{text}</p>;
}

function rateOf(row: { games: number; wins: number }): number {
  return row.games > 0 ? row.wins / row.games : 0;
}

// One line over every champion. Per-game averages are weighted by each champion's game count.
function sumChampionStats(rows: ChampionStats[]): ChampionStats {
  const sum = (pick: (r: ChampionStats) => number) => rows.reduce((s, r) => s + pick(r), 0);
  const games = sum((r) => r.games);
  const mean = (pick: (r: ChampionStats) => number | null) => {
    const known = rows.filter((r) => pick(r) != null);
    const weight = known.reduce((s, r) => s + r.games, 0);
    return weight > 0
      ? known.reduce((s, r) => s + (pick(r) as number) * r.games, 0) / weight
      : null;
  };
  return {
    champion_id: 0,
    games,
    wins: sum((r) => r.wins),
    kills: sum((r) => r.kills),
    deaths: sum((r) => r.deaths),
    assists: sum((r) => r.assists),
    avg_kills: games > 0 ? sum((r) => r.kills) / games : 0,
    avg_deaths: games > 0 ? sum((r) => r.deaths) / games : 0,
    avg_assists: games > 0 ? sum((r) => r.assists) / games : 0,
    avg_damage: Math.round(mean((r) => r.avg_damage) ?? 0),
    avg_gold: Math.round(mean((r) => r.avg_gold) ?? 0),
    avg_cs_per_min: mean((r) => r.avg_cs_per_min),
    avg_score: mean((r) => r.avg_score),
    mvps: sum((r) => r.mvps),
    aces: sum((r) => r.aces),
    double_kills: sum((r) => r.double_kills),
    triple_kills: sum((r) => r.triple_kills),
    quadra_kills: sum((r) => r.quadra_kills),
    penta_kills: sum((r) => r.penta_kills),
  };
}

// Shown only on the all-champions summary
function SummaryPanels({ detail, mode }: { detail: ChampionDetailStats; mode: DataMode }) {
  const num = (v: number | null | undefined) => formatNumber(Math.round(v ?? 0));
  const dec = (v: number | null | undefined) => (v ?? 0).toFixed(2);
  const secs = (v: number | null | undefined) => formatDuration(Math.round(v ?? 0));
  const panels: Array<[string, Array<[string, string]>]> = [
    [
      "Damage dealt (avg)",
      [
        ["Physical", num(detail.avgPhysicalDamageDealt)],
        ["Magic", num(detail.avgMagicDamageDealt)],
        ["True", num(detail.avgTrueDamageDealt)],
        ["CC time on others (s)", num(detail.avgTimeCcOthers)],
        ["CC per minute", dec(detail.avgCcPerMin)],
      ],
    ],
    [
      "Damage taken (avg)",
      [
        ["Physical", num(detail.avgPhysicalDamageTaken)],
        ["Magic", num(detail.avgMagicDamageTaken)],
        ["True", num(detail.avgTrueDamageTaken)],
        ["Self mitigated", num(detail.avgDamageSelfMitigated)],
        ["Healing", num(detail.avgHeal)],
      ],
    ],
    [
      "Survival and streaks",
      [
        ["Avg longest life", secs(detail.avgLongestAlive)],
        ["Longest life", secs(detail.maxLongestAlive)],
        ["Killing sprees / game", dec(detail.avgKillingSprees)],
        ["First blood kills", num(detail.totalFirstBloodKill)],
        ["First blood assists", num(detail.totalFirstBloodAssist)],
      ],
    ],
    [
      "Economy (avg)",
      [
        ["Gold earned", num(detail.avgGoldEarned)],
        ["Gold spent", num(detail.avgGoldSpent)],
        ...(mode === "arena"
          ? []
          : [
              ["CS", num(detail.avgTotalMinionsKilled + detail.avgNeutralMinionsKilled)] as [
                string,
                string,
              ],
            ]),
      ],
    ],
    [
      "Turrets and inhibitors",
      [
        ["Turrets / game", dec(detail.avgTurretKills)],
        ["Turrets total", num(detail.totalTurretKills)],
        ["Inhibitors / game", dec(detail.avgInhibitorKills)],
        ["Inhibitors total", num(detail.totalInhibitorKills)],
        ["Damage to turrets", num(detail.avgDamageToTurrets)],
        ["First towers", num(detail.totalFirstTowerKill)],
      ],
    ],
  ];
  // Arena has no turrets or inhibitors
  const shown = mode === "arena" ? panels.slice(0, -1) : panels;
  return (
    <div
      className={`grid grid-cols-1 gap-[var(--theme-space-gap)] md:grid-cols-2 ${mode === "arena" ? "xl:grid-cols-4" : "xl:grid-cols-5"}`}
    >
      {shown.map(([title, rows]) => (
        <Section key={title} title={title}>
          {rows.map(([label, value]) => (
            <MiniStat key={label} label={label} value={value} />
          ))}
        </Section>
      ))}
    </div>
  );
}

// Tile for one item, augment or champion: icon, name, sample, and a win rate bar. Augments come
// without `wins`: Riot forbids showing their win rates.
function RateTile({
  icon,
  name,
  games,
  wins,
  to,
}: {
  icon: ReactNode;
  name: string;
  games: number;
  wins?: number;
  to?: string;
}) {
  const rate = wins != null && games > 0 ? (wins / games) * 100 : null;
  const mode = useQualityMode();
  const className =
    "group flex min-w-0 animate-in fade-in-0 flex-col gap-2 rounded-card border border-transparent bg-white/[0.035] px-2 py-2 text-left duration-300 hover:border-lol-border-hover";
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-3">
        <span className="shrink-0 transition-transform group-hover:scale-105">{icon}</span>
        <span className="min-w-0 flex-1">
          <span
            title={name}
            className="block truncate text-[clamp(12px,.9vw,16px)] font-semibold tracking-[-0.02em] text-lol-text-bright"
          >
            {name}
          </span>
          <span className="block text-[13px] tabular-nums text-lol-text-bright/80">
            {formatNumber(games)}x
            {rate != null && (
              <>
                {" "}
                · <WinRate rate={rate} games={games} mode={mode} />
              </>
            )}
          </span>
        </span>
      </span>
      {rate != null && (
        <span className="mx-1 h-[3px] overflow-hidden rounded-full bg-white/10">
          <i
            className="block h-full"
            style={{ width: `${rate}%`, backgroundColor: rateColor(rate, games, mode) }}
          />
        </span>
      )}
    </>
  );
  return to ? (
    <Link to={to} className={className}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

const DEATH_DAYS: Record<HomeTimePeriod, number | null> = {
  "24h": 1,
  "7d": 7,
  "30d": 30,
  full: null,
};

function WeeklyBars({
  entries,
  total,
  won,
  overall,
  overallGames,
}: {
  entries: ChampionWeeklyWinRate[];
  total: number;
  won: number;
  // Win rate of the whole selected period, drawn as a dashed reference line
  overall: number | null;
  overallGames: number;
}) {
  const fmt = (t: number) =>
    new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const step = Math.max(1, Math.ceil(entries.length / 7));
  const n = entries.length;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex items-baseline gap-2">
          <span className="text-[clamp(26px,2.1vw,40px)] font-semibold tracking-[-0.05em] tabular-nums text-lol-text-bright">
            {total > 0 ? ((won / total) * 100).toFixed(1) : "—"}%
          </span>
          <span className="text-[12px] font-semibold text-positive">
            {won}W <span className="text-negative">{total - won}L</span>
          </span>
          <span className="-ml-1 text-[12px] text-lol-text-bright/80">
            · {total} games in chart
          </span>
        </div>
        {overall != null && (
          <span className="flex items-center gap-2 text-[11px] text-lol-text-bright/85">
            <span className="block w-5 border-t-2 border-dashed border-lavender" />
            Selected period {overall.toFixed(1)}% · {overallGames} games
          </span>
        )}
      </div>
      <div className="mt-5 flex gap-2">
        <div className="flex w-9 shrink-0 flex-col text-left text-[13px] tabular-nums text-lol-text-bright/80">
          <div className="flex h-[clamp(156px,11vw,240px)] flex-col justify-between">
            <span>100%</span>
            <span>50%</span>
            <span>0%</span>
          </div>
          <span className="mt-[9px]">Games</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative flex h-[clamp(156px,11vw,240px)] gap-[clamp(3px,.85vw,12px)] border-t border-white/[0.09] bg-[linear-gradient(to_bottom,transparent_calc(100%-1px),rgba(255,255,255,0.09)_0)] bg-[length:100%_25%]">
            {overall != null && (
              <div
                className="pointer-events-none absolute -left-8 right-0 z-10 border-t border-dashed border-lol-text-bright/40"
                style={{ bottom: `${overall}%` }}
              />
            )}
            {entries.map((e, i) => {
              const rate = (e.wins / e.games) * 100;
              const color = overall == null || rate >= overall ? "bg-positive" : "bg-lavender/80";
              const align =
                i < n * 0.15 ? "left-0" : i > n * 0.85 ? "right-0" : "left-1/2 -translate-x-1/2";
              return (
                <div
                  key={e.weekStart}
                  tabIndex={0}
                  className="group relative flex min-w-0 flex-1 items-end justify-center rounded-tile hover:bg-white/[0.035] focus-visible:bg-white/[0.035]"
                >
                  <div
                    className={`w-[clamp(7px,65%,28px)] rounded-t-[5px] rounded-b-sm ${rate > 0 ? color : "bg-negative"}`}
                    style={{ height: rate > 0 ? `${rate}%` : 3 }}
                  />
                  <div
                    className={`pointer-events-none absolute bottom-full z-20 mb-2 hidden whitespace-nowrap rounded-tile bg-lol-text-bright px-3 py-2 text-caption font-medium text-background shadow-lg group-hover:block group-focus-visible:block ${align}`}
                  >
                    Week of {fmt(e.weekStart)} · {rate.toFixed(1)}% · {e.wins}W {e.games - e.wins}L
                    · {e.games} {e.games === 1 ? "game" : "games"}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex gap-[clamp(3px,.85vw,12px)] text-[13px] font-semibold tabular-nums text-lol-text-bright">
            {entries.map((e) => (
              <span key={e.weekStart} className="min-w-0 flex-1 text-center">
                {e.games}
              </span>
            ))}
          </div>
          <div className="mt-1 flex gap-[clamp(3px,.85vw,12px)] text-[12px] text-lol-text-bright/75">
            {entries.map((e, i) => (
              <span key={e.weekStart} className="relative min-w-0 flex-1">
                {i % step === 0 && (
                  <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">
                    {fmt(e.weekStart)}
                  </span>
                )}
                &nbsp;
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// The same champion over every participant of the saved games, not just the user
function EveryoneBuild({
  championId,
  queue,
  patch,
}: {
  championId: number;
  queue: number;
  patch?: string;
}) {
  const augmentData = useAugmentData(patch);
  const itemData = useItemData(patch);
  const { data, loading, error, refetch } = useScopedIpc(
    () => window.api.getChampionMeta(championId, queue, patch),
    [championId, queue, patch],
  );
  if (error && !data) {
    return (
      <div className="flex flex-wrap items-center justify-center gap-2 text-body text-lol-text">
        <p role="status">Everyone's builds could not be loaded.</p>
        <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
          Retry
        </Button>
      </div>
    );
  }
  if (loading || !data) return <Empty text="Loading…" />;
  if (data.games === 0) return <Empty text="No saved games with this champion" />;

  const mode = qualityMode(queue);
  const scope = Object.values(MODES).find((m) => m.queue === queue);
  const hasAugments = mode === "mayhem" || mode === "arena";
  const hint = `${formatNumber(data.games)} saved picks · all players · ${scope?.label ?? modeLabel(queue)} · ${patch ? `patch ${formatPatch(patch)}` : "all time"}`;
  const best = `Best win rate, at least ${TIER_MIN_GAMES} games`;
  return (
    <div
      className={`grid grid-cols-1 gap-[var(--theme-space-gap)] ${hasAugments ? "xl:grid-cols-3" : "xl:grid-cols-2"}`}
    >
      <Section title="Most common build" hint={hint}>
        {data.build ? (
          <div className="grid grid-cols-1 gap-2">
            {data.build.items.map((itemId) => (
              <Link
                key={itemId}
                to={`/items/${itemId}`}
                className="flex items-center gap-3 rounded-card bg-white/[0.035] px-2 py-2"
              >
                <ItemIcon itemId={itemId} size={38} patch={patch} />
                <span className="truncate text-body text-lol-text-bright">
                  {getItemName(itemData, itemId)}
                </span>
              </Link>
            ))}
            <p className="text-caption tabular-nums text-lol-text">
              {formatNumber(data.build.games)}x together
            </p>
            <WinRateBar wins={data.build.wins} total={data.build.games} />
          </div>
        ) : (
          <Empty />
        )}
      </Section>
      <Section title="Items by win rate" hint={best}>
        {data.items.length > 0 ? (
          <div className="grid grid-cols-1 gap-2">
            {data.items.map((item) => (
              <RateTile
                key={item.id}
                to={`/items/${item.id}`}
                icon={<ItemIcon itemId={item.id} size={38} patch={patch} />}
                name={getItemName(itemData, item.id)}
                games={item.games}
                wins={item.wins}
              />
            ))}
          </div>
        ) : (
          <Empty />
        )}
      </Section>
      {hasAugments && (
        <Section title="Most picked augments" hint={hint}>
          {data.augments.length > 0 ? (
            <div className="grid grid-cols-1 gap-2">
              {data.augments.map((augment) => (
                <RateTile
                  key={augment.id}
                  to={`/augments/${augment.id}`}
                  icon={<AugmentIcon augmentId={augment.id} size={38} />}
                  name={getAugmentName(augmentData, augment.id)}
                  games={augment.games}
                />
              ))}
            </div>
          ) : (
            <Empty />
          )}
        </Section>
      )}
    </div>
  );
}

const ORDER_TITLES = ["First item", "Second item", "Third item"];
const ENEMY_TYPE_LABELS: Record<EnemyTeamType, { title: string; note: string }> = {
  tanky: { title: "Tanky teams", note: "damage absorbed per death" },
  magic: { title: "Magic teams", note: "share of magic damage" },
  physical: { title: "Physical teams", note: "share of physical damage" },
  healing: { title: "Healing teams", note: "healing per minute" },
  crowdControl: { title: "Crowd control teams", note: "crowd control per minute" },
};

// An item with one or two figures, in the lists of what everyone builds
function ItemShare({
  itemId,
  patch,
  value,
  note,
}: {
  itemId: number;
  patch?: string;
  value: string;
  note: string;
}) {
  const itemData = useItemData(patch);
  return (
    <Link
      to={`/items/${itemId}`}
      className="flex min-w-0 items-center gap-2.5 rounded-tile border border-transparent bg-white/[0.035] px-2 py-1.5 hover:border-lol-border-hover"
    >
      <ItemIcon itemId={itemId} size={34} patch={patch} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body text-lol-text-bright">
          {getItemName(itemData, itemId)}
        </span>
        <span className="block truncate text-caption tabular-nums text-lol-text">{note}</span>
      </span>
      <span className="text-body font-semibold tabular-nums text-lol-text-bright">{value}</span>
    </Link>
  );
}

// The order everyone buys items and maxes skills in, and what changes with the enemy team
function EveryoneBuildOrder({
  championId,
  queue,
  patch,
}: {
  championId: number;
  queue: number;
  patch?: string;
}) {
  const { data, loading, error, refetch } = useScopedIpc(
    () => window.api.getChampionBuilds(championId, queue, patch),
    [championId, queue, patch],
  );
  if (error && !data)
    return <ReadError text="The build order could not be loaded." onRetry={refetch} />;
  if (loading || !data) return <Empty text="Loading…" />;
  const { slots, skills, skillGames } = data.order;
  const percent = (part: number, all: number) => `${((part / all) * 100).toFixed(0)}%`;
  const time = (ms: number) => formatDuration(Math.round(ms / 1000));
  return (
    <>
      <Section
        title="Build order"
        hint="Finished items without boots · share of games · all players"
      >
        {slots[0].games > 0 ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {slots.map((slot, i) => (
              <div key={ORDER_TITLES[i]} className="flex min-w-0 flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-body font-semibold text-lol-text-bright">
                    {ORDER_TITLES[i]}
                  </h3>
                  <span className="text-caption tabular-nums text-lol-text">
                    {slot.games > 0 && `avg ${time(slot.avgMs)} · `}
                    {formatGames(slot.games)}
                  </span>
                </div>
                {slot.items.map((item) => (
                  <ItemShare
                    key={item.id}
                    itemId={item.id}
                    patch={patch}
                    value={percent(item.games, slot.games)}
                    note={`${formatGames(item.games)} · at ${time(item.avgMs)}`}
                  />
                ))}
              </div>
            ))}
          </div>
        ) : (
          <Empty text="No saved purchases with this champion" />
        )}
        {skills.length > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <h3 className="text-body font-semibold text-lol-text-bright">Skills maxed first</h3>
              <span className="text-caption tabular-nums text-lol-text">
                {formatGames(skillGames)}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {skills.map((row) => (
                <div
                  key={row.order}
                  className="flex items-center justify-between gap-2 rounded-tile bg-white/[0.035] px-3 py-2 tabular-nums"
                >
                  <span className="text-body font-semibold text-lol-text-bright">
                    {[...row.order].join(" › ")}
                  </span>
                  <span className="text-caption text-lol-text">
                    <b className="text-lol-text-bright">{percent(row.games, skillGames)}</b> ·{" "}
                    {formatGames(row.games)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Section>
      {data.enemyTypes.length > 0 && (
        <Section
          title="Items by enemy team"
          hint={`Top quarter of teams of each kind · all players · min ${ENEMY_TYPE_MIN_GAMES} games`}
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 min-[1700px]:grid-cols-5">
            {data.enemyTypes.map(({ type, games, items }) => (
              <div key={type} className="flex min-w-0 flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3
                    title={`Ranked by ${ENEMY_TYPE_LABELS[type].note}`}
                    className="text-body font-semibold text-lol-text-bright"
                  >
                    {ENEMY_TYPE_LABELS[type].title}
                  </h3>
                  <span className="shrink-0 text-caption tabular-nums text-lol-text">
                    {formatGames(games)}
                  </span>
                </div>
                {items.map((item) => (
                  <ItemShare
                    key={item.id}
                    itemId={item.id}
                    patch={patch}
                    value={`${item.share.toFixed(0)}%`}
                    note={`usually ${item.usual.toFixed(0)}% · ${formatGames(item.games)}`}
                  />
                ))}
                {items.length === 0 && (
                  <p className="py-2 text-caption text-fg-subtle">
                    {games < ENEMY_TYPE_MIN_GAMES ? "Not enough games" : "Nothing stands out"}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

const PROFILE_LABELS: Record<ChampionMeta["profile"][number]["key"], string> = {
  damage: "Damage to champions",
  taken: "Damage taken",
  healing: "Healing",
  crowdControl: "Crowd control",
  deaths: "Deaths",
};

// A bar growing from the average in the middle; a full half is 100% away from it
function ProfileBar({
  stat,
  percent,
}: {
  stat: ChampionMeta["profile"][number]["key"];
  percent: number;
}) {
  // Damage taken is neither good nor bad by itself
  const color =
    stat === "taken" || percent === 0
      ? "bg-lavender"
      : percent > 0 === (stat !== "deaths")
        ? "bg-lol-win"
        : "bg-lol-loss";
  return (
    <div className="rounded-tile border border-lol-border/40 bg-black/25 px-3 py-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate text-body text-lol-text-bright">{PROFILE_LABELS[stat]}</span>
        <span className="text-body font-semibold tabular-nums text-lol-text-bright">
          {`${percent > 0 ? "+" : ""}${percent}%`}
        </span>
      </div>
      <div className="relative mt-1.5 h-2 rounded-full bg-white/10">
        <i
          className={`absolute inset-y-0 rounded-full ${color} ${percent < 0 ? "right-1/2" : "left-1/2"}`}
          style={{ width: `${Math.min(Math.abs(percent), 100) / 2}%` }}
        />
        <i className="absolute -inset-y-0.5 left-1/2 w-px bg-white/50" />
      </div>
    </div>
  );
}

// Who the champion beats, loses to and wins with, and what it does more of, over every participant
function EveryoneMatchups({
  championId,
  queue,
  patch,
}: {
  championId: number;
  queue: number;
  patch?: string;
}) {
  const champData = useChampionData();
  const { data } = useScopedIpc(
    () => window.api.getChampionMeta(championId, queue, patch),
    [championId, queue, patch],
  );
  // The build section above already reports loading and errors for the same read
  if (!data || data.games === 0) return null;
  const scope = Object.values(MODES).find((m) => m.queue === queue);
  const hint = `All players · ${scope?.label ?? modeLabel(queue)} · ${patch ? `patch ${formatPatch(patch)}` : "all time"}`;
  return (
    <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] xl:grid-cols-2">
      {(
        [
          ["Strong against", data.strongAgainst],
          ["Weak against", data.weakAgainst],
          ["Strong together with", data.strongWith],
        ] as const
      ).map(([title, rows]) => (
        <Section key={title} title={title} hint={`${hint} · min ${TIER_MIN_GAMES} games`}>
          {rows.length > 0 ? (
            rows.map((r) => (
              <RateRow
                key={r.id}
                to={`/champions/${r.id}`}
                icon={<ChampionIcon championId={r.id} size={34} className="rounded-tile" />}
                name={getChampionName(champData, r.id)}
                games={r.games}
                wins={r.wins}
              />
            ))
          ) : (
            <Empty />
          )}
        </Section>
      ))}
      <Section title="Compared with average" hint={`${hint} · per minute`}>
        <div className="grid grid-cols-1 gap-3">
          {data.profile.map(({ key, percent }) => (
            <ProfileBar key={key} stat={key} percent={percent} />
          ))}
        </div>
      </Section>
    </div>
  );
}

export default function ChampionDetail() {
  const { championId = "" } = useParams<{ championId: string }>();
  // "/champions/all" is the same page over every champion; the queries read null as "no champion filter"
  const id = championId === "all" ? null : Number(championId);
  const navigate = useNavigate();
  const champData = useChampionData();
  const [patch, setPatch] = useViewState<string | undefined>("champions.patch", undefined);
  const [timePeriod, setTimePeriod] = useViewState<HomeTimePeriod>("champions.timePeriod", "full");
  const [queue, setQueue] = useViewState<number | undefined>("champions.queue", undefined);
  const scopedQueue = useScopedQueue(queue);
  const [dataMode] = useActiveMode();
  const hasRoles = modeHasRoles(dataMode);
  const [pickedRole, setPickedRole] = useState<string>();
  const role = hasRoles ? pickedRole : undefined;
  const hasRunes = modeHasRunes(dataMode);
  const hasAugments = modeHasAugments(dataMode);
  const [buildScope, setBuildScope] = useViewState("champions.buildScope", "mine");
  // Modes are never mixed; with no single mode picked it is Mayhem, as on the tier list
  const everyoneQueue = scopedQueue ?? QUEUE_SCOPE_MAYHEM;
  const [activeAccountRaw] = useActiveAccount();
  const account = activeAccountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccountRaw;

  const augmentData = useAugmentData(patch);
  const itemData = useItemData(patch);
  const runeData = useRuneData();

  // Queries that failed, so the page can say so instead of showing empty panels
  const failed: Array<() => Promise<void>> = [];
  const tracked = <Q extends { error: string | null; refetch: () => Promise<void> }>(query: Q) => {
    if (query.error) failed.push(query.refetch);
    return query;
  };

  const { data: allStats, loading: allStatsLoading } = tracked(
    useIpc<ChampionStats[]>(
      () => window.api.getChampionStats(patch, scopedQueue, account, timePeriod, role),
      [patch, scopedQueue, account, timePeriod, role],
    ),
  );
  const { data: detail } = tracked(
    useIpc<ChampionDetailStats>(
      () => window.api.getChampionDetailStats(id, patch, scopedQueue, account, timePeriod, role),
      [id, patch, scopedQueue, account, timePeriod, role],
    ),
  );
  const { data: globalDetail } = tracked(
    useIpc<GlobalChampionDetail | null>(
      () => window.api.getGlobalChampionDetail(id, patch, scopedQueue, account, timePeriod, role),
      [id, patch, scopedQueue, account, timePeriod, role],
    ),
  );
  const { data: weekly } = tracked(
    useIpc<ChampionWeeklyWinRate[]>(
      () => window.api.getChampionWeeklyWinRate(id, account, scopedQueue, patch, timePeriod, role),
      [id, account, scopedQueue, patch, timePeriod, role],
    ),
  );
  const { data: roles } = tracked(
    useIpc<ChampionRoleStat[]>(
      () => window.api.getChampionRoleStats(id, patch, scopedQueue, account, timePeriod),
      [id, patch, scopedQueue, account, timePeriod],
    ),
  );
  const { data: queues } = tracked(
    useIpc<ChampionQueueStat[]>(
      () => window.api.getChampionQueueStats(id, account, scopedQueue, patch, timePeriod, role),
      [id, account, scopedQueue, patch, timePeriod, role],
    ),
  );
  const { data: keystones } = tracked(
    useIpc<ChampionKeystoneStat[]>(
      () =>
        hasRunes
          ? window.api.getChampionKeystones(id, account, timePeriod, scopedQueue, patch, role)
          : Promise.resolve([]),
      [id, account, timePeriod, scopedQueue, patch, hasRunes, role],
    ),
  );
  const { data: augments } = tracked(
    useIpc<AugmentStats[]>(
      () =>
        window.api.getAugmentStats(id ?? undefined, patch, scopedQueue, account, timePeriod, role),
      [id, patch, scopedQueue, account, timePeriod, role],
    ),
  );
  const { data: matchups } = tracked(
    useIpc<ChampionMatchupRow[] | null>(
      () =>
        window.api.getChampionMatchupList(
          id,
          patch,
          scopedQueue,
          account,
          timePeriod,
          undefined,
          role,
        ),
      [id, patch, scopedQueue, account, timePeriod, role],
    ),
  );
  const { data: allies } = tracked(
    useIpc<ChampionAllyRow[] | null>(
      () => window.api.getChampionAllyStats(id, patch, scopedQueue, account, timePeriod, role),
      [id, patch, scopedQueue, account, timePeriod, role],
    ),
  );
  const { data: records } = tracked(
    useIpc<ChampionRecordsResult | null>(
      () => window.api.getChampionRecords(id, patch, scopedQueue, account, timePeriod, role),
      [id, patch, scopedQueue, account, timePeriod, role],
    ),
  );
  const { data: history } = tracked(
    useIpc<{ matches: MatchListItem[]; total: number }>(
      () =>
        window.api.getChampionMatchHistory(id, 8, 0, patch, scopedQueue, account, timePeriod, role),
      [id, patch, scopedQueue, account, timePeriod, role],
    ),
  );

  const stats = useMemo(() => {
    if (id !== null) return allStats?.find((item) => item.champion_id === id) ?? null;
    return allStats ? sumChampionStats(allStats) : null;
  }, [allStats, id]);
  const name = id === null ? "All champions" : getChampionName(champData, id);
  const mostPlayedId = allStats?.[0]?.champion_id;

  // Back from a match returns to the same place on this page
  const place = useListPlace(
    `champion:${championId}`,
    "",
    // The sections below load separately; restoring earlier would clamp to a shorter page
    [allStats, detail, weekly, history, augments].every((q) => q !== null && q !== undefined),
  );

  const recentMatches = history?.matches ?? [];
  const recentWins = recentMatches.filter((m) => m.win === 1).length;

  const streak = useMemo(() => {
    const matches = history?.matches ?? [];
    if (matches.length === 0) return null;
    const type = matches[0].win === 1 ? "W" : "L";
    const idx = matches.findIndex((m) => (m.win === 1 ? "W" : "L") !== type);
    // Only the latest few games are loaded, so a run through all of them may be longer
    const more = idx === -1 && (history?.total ?? 0) > matches.length;
    return { type, count: idx === -1 ? matches.length : idx, more };
  }, [history]);

  const weeks = useMemo(() => {
    const entries = (weekly ?? []).slice().sort((a, b) => a.weekStart - b.weekStart);
    const total = entries.reduce((n, e) => n + e.games, 0);
    const won = entries.reduce((n, e) => n + e.wins, 0);
    return { entries, total, won };
  }, [weekly]);

  // Best / worst opponents and allies need a minimum sample or a 1-0 looks like a trend
  const rated = <T extends { games: number }>(rows: T[] | null | undefined) =>
    (rows ?? []).filter((r) => r.games >= MIN_MATCHUP_GAMES);
  const bestMatchups = rated(matchups)
    .sort((a, b) => rateOf(b) - rateOf(a))
    .slice(0, 5);
  const worstMatchups = rated(matchups)
    .sort((a, b) => rateOf(a) - rateOf(b))
    .slice(0, 5);
  const bestAllies = rated(allies)
    .sort((a, b) => rateOf(b) - rateOf(a))
    .slice(0, 5);

  const topItems = mergeItemsByName(
    (globalDetail?.items ?? []).filter((item) => !item.isTrinket),
    (itemId) => getItemName(itemData, itemId),
  ).slice(0, 12);
  const topAugments = (augments ?? [])
    .slice()
    .sort((a, b) => b.picks - a.picks)
    .slice(0, 12);
  const topKeystones = (keystones ?? [])
    .slice()
    .sort((a, b) => b.picks - a.picks)
    .slice(0, 5);

  const shownRecords = RECORD_KEYS.map((key) => records?.records.find((r) => r.key === key)).filter(
    (r): r is NonNullable<typeof r> => r != null && r.value > 0,
  );

  const backButton = <BackLink to="/champions" label="All champions" />;

  const heroKey = champData[id ?? mostPlayedId ?? 0]?.key;
  const heroSrc = useSplashSrc(heroKey, heroKey && CHAMPION_SPLASH_URL(heroKey));
  if (allStatsLoading && !allStats) {
    return (
      <div className="flex w-full flex-col gap-[var(--theme-space-gap)]">
        {backButton}
        <p className="py-10 text-center text-body text-lol-text">Loading…</p>
      </div>
    );
  }
  const retry = () => failed.forEach((refetch) => void refetch());
  const failedNotice = failed.length > 0 && (
    <div className="flex flex-wrap items-center justify-center gap-2 text-body text-lol-text">
      <p role="status">Some champion statistics could not be loaded.</p>
      <Button type="button" size="sm" variant="outline" onClick={retry}>
        Retry
      </Button>
    </div>
  );
  // The roles this champion was played in; the picked one stays, so it can always be cleared
  const playedRoles = Object.keys(ROLE_LABELS).filter(
    (r) => r !== "UNKNOWN" && (r === role || roles?.some((row) => row.role === r)),
  );
  const roleFilter = hasRoles && playedRoles.length > 0 && (
    <div className="flex flex-wrap gap-1">
      <FilterChip active={!role} onClick={() => setPickedRole(undefined)}>
        All roles
      </FilterChip>
      {playedRoles.map((r) => (
        <FilterChip key={r} active={r === role} onClick={() => setPickedRole(r)}>
          {ROLE_LABELS[r]}
        </FilterChip>
      ))}
    </div>
  );
  const buildComparison = id !== null && (
    <Section title="Compare my builds">
      <OwnedBuildComparison
        championId={id}
        patch={patch}
        account={account}
        queue={everyoneQueue}
        timePeriod={timePeriod}
        role={role}
      />
    </Section>
  );
  if (!stats || stats.games === 0) {
    return (
      <div className="flex w-full flex-col gap-[var(--theme-space-gap)]">
        {backButton}
        {buildComparison && patch && <PatchSelect value={patch} onChange={setPatch} />}
        {role && roleFilter}
        {failedNotice || (
          <p className="py-10 text-center text-body text-lol-text">
            {id === null ? "No games" : "No games with this champion"} for the selected filters.
          </p>
        )}
        {buildComparison}
        {id !== null && <EveryoneBuild championId={id} queue={everyoneQueue} patch={patch} />}
        {id !== null && <EveryoneBuildOrder championId={id} queue={everyoneQueue} patch={patch} />}
        {id !== null && <EveryoneMatchups championId={id} queue={everyoneQueue} patch={patch} />}
      </div>
    );
  }

  const games = stats.games;
  const wins = stats.wins;
  const wr = (wins / games) * 100;
  const kda = stats.deaths > 0 ? (stats.kills + stats.assists) / stats.deaths : null;
  const pct = (v: number | null | undefined) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);
  const scrollToId = (target: string) =>
    document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const heroStats: { label: string; value: string; sub?: string; cls?: string }[] = [
    { label: "KDA", value: kda != null ? kda.toFixed(2) : "∞" },
    {
      label: "Rating",
      value: stats.avg_score != null ? stats.avg_score.toFixed(0) : "—",
      cls: stats.avg_score != null ? scoreClass(stats.avg_score) : "text-lol-text",
    },
    {
      label: id === null ? "MVP" : "MVP / ACE",
      value: id === null ? formatNumber(stats.mvps) : `${stats.mvps} / ${stats.aces}`,
      sub: id === null ? `${formatNumber(stats.aces)} ACE` : undefined,
    },
    { label: "Kill participation", value: pct(detail?.killParticipation), cls: "text-lol-assist" },
    ...(dataMode === "arena"
      ? []
      : [
          {
            label: "CS / min",
            value: stats.avg_cs_per_min != null ? stats.avg_cs_per_min.toFixed(1) : "—",
          },
        ]),
    {
      label: "Avg damage",
      value: formatNumber(stats.avg_damage),
      sub: `${pct(detail?.damageShare)} share`,
    },
    { label: "Avg gold", value: formatNumber(stats.avg_gold) },
  ];
  // One line built from the page's own numbers, in the manner of a film synopsis
  const blurb =
    id === null
      ? null
      : [
          topItems[0] ? `Core item ${getItemName(itemData, topItems[0].item_id)}.` : null,
          topAugments[0]
            ? `Favourite augment ${getAugmentName(augmentData, topAugments[0].augment_id)}.`
            : null,
          bestAllies[0]
            ? `Wins most alongside ${getChampionName(champData, bestAllies[0].championId)}.`
            : null,
        ]
          .filter(Boolean)
          .join(" ") || null;

  // Beside the two build lists, or a full row when "Everyone" stands above it
  const recordsSpan = id !== null && buildScope === "everyone" ? "xl:col-span-full" : "";

  return (
    <QualityModeContext.Provider value={qualityMode(scopedQueue)}>
      <div ref={place.ref} className="flex w-full flex-col gap-[var(--theme-space-gap)]">
        <section className="on-art relative isolate -mx-[var(--rr-gutter)] -mt-4 flex shrink-0 overflow-hidden">
          {heroSrc && (
            <img
              key={heroSrc}
              src={heroSrc}
              alt=""
              className="rr-art absolute inset-y-0 left-[5%] -z-10 h-full w-full object-cover object-[70%_18%]"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          )}
          <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,var(--theme-bg)_6%,color-mix(in_srgb,var(--theme-bg)_60%,transparent)_45%,transparent_85%),linear-gradient(180deg,color-mix(in_srgb,var(--theme-bg)_45%,transparent)_0%,transparent_30%,transparent_55%,var(--theme-bg)_100%)]" />
          <div className="flex w-full flex-col gap-[clamp(24px,calc(var(--cw,1200px)*0.024),48px)] px-[var(--rr-gutter)] pb-0 pt-[clamp(28px,calc(var(--cw,1200px)*0.038),64px)]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="[&>a]:rounded-item [&>a]:text-[14px]">{backButton}</div>
              <div className="mt-9 flex flex-wrap items-center gap-1 rounded-tile border border-white/[0.12] bg-[color-mix(in_srgb,var(--theme-bg)_86%,transparent)] p-[3px] backdrop-blur [&_button]:h-[27px] [&_button]:text-[13px]">
                <QueueSelect value={queue} onChange={setQueue} />
                <div className="[&_button]:border-transparent [&_button]:bg-transparent [&_button]:px-3 [&_button]:font-semibold">
                  <PatchSelect value={patch} onChange={setPatch} />
                </div>
                <PeriodButtons value={timePeriod} onChange={setTimePeriod} />
              </div>
            </div>
            {roleFilter}
            {failedNotice}
            <div className="max-w-[min(880px,76%)]">
              <h1 className="text-[length:var(--rr-display)] [overflow-wrap:anywhere] font-[645] leading-[1.04] tracking-[-0.072em] text-lol-text-bright">
                {name}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[clamp(15px,1.15vw,22px)]">
                <span className="font-bold">
                  <QualityValue tier={rateTier(wr, games, qualityMode(scopedQueue))} games={games}>
                    {wr.toFixed(1)}% win rate
                  </QualityValue>
                </span>
                <span className="text-lol-text-bright/80">
                  {formatNumber(games)} {games === 1 ? "game" : "games"} · {formatNumber(wins)}W{" "}
                  {formatNumber(games - wins)}L
                </span>
                {id !== null && champData[id]?.class && (
                  <span className="rounded-tile bg-white/[0.08] px-2 py-0.5 text-[12px] font-semibold text-lol-text-bright">
                    {champData[id]?.class}
                  </span>
                )}
                {streak && (
                  <span
                    className={`rounded-tile px-2 py-0.5 text-[12px] font-semibold ${
                      streak.type === "W"
                        ? "bg-lol-win/15 text-lol-win"
                        : "bg-lol-loss/15 text-lol-loss-text"
                    }`}
                  >
                    {streak.type}
                    {streak.count}
                    {streak.more && "+"} streak
                  </span>
                )}
                <span className="font-bold tabular-nums">
                  <span className="text-lol-text-bright">{stats.avg_kills.toFixed(1)}</span>
                  <span className="text-fg-subtle"> / </span>
                  <span className="text-lol-loss-text">{stats.avg_deaths.toFixed(1)}</span>
                  <span className="text-fg-subtle"> / </span>
                  <span className="text-lol-assist">{stats.avg_assists.toFixed(1)}</span>
                </span>
              </div>
              {blurb && (
                <p className="mt-1.5 text-[clamp(14px,1.04vw,18px)] text-lol-text-bright/90 [text-wrap:balance]">
                  {blurb}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => scrollToId("champion-build")}
                  className="inline-flex h-[34px] items-center gap-2 rounded-item bg-button px-4 text-[13px] font-semibold text-on-button transition-colors hover:bg-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender"
                >
                  <ChevronDown size={15} />
                  How it is built
                </button>
                <button
                  type="button"
                  onClick={() => scrollToId("champion-games")}
                  className="inline-flex h-[34px] items-center gap-2 rounded-item border border-white/[0.15] bg-black/45 px-4 text-[13px] font-semibold text-lol-text-bright backdrop-blur transition-colors hover:bg-card-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender"
                >
                  <History size={15} />
                  Recent games
                </button>
              </div>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] xl:grid-cols-12">
          <section className={`app-tile min-w-0 xl:col-span-7 ${PANEL_BIG}`}>
            <Title
              aside={
                <span className="text-[11px] text-lol-text-bright/80">
                  last {weeks.entries.length} weeks played · dashed line: average
                </span>
              }
            >
              Win rate over time
            </Title>
            {weeks.entries.length >= 2 ? (
              <WeeklyBars
                entries={weeks.entries}
                total={weeks.total}
                won={weeks.won}
                overallGames={globalDetail?.games ?? 0}
                overall={
                  globalDetail && globalDetail.games > 0
                    ? (globalDetail.wins / globalDetail.games) * 100
                    : null
                }
              />
            ) : (
              <Empty text="Needs games in at least two weeks to show a trend" />
            )}
          </section>

          <div className="grid min-w-0 xl:col-span-5">
            <BentoStats stats={heroStats} stacked />
          </div>
        </div>

        {id === null && detail && <SummaryPanels detail={detail} mode={dataMode} />}

        {/* Roles and runes only where the mode has them; one queue alone would only repeat the header */}
        {id !== null && (hasRoles || hasRunes || (queues?.length ?? 0) > 1) && (
          <div
            className={`grid grid-cols-1 gap-[var(--theme-space-gap)] ${hasRoles ? "xl:grid-cols-3" : hasRunes ? "xl:grid-cols-2" : ""}`}
          >
            {hasRoles && (
              <Section title="Roles">
                {(roles ?? []).length > 0 ? (
                  (roles ?? [])
                    .slice()
                    .sort((a, b) => b.games - a.games)
                    .map((r) => (
                      <RateRow
                        key={r.role}
                        icon={<span className="block w-0" />}
                        name={ROLE_LABELS[r.role] ?? r.role}
                        games={r.games}
                        wins={r.wins}
                      />
                    ))
                ) : (
                  <Empty />
                )}
              </Section>
            )}
            <Section title="Queues">
              {(queues ?? []).length > 0 ? (
                (queues ?? [])
                  .slice()
                  .sort((a, b) => b.games - a.games)
                  .map((q) => (
                    <RateRow
                      key={q.queueId}
                      icon={<span className="block w-0" />}
                      name={QUEUE_LABELS[q.queueId] ?? `Queue ${q.queueId}`}
                      games={q.games}
                      wins={q.wins}
                    />
                  ))
              ) : (
                <Empty />
              )}
            </Section>
            {hasRunes && (
              <Section title="Keystones">
                {topKeystones.length > 0 ? (
                  topKeystones.map((k) => (
                    <RateRow
                      key={k.runeId}
                      icon={
                        <RuneIcon runeId={k.runeId} path={runeData[k.runeId]?.icon} size={34} />
                      }
                      name={runeData[k.runeId]?.name ?? `Rune ${k.runeId}`}
                      games={k.picks}
                      wins={k.wins}
                    />
                  ))
                ) : (
                  <Empty />
                )}
              </Section>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="champion-build"
            className="scroll-mt-4 text-section font-semibold tracking-[-0.044em] text-lol-text-bright"
          >
            How {name} <span className="text-lol-text">is built.</span>
          </h2>
          {id !== null && (
            <Segmented
              items={[
                { name: "mine", label: "Mine" },
                { name: "everyone", label: "Everyone" },
              ]}
              value={buildScope}
              onChange={setBuildScope}
            />
          )}
        </div>
        {id !== null && buildScope === "everyone" && (
          <>
            <EveryoneBuild championId={id} queue={everyoneQueue} patch={patch} />
            <EveryoneBuildOrder championId={id} queue={everyoneQueue} patch={patch} />
          </>
        )}
        {buildScope === "mine" && buildComparison}
        <div
          className={`grid grid-cols-1 gap-[var(--theme-space-gap)] ${hasAugments ? "xl:grid-cols-3" : "xl:grid-cols-2"}`}
        >
          {(id === null || buildScope === "mine") && (
            <>
              <Section title="Most built items">
                {topItems.length > 0 ? (
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-2">
                    {topItems.map((item) => (
                      <RateTile
                        key={item.item_id}
                        to={`/items/${item.item_id}`}
                        icon={<ItemIcon itemId={item.item_id} size={38} patch={patch} />}
                        name={getItemName(itemData, item.item_id)}
                        games={item.picks}
                        wins={item.wins}
                      />
                    ))}
                  </div>
                ) : (
                  <Empty />
                )}
              </Section>
              {hasAugments && (
                <Section title="Most picked augments">
                  {topAugments.length > 0 ? (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-2">
                      {topAugments.map((a) => (
                        <RateTile
                          key={a.augment_id}
                          to={`/augments/${a.augment_id}`}
                          icon={<AugmentIcon augmentId={a.augment_id} size={38} />}
                          name={getAugmentName(augmentData, a.augment_id)}
                          games={a.picks}
                        />
                      ))}
                    </div>
                  ) : (
                    <Empty />
                  )}
                </Section>
              )}
            </>
          )}
          {shownRecords.length > 0 && (
            <Section title="Personal records" className={recordsSpan}>
              <div className="grid grid-cols-2 gap-3">
                {shownRecords.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    disabled={r.gameId == null}
                    onClick={() => r.gameId != null && navigate(`/match/${r.gameId}`)}
                    className="rounded-card border border-transparent bg-black/25 px-3.5 py-3 text-left transition-colors enabled:hover:border-lavender/60"
                  >
                    <div className="text-[12px] text-lol-text-bright/85">{r.label}</div>
                    <div className="mt-0.5 text-[clamp(22px,1.8vw,36px)] font-semibold tracking-[-0.05em] tabular-nums text-lol-text-bright">
                      {DURATION_RECORDS.has(r.key)
                        ? formatDuration(r.value)
                        : formatPlain(r.value, 2)}
                    </div>
                  </button>
                ))}
              </div>
            </Section>
          )}
        </div>

        <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] xl:grid-cols-3">
          {(
            [
              ["Best matchups", bestMatchups],
              ["Worst matchups", worstMatchups],
              ["Best duo partners", bestAllies],
            ] as Array<[string, Array<ChampionMatchupRow | ChampionAllyRow>]>
          ).map(([title, rows]) => (
            <Section key={title} title={title} hint={`min ${MIN_MATCHUP_GAMES} games`}>
              {rows.length > 0 ? (
                rows.map((r) => (
                  <RateRow
                    key={r.championId}
                    icon={
                      <ChampionIcon championId={r.championId} size={34} className="rounded-tile" />
                    }
                    name={getChampionName(champData, r.championId)}
                    games={r.games}
                    wins={r.wins}
                  />
                ))
              ) : (
                <Empty />
              )}
            </Section>
          ))}
        </div>
        {id !== null && <EveryoneMatchups championId={id} queue={everyoneQueue} patch={patch} />}

        <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] xl:grid-cols-12">
          <Section title="Details" className="xl:col-span-4">
            <MiniStat
              label="Avg game length"
              value={detail ? formatDuration(Math.round(detail.avgGameLength)) : "—"}
            />
            <MiniStat
              label="Total time played"
              value={detail ? formatPlaytime(detail.totalTimePlayed) : "—"}
            />
            <MiniStat label="Gold / min" value={detail ? formatPlain(detail.goldPerMin, 0) : "—"} />
            <MiniStat
              label="Avg damage taken"
              value={detail ? formatNumber(detail.avgDamageTaken) : "—"}
            />
            <MiniStat label="Avg heal" value={detail ? formatNumber(detail.avgHeal) : "—"} />
            <MiniStat
              label="Total K / D / A"
              value={`${formatNumber(stats.kills)} / ${formatNumber(stats.deaths)} / ${formatNumber(stats.assists)}`}
            />
            <MiniStat label="Double kills" value={formatNumber(stats.double_kills)} />
            <MiniStat label="Triple kills" value={formatNumber(stats.triple_kills)} />
            <MiniStat label="Quadra kills" value={formatNumber(stats.quadra_kills)} />
            <MiniStat label="Penta kills" value={formatNumber(stats.penta_kills)} />
          </Section>
          {id !== null && detail && (
            <>
              <Section title="Wins vs losses" className="xl:col-span-8">
                <ChampionWinsLosses
                  detail={detail}
                  wins={stats.wins}
                  losses={stats.games - stats.wins}
                />
              </Section>
              <Section title="Counters" hint="Average per game" className="xl:col-span-4">
                <ChampionCounters counters={detail.counters} />
              </Section>
            </>
          )}
          <Section title="What kills you" hint="From match timelines" className="xl:col-span-8">
            <DeathSummaryView
              filter={{
                queue: scopedQueue,
                account,
                days: DEATH_DAYS[timePeriod],
                patch,
                championId: id,
              }}
            />
          </Section>
        </div>

        <KillMap
          filter={{
            queue: scopedQueue,
            account,
            days: DEATH_DAYS[timePeriod],
            patch,
            championId: id,
          }}
        />

        <div id="champion-games" className="scroll-mt-4">
          <section className="app-tile min-w-0">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className={`flex items-baseline gap-3 ${PANEL_HEADING}`}>
                Recent games
                {/* The list keeps remakes and practice games, the numbers above leave them out */}
                <span className="text-caption font-normal text-lol-text">
                  {history?.total ?? 0} total
                  {(history?.total ?? 0) > games ? " · incl. games not counted above" : ""}
                </span>
              </h2>
              {recentMatches.length > 0 && (
                <div className="flex items-center gap-2 text-caption">
                  <span className="text-lol-text">Last {recentMatches.length}</span>
                  <span className="font-semibold text-lol-win">{recentWins}W</span>
                  <span className="font-semibold text-lol-loss-text">
                    {recentMatches.length - recentWins}L
                  </span>
                  <span className="ml-1 flex gap-1">
                    {recentMatches.map((m) => (
                      <i
                        key={m.game_id}
                        className={`block h-4 w-1.5 rounded-item ${m.win === 1 ? "bg-lol-win" : "bg-lol-loss"}`}
                      />
                    ))}
                  </span>
                </div>
              )}
            </div>
            {recentMatches.length > 0 ? (
              // The same cards as Match History; narrow windows scroll the list, not the page
              <div className="pb-1 max-[1050px]:overflow-x-auto">
                <div className={`${MATCH_LIST_CLASS} flex flex-col gap-2`}>
                  <MatchCardHeader />
                  {recentMatches.map((match) => (
                    <MatchCard
                      key={match.game_id}
                      match={match}
                      championName={getChampionName(champData, match.champion_id)}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <Empty text="No games" />
            )}
          </section>
        </div>
      </div>
    </QualityModeContext.Provider>
  );
}
