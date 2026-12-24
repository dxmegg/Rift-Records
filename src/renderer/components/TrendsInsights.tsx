import { Link } from "react-router-dom";
import type { ChampionMatchupRow, MatchInsights } from "../../shared/api";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useScopedIpc } from "../hooks/useIpc";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { formatNumber } from "../lib/format";
import { matchupMinGames, MIN_GAMES, opponentLists } from "../lib/trendStats";
import type { Opponent } from "../lib/trendStats";
import { TRENDS_RANGE_DAYS } from "../../shared/trendsRange";
import type { TrendsRange } from "../../shared/api";
import ChampionIcon from "./ChampionIcon";
import { QUEUE_LABELS } from "../../shared/queues";
import { TipBody } from "./TimeSeriesChart";
import { useQualityMode } from "./QualityValue";
import { rateColor, TrendRate } from "./TrendRate";
import { Figure } from "./TrendsView";
import {
  Delta,
  Empty,
  Hover,
  rate,
  RateColumns,
  ROW,
  Tile,
  TrendsState,
  WinLoss,
} from "./trends/shared";

const LIST_SIZE = 10;
const LEAD_STATES = [
  { label: "Behind", sub: "2,000+ gold" },
  { label: "Behind", sub: "under 2,000" },
  { label: "Ahead", sub: "under 2,000" },
  { label: "Ahead", sub: "2,000+ gold" },
];
// The comeback figure reads the 10-minute row, when a lead has had time to grow
const COMEBACK_MINUTE = 10;

const queueName = (queueId: number) => QUEUE_LABELS[queueId] ?? `Queue ${queueId}`;
const plural = (games: number) => `${formatNumber(games)} ${games === 1 ? "game" : "games"}`;

function Summary({
  rows,
  data,
  average,
  games,
  wins,
}: {
  rows: ChampionMatchupRow[];
  data: MatchInsights | null;
  average: number;
  games: number;
  wins: number;
}) {
  const quality = useQualityMode();
  const champions = useChampionData();
  const top = opponentLists(rows, MIN_GAMES, 1).mostFaced[0];
  const splash = top ? champions[top.championId]?.key : undefined;
  const behind = data?.leads.find((l) => l.minute === COMEBACK_MINUTE)?.buckets[0];
  const comeback = behind ? rate(behind.wins, behind.games) : 0;
  return (
    <div className="@container xl:col-span-12">
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 @3xl:grid-cols-4">
        <Figure label="champions faced" value={formatNumber(rows.length)} />
        <Figure
          label="most faced"
          art={splash ? CHAMPION_SPLASH_URL(splash) : undefined}
          value={top ? getChampionName(champions, top.championId) : "—"}
          note={
            top ? `${plural(top.games)} · ${rate(top.wins, top.games).toFixed(0)}% won` : undefined
          }
        />
        <Figure
          label="win rate"
          value={games ? `${average.toFixed(0)}%` : "—"}
          note={games ? `${wins}W–${games - wins}L` : undefined}
          style={games ? { color: rateColor(average, games, quality) } : undefined}
        />
        <Figure
          label="comeback rate"
          value={behind?.games ? `${comeback.toFixed(0)}%` : "—"}
          note={
            behind?.games
              ? `${behind.wins} of ${plural(behind.games)} · 2k+ behind at ${COMEBACK_MINUTE} min`
              : "needs saved timelines"
          }
          style={behind?.games ? { color: rateColor(comeback, behind.games, quality) } : undefined}
        />
      </div>
    </div>
  );
}

