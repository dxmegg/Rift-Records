import { useEffect } from "react";
import { Link } from "react-router-dom";
import type { ChampionMatchupRow, MatchInsights } from "../../shared/api";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";
import { formatNumber } from "../lib/format";
import { MIN_GAMES, winRateGrade } from "../lib/trendStats";
import { TRENDS_RANGE_DAYS } from "../../shared/trendsRange";
import type { TrendsRange } from "../../shared/api";
import ChampionIcon from "./ChampionIcon";
import { QUEUE_LABELS } from "../../shared/queues";
import { Empty, Hover, rate, RateColumns, ROW, Tile } from "./trends/shared";

// Fewer games against one champion say nothing about the matchup
const MIN_MATCHUP_GAMES = 8;
const LEAD_STATES = [
  { label: "Behind", sub: "2,000+ gold" },
  { label: "Behind", sub: "under 2,000" },
  { label: "Ahead", sub: "under 2,000" },
  { label: "Ahead", sub: "2,000+ gold" },
];

const gradeStyle = (value: number, games: number) =>
  games < MIN_GAMES ? undefined : { color: winRateGrade(value).color };

// Win rate by the gold lead after 5, 10 and 15 minutes
function GoldLead({ leads }: { leads: MatchInsights["leads"] }) {
  const timed = leads.filter((l) => l.games > 0);
  return (
    <Tile
      title="Does an early gold lead win the game?"
      note="your team's gold minus the enemy team's"
      className="xl:col-span-8"
    >
      {timed.length === 0 ? (
        <Empty text="No timelines saved yet" />
      ) : (
        <div className="flex flex-1 flex-col justify-center gap-2">
          <div className="grid grid-cols-[88px_repeat(4,minmax(0,1fr))] gap-2 text-center">
            <span />
            {LEAD_STATES.map((state, i) => (
              <div key={i} className="leading-tight">
                <div
                  className={`text-[13px] font-bold ${i < 2 ? "text-lol-loss" : "text-lol-win"}`}
                >
                  {state.label}
                </div>
                <div className="text-[11px] text-lol-text">{state.sub}</div>
              </div>
            ))}
          </div>
          {timed.map((lead) => (
            <div
              key={lead.minute}
              className="grid grid-cols-[88px_repeat(4,minmax(0,1fr))] items-stretch gap-2"
            >
              <div className="flex flex-col justify-center">
                <b className="font-display text-[18px] text-lol-text-bright">{lead.minute} min</b>
                {lead.avgCs != null && (
                  <span className="text-[11px] text-lol-text">your CS {lead.avgCs.toFixed(1)}</span>
                )}
              </div>
              {lead.buckets.map((bucket, i) => {
                const value = rate(bucket.wins, bucket.games);
                return (
                  <Hover
                    key={i}
                    tip={`${bucket.wins}W–${bucket.games - bucket.wins}L over ${bucket.games} games, ${LEAD_STATES[i].label.toLowerCase()} ${LEAD_STATES[i].sub} at ${lead.minute} min`}
                  >
                    <div
                      className={`flex flex-col items-center justify-center py-2 ${ROW} ${bucket.games < MIN_GAMES ? "opacity-50" : ""}`}
                    >
                      <b
                        className="font-display text-[24px] tabular-nums text-lol-text"
                        style={gradeStyle(value, bucket.games)}
                      >
                        {bucket.games ? `${value.toFixed(0)}%` : "—"}
                      </b>
                      <span className="text-[11px] text-lol-text">{bucket.games} games</span>
                    </div>
                  </Hover>
                );
              })}
            </div>
          ))}
          <p className="text-center text-[11px] text-lol-text">
            share of games won, by how far ahead or behind your team was in gold at that minute
          </p>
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
    <Tile title="Against champion classes" note="win rate" className="xl:col-span-4">
      {classes.length === 0 ? (
        <Empty />
      ) : (
        <RateColumns rows={classes} average={average} height={170} />
      )}
    </Tile>
  );
}

function Opponents({
  title,
  note,
  rows,
}: {
  title: string;
  note: string;
  rows: ChampionMatchupRow[];
}) {
  const champions = useChampionData();
  return (
    <Tile title={title} note={note} className="xl:col-span-6">
      {rows.length === 0 ? (
        <Empty text={`No champion faced ${MIN_MATCHUP_GAMES} times yet`} />
      ) : (
        <div className="grid flex-1 grid-cols-2 gap-1.5">
          {rows.map((row) => {
            const value = rate(row.wins, row.games);
            return (
              <Link
                key={row.championId}
                to={`/champions/${row.championId}`}
                className={`flex items-center gap-2 px-2.5 py-1.5 transition-colors hover:bg-white/[0.05] ${ROW}`}
              >
                <ChampionIcon championId={row.championId} size={34} className="rounded-lg" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-bold text-lol-text-bright">
                    {getChampionName(champions, row.championId)}
                  </div>
                  <div className="text-[11px] text-lol-text">{row.games} games</div>
                </div>
                <b
                  className="font-display text-[20px] tabular-nums"
                  style={gradeStyle(value, row.games)}
                >
                  {value.toFixed(0)}%
                </b>
              </Link>
            );
          })}
        </div>
      )}
    </Tile>
  );
}

function Economy({ queues }: { queues: MatchInsights["queues"] }) {
  return (
    <Tile title="Economy by queue" note="averages per game" className="xl:col-span-12">
      <div className="flex flex-col gap-1.5">
        {queues.map((q) => (
          <div
            key={q.queueId}
            className={`flex flex-wrap items-center gap-x-8 gap-y-1 px-3 py-2 ${ROW}`}
          >
            <div className="w-40 shrink-0">
              <div className="font-display text-[15px] font-bold text-lol-text-bright">
                {QUEUE_LABELS[q.queueId] ?? `Queue ${q.queueId}`}
              </div>
              <div className="text-[11px] text-lol-text">{formatNumber(q.games)} games</div>
            </div>
            {(
              [
                ["Gold / min", q.goldPerMin?.toFixed(0)],
                ["CS / min", q.csPerMin?.toFixed(1)],
                [
                  "Damage to objectives",
                  q.objectiveDamage && formatNumber(Math.round(q.objectiveDamage)),
                ],
                ["Damage to turrets", q.turretDamage && formatNumber(Math.round(q.turretDamage))],
              ] as const
            )
              // Where turrets are the only objective (Mayhem) Riot reports the same number twice
              .filter(
                ([label]) =>
                  label !== "Damage to objectives" || q.objectiveDamage !== q.turretDamage,
              )
              .map(([label, value]) => (
                <div key={label} className="flex items-baseline gap-2">
                  <b className="font-display text-[20px] tabular-nums text-lol-text-bright">
                    {value ?? "—"}
                  </b>
                  <span className="text-[12px] text-lol-text">{label}</span>
                </div>
              ))}
          </div>
        ))}
      </div>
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
  const { data, refetch } = useIpc<MatchInsights>(
    () => window.api.getMatchInsights(queue, account, days),
    [queue, account, days],
  );
  const { data: matchups, refetch: refetchMatchups } = useIpc<ChampionMatchupRow[] | null>(
    () => window.api.getChampionMatchupList(null, undefined, queue, account, undefined, days),
    [queue, account, days],
  );

  useEffect(
    () =>
      window.api.onGamesUpdated(() => {
        refetch();
        refetchMatchups();
      }),
    [refetch, refetchMatchups],
  );

  const rows = matchups ?? [];
  const totalGames = rows.reduce((n, r) => n + r.games, 0);
  const average = totalGames ? (rows.reduce((n, r) => n + r.wins, 0) / totalGames) * 100 : 0;
  const faced = rows
    .filter((r) => r.games >= MIN_MATCHUP_GAMES)
    .sort((a, b) => rate(b.wins, b.games) - rate(a.wins, a.games) || b.games - a.games);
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

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
      <p className="text-[12px] text-lol-text xl:col-span-12">
        Games from the selected date range only; opponents need {MIN_MATCHUP_GAMES} games to count.
      </p>
      {data && <GoldLead leads={data.leads} />}
      <Classes classes={classRows} average={average} />
      <Opponents
        title="Hardest opponents"
        note={`lowest win rate against, min ${MIN_MATCHUP_GAMES} games`}
        rows={faced.slice(-6).reverse()}
      />
      <Opponents
        title="Easiest opponents"
        note={`highest win rate against, min ${MIN_MATCHUP_GAMES} games`}
        rows={faced.slice(0, 6)}
      />
      {data && data.queues.length > 0 && <Economy queues={data.queues} />}
    </div>
  );
}
