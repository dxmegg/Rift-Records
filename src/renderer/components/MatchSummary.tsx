import type { ParsedParticipant, TimelineData } from "../../shared/api";
import { deathInsights } from "../../shared/match-insights";
import { formatNumber } from "../lib/format";
import { CountUp } from "./CountUp";
import { EmptyState } from "./EmptyState";
import { Verdict } from "./MatchVerdict";
import { Panel } from "./Panel";
import { ordinal } from "./ScoreBreakdownTooltip";
import { Title } from "./live/shared";

const teamOf = (p: ParsedParticipant) => p.playerSubteamId || p.teamId;

const STATS: Array<{
  label: string;
  unit: string;
  bar: string;
  get: (p: ParsedParticipant) => number;
}> = [
  { label: "Damage", unit: "dpm", bar: "bg-lol-loss", get: (p) => p.totalDamageDealtToChampions },
  { label: "Tanked", unit: "tpm", bar: "bg-lol-text", get: (p) => p.totalDamageTaken },
  { label: "Healed", unit: "hpm", bar: "bg-lol-win", get: (p) => p.totalHeal },
  { label: "Gold", unit: "gpm", bar: "bg-lol-gold", get: (p) => p.goldEarned },
  { label: "CS", unit: "cs/min", bar: "bg-lol-crimson", get: (p) => p.cs },
];

function StatTile({
  stat,
  players,
  focus,
  minutes,
}: {
  stat: (typeof STATS)[number];
  players: ParsedParticipant[];
  focus: ParsedParticipant;
  minutes: number;
}) {
  const value = stat.get(focus);
  const max = Math.max(1, ...players.map(stat.get));
  const rank = players.filter((p) => stat.get(p) > value).length + 1;
  const perMin = minutes > 0 ? value / minutes : 0;
  return (
    <div className="min-w-0 rounded-card border border-lol-border/60 bg-black/25 px-4 py-3">
      <div className="text-label font-bold uppercase tracking-widest text-lol-text">
        {stat.label}
      </div>
      <div className="mt-0.5 font-display text-section font-bold tabular-nums text-lol-text-bright">
        <CountUp value={formatNumber(value)} />
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
        <span
          key={focus.participantId}
          className={`grow-x block h-full origin-left rounded-full ${stat.bar}`}
          style={{ width: `${(value / max) * 100}%` }}
        />
      </div>
      <div className="mt-1.5 text-caption tabular-nums text-lol-text">
        {minutes > 0 &&
          `${perMin >= 100 ? formatNumber(Math.round(perMin)) : perMin.toFixed(1)} ${stat.unit} · `}
        {ordinal(rank)} of {players.length}
      </div>
    </div>
  );
}

export function MatchSummary({
  players,
  focus,
  durationSeconds,
  remake,
  timeline,
  timelineLoading,
}: {
  players: ParsedParticipant[];
  focus: ParsedParticipant;
  durationSeconds: number;
  remake: boolean;
  timeline: TimelineData | null | undefined;
  timelineLoading: boolean;
}) {
  const minutes = durationSeconds / 60;
  const sides = [...new Set(players.map(teamOf))];
  const kills = (side: number) =>
    players.filter((p) => teamOf(p) === side).reduce((n, p) => n + p.kills, 0);
  const mine = kills(teamOf(focus));
  const other = sides.length === 2 ? kills(sides.find((s) => s !== teamOf(focus)) ?? 0) : null;
  const hasTimeline = !!timeline && timeline.frames.length > 0;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex min-w-0 flex-col gap-5">
        <Panel variant="tile">
          <Title>What decided it</Title>
          {remake ? (
            <EmptyState text="Remake: no rating, so no verdict." />
          ) : (
            <Verdict owner={focus} lobby={players.length} />
          )}
        </Panel>
        <Panel variant="tile">
          <Title>Deaths</Title>
          {timelineLoading && !timeline ? (
            <EmptyState text="Loading timeline..." />
          ) : !hasTimeline ? (
            <EmptyState text="No timeline saved for this game, so no death analysis." />
          ) : (
            <ul className="flex flex-col gap-1.5 text-[15px] leading-snug text-lol-text-bright">
              {deathInsights(timeline.events, focus.participantId, durationSeconds * 1000).map(
                (line) => (
                  <li key={line}>{line}</li>
                ),
              )}
            </ul>
          )}
        </Panel>
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 2xl:grid-cols-5 [&>*:last-child:nth-child(odd)]:col-span-2 2xl:[&>*:last-child:nth-child(odd)]:col-span-1">
          {STATS.map((stat) => (
            <StatTile
              key={stat.label}
              stat={stat}
              players={players}
              focus={focus}
              minutes={minutes}
            />
          ))}
        </div>
        {other != null && (
          <Panel variant="tile">
            <Title>Kills</Title>
            <div className="flex items-baseline justify-between font-display text-section font-bold tabular-nums">
              <span className="text-lol-text-bright">
                <CountUp value={mine} />{" "}
                <span className="text-body font-normal text-lol-text">this team</span>
              </span>
              <span className="text-lol-text-bright">
                <span className="text-body font-normal text-lol-text">other team</span>{" "}
                <CountUp value={other} />
              </span>
            </div>
            <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-white/[0.08]">
              <span
                className="grow-x block h-full origin-left bg-lol-win"
                style={{ width: `${(mine / Math.max(1, mine + other)) * 100}%` }}
              />
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