// Win rate by the gold lead after 5, 10 and 15 minutes
function GoldLead({ leads, average }: { leads: MatchInsights["leads"]; average: number }) {
  const quality = useQualityMode();
  const timed = leads.filter((l) => l.games > 0);
  return (
    <Tile
      title="Does an early gold lead win the game?"
      info="Share of games won by how far ahead or behind your team was in gold at that minute: your team's gold minus the enemy team's. Only games with a saved timeline count. Cells with fewer than 3 games are faded."
      className="xl:col-span-7"
    >
      {timed.length === 0 ? (
        <Empty text="No timelines saved yet" />
      ) : (
        <div className="flex flex-1 flex-col justify-center gap-2">
          <div className="grid grid-cols-[96px_repeat(4,minmax(0,1fr))] gap-2 text-center">
            <span />
            {LEAD_STATES.map((state, i) => (
              <div key={i} className="leading-tight">
                <div
                  className={`text-title font-bold ${i < 2 ? "text-lol-loss-text" : "text-lol-win"}`}
                >
                  {state.label}
                </div>
                <div className="text-body text-lol-text">{state.sub}</div>
              </div>
            ))}
          </div>
          {timed.map((lead) => (
            <div
              key={lead.minute}
              className="grid grid-cols-[96px_repeat(4,minmax(0,1fr))] items-stretch gap-2"
            >
              <div className="flex flex-col justify-center">
                <b className="font-display text-section text-lol-text-bright">{lead.minute} min</b>
                {lead.avgCs != null && (
                  <span className="text-body text-lol-text">your CS {lead.avgCs.toFixed(1)}</span>
                )}
              </div>
              {lead.buckets.map((bucket, i) => {
                const value = rate(bucket.wins, bucket.games);
                const thin = bucket.games < MIN_GAMES;
                return (
                  <Hover
                    key={i}
                    tip={
                      <TipBody
                        title={`${LEAD_STATES[i].label} ${LEAD_STATES[i].sub} at ${lead.minute} min`}
                        value={bucket.games ? `${value.toFixed(0)}%` : "—"}
                        valueColor={
                          bucket.games && !thin
                            ? rateColor(value, bucket.games, quality)
                            : undefined
                        }
                        compare={
                          bucket.games && !thin ? (
                            <Delta
                              value={value}
                              to={average}
                              what="your win rate"
                              unit=" pp"
                              digits={1}
                              shown={`${average.toFixed(0)}%`}
                            />
                          ) : undefined
                        }
                        detail={
                          <>
                            <WinLoss games={bucket.games} wins={bucket.wins} />
                            {thin ? " (too few to judge)" : ""}
                          </>
                        }
                      />
                    }
                  >
                    <div
                      className={`flex flex-col items-center justify-center py-5 transition-[filter] hover:brightness-125 ${ROW} ${thin ? "opacity-50" : ""}`}
                    >
                      <b
                        className="font-display text-headline leading-tight tabular-nums"
                        style={{
                          color: bucket.games ? rateColor(value, bucket.games, quality) : undefined,
                        }}
                      >
                        {bucket.games ? `${value.toFixed(0)}%` : "—"}
                      </b>
                      <span className="text-body text-lol-text">{plural(bucket.games)}</span>
                    </div>
                  </Hover>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </Tile>
  );
}

function Classes({
  classes,
  average,
}: {
  classes: { label: string; games: number; wins: number }[];
  average: number;
}) {
  return (
    <Tile
      title="Against champion classes"
      info="Your win rate against each class of champion on the enemy team. A game counts once for every enemy of that class, so the games add up to more than you played."
      className="xl:col-span-5"
    >
      {classes.length === 0 ? (
        <Empty />
      ) : (
        <RateColumns rows={classes} average={average} height={235} />
      )}
    </Tile>
  );
}

function Opponents({
  title,
  info,
  rows,
  empty,
}: {
  title: string;
  info: string;
  rows: Opponent[];
  empty: string;
}) {
  const champions = useChampionData();
  return (
    <Tile title={title} info={info} className="xl:col-span-4">
      {rows.length === 0 ? (
        <Empty text={empty} />
      ) : (
        <div className="scroll-themed flex max-h-[430px] flex-col gap-1.5 overflow-y-auto pr-1">
          {rows.map((row) => (
            <Link
              key={row.championId}
              to={`/champions/${row.championId}`}
              className={`flex items-center gap-3 px-2.5 py-2.5 transition-colors hover:bg-white/[0.05] ${ROW}`}
            >
              <ChampionIcon championId={row.championId} size={50} className="rounded-tile" />
              <div className="w-28 min-w-0 shrink-0">
                <div className="truncate text-title font-bold text-lol-text-bright">
                  {getChampionName(champions, row.championId)}
                </div>
                <div className="text-body text-lol-text">{plural(row.games)}</div>
              </div>
              <div className="min-w-0 flex-1">
                <TrendRate wins={row.wins} games={row.games} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </Tile>
  );
}

type Economy = MatchInsights["queues"][number];
const METRICS: {
  label: string;
  value: (q: Economy) => number | null;
  format: (v: number) => string;
}[] = [
  { label: "Gold / min", value: (q) => q.goldPerMin, format: (v) => v.toFixed(0) },
  { label: "CS / min", value: (q) => q.csPerMin, format: (v) => v.toFixed(1) },
  {
    label: "Damage to objectives",
    value: (q) => q.objectiveDamage,
    format: (v) => formatNumber(Math.round(v)),
  },
  {
    label: "Damage to turrets",
    value: (q) => q.turretDamage,
    format: (v) => formatNumber(Math.round(v)),
  },
];

// Bars per queue side by side; with one queue the period before stands beside it instead
function EconomyPanel({
  queues,
  previous,
}: {
  queues: MatchInsights["queues"];
  previous: MatchInsights["queues"] | null;
}) {
  const shown = queues.filter((q) => q.games >= MIN_GAMES);
  const single = shown.length === 1 ? shown[0] : null;
  const before = single ? previous?.find((q) => q.queueId === single.queueId) : undefined;
  const bars: { label: string; games: number; economy: Economy; previous?: boolean }[] = single
    ? [
        { label: "This period", games: single.games, economy: single },
        ...(before
          ? [{ label: "Period before", games: before.games, economy: before, previous: true }]
          : []),
      ]
    : shown.map((q) => ({ label: queueName(q.queueId), games: q.games, economy: q }));
  return (
    <Tile
      title="Economy by queue"
      note={single ? queueName(single.queueId) : undefined}
      info={
        single
          ? "Your gold and CS per minute of game time and your average objective and turret damage per game, against the period of the same length just before (when you played then)."
          : `Your gold and CS per minute of game time and your average objective and turret damage per game in each queue. Queues with fewer than ${MIN_GAMES} games are left out.`
      }
      className="xl:col-span-12"
    >
      {bars.length === 0 ? (
        <Empty />
      ) : (
        <div className="@container">
          <div className="grid grid-cols-1 gap-x-8 gap-y-5 @3xl:grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
            {METRICS.filter(
              // Where turrets are the only objective (Mayhem) Riot reports the same number twice
              (metric) =>
                metric.label !== "Damage to objectives" ||
                bars.some((b) => b.economy.objectiveDamage !== b.economy.turretDamage),
            ).map((metric) => {
              const max = Math.max(...bars.map((b) => metric.value(b.economy) ?? 0), 1e-9);
              const now = single ? metric.value(single) : null;
              const then = before ? metric.value(before) : null;
              return (
                <div key={metric.label}>
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <span className="text-body font-bold  text-lol-text">{metric.label}</span>
                    {now != null && then != null && then > 0 && (
                      <b
                        className="text-body"
                        style={{
                          color: now >= then ? "var(--theme-win)" : "var(--theme-loss-text)",
                        }}
                      >
                        {now >= then ? "▲" : "▼"} {(Math.abs(now / then - 1) * 100).toFixed(0)}%
                      </b>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    {/* A queue without turrets or objectives (Arena) reports 0: left out, not a bar */}
                    {bars
                      .filter((bar) => metric.value(bar.economy))
                      .map((bar) => {
                        const value = metric.value(bar.economy);
                        return (
                          <div key={bar.label} className="flex items-center gap-3">
                            <div className="w-36 min-w-0 shrink-0">
                              <div className="text-title font-semibold leading-tight text-lol-text-bright">
                                {bar.label}
                              </div>
                              <div className="text-body text-lol-text">{plural(bar.games)}</div>
                            </div>
                            <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                              <div
                                className="h-full rounded-item"
                                style={{
                                  width: `${((value ?? 0) / max) * 100}%`,
                                  backgroundColor: bar.previous
                                    ? "var(--theme-text)"
                                    : "var(--theme-gold)",
                                }}
                              />
                            </div>
                            <b className="w-16 text-right font-display text-section tabular-nums text-lol-text-bright">
                              {value != null ? metric.format(value) : "—"}
                            </b>
                          </div>
                        );
                      })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Tile>
  );
}

// What the saved games say about gold leads, opponents and economy, whatever the date range
export function TrendsInsights({
  queue,
  account,
  range,
}: {
  queue?: number;
  account: string;
  range: TrendsRange;
}) {
  const champData = useChampionData();
  const days = TRENDS_RANGE_DAYS[range] ?? undefined;
  const insights = useScopedIpc<MatchInsights>(
    () => window.api.getMatchInsights(queue, account, days),
    [queue, account, days],
  );
  const opponents = useScopedIpc<ChampionMatchupRow[] | null>(
    () => window.api.getChampionMatchupList(null, undefined, queue, account, undefined, days),
    [queue, account, days],
  );
  const { data } = insights;
  const { data: matchups } = opponents;

  const rows = matchups ?? [];
  // Real games, not one per enemy as in the matchup rows
  const games = data?.queues.reduce((n, q) => n + q.games, 0) ?? 0;
  const wins = data?.queues.reduce((n, q) => n + q.wins, 0) ?? 0;
  const average = rate(wins, games);
  const minGames = matchupMinGames(games);
  const { easiest, hardest, mostFaced } = opponentLists(rows, minGames, LIST_SIZE);
  const classes = new Map<string, { games: number; wins: number }>();
  for (const r of rows) {
    const name = champData?.[r.championId]?.class;
    if (!name) continue;
    const total = classes.get(name) ?? { games: 0, wins: 0 };
    classes.set(name, { games: total.games + r.games, wins: total.wins + r.wins });
  }
  const classRows = [...classes]
    .map(([label, total]) => ({ label, ...total }))
    .sort((a, b) => b.games - a.games);
  const judged = `Only champions you met at least ${minGames} times in this range count, and no champion is in both lists.`;

  const error = insights.error ?? opponents.error;
  if (error)
    return (
      <TrendsState
        text="Failed to load matchups."
        error={error}
        onRetry={() => Promise.all([insights.refetch(), opponents.refetch()])}
      />
    );
  if (!data || insights.loading || opponents.loading)
    return <TrendsState text="Loading matchups…" />;
  if (games === 0) return <TrendsState text="No games in this range" />;

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
      <Summary rows={rows} data={data} average={average} games={games} wins={wins} />
      <GoldLead leads={data.leads} average={average} />
      <Classes classes={classRows} average={average} />
      <Opponents
        title="Hardest opponents"
        info={`The enemy champions you win least against. ${judged}`}
        rows={hardest}
        empty={`Needs more champions faced ${minGames}+ times`}
      />
      <Opponents
        title="Easiest opponents"
        info={`The enemy champions you win most against. ${judged}`}
        rows={easiest}
        empty={`No champion faced ${minGames}+ times yet`}
      />
      <Opponents
        title="Most faced"
        info="The enemy champions you met most often in this range, with your win rate against them."
        rows={mostFaced}
        empty="No opponents yet"
      />
      <EconomyPanel queues={data.queues} previous={data.previousQueues} />
    </div>
  );
}
