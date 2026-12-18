import type { TimelineData } from "../../shared/api";
import { totalDamage } from "../../shared/deaths";
import { lastTakedownMs } from "../../shared/match-build";
import { formatAxis, formatDuration, formatNumber } from "../lib/format";
import type { parseParticipants } from "../lib/participants";
import { MatchHeading } from "./MatchHeading";
import { SmoothChart } from "./ui/chart";

type Player = ReturnType<typeof parseParticipants>[number];

const clock = (ms: number) => formatDuration(Math.round(ms / 1000));

const CHARTS = [
  { key: "cs", title: "CS" },
  { key: "gold", title: "Gold earned" },
  { key: "damage", title: "Damage to champions" },
  { key: "taken", title: "Damage taken" },
] as const;

// One player at a time: how their CS, gold and damage grew
export function MatchPlayerTimeline({
  data,
  players,
  playerId,
}: {
  data: TimelineData;
  players: Player[];
  playerId: number;
}) {
  const player = players.find((p) => p.participantId === playerId) ?? players[0];
  const frames = data.frames.filter((f) => f.participant_id === player.participantId);
  const takedown = lastTakedownMs(data.events, player.participantId);
  const minutes = (frames.at(-1)?.timestamp_ms ?? 0) / 60_000;
  const note = [
    minutes > 0 ? `${((frames.at(-1)?.cs ?? 0) / minutes).toFixed(1)} CS/min` : null,
    takedown != null ? `last takedown ${clock(takedown)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <section className="flex flex-col gap-3">
        <MatchHeading title={`${player.summonerName}.`} note={note} />
        <div className="grid grid-cols-1 gap-5 @min-[700px]:grid-cols-2">
          {CHARTS.map(({ key, title }) => {
            const values = frames.map((f) =>
              key === "taken" ? (f.taken ? totalDamage(f.taken) : 0) : (f[key] ?? 0),
            );
            if (!values.some((v) => v > 0)) return null;
            const top = Math.max(...values);
            return (
              <div
                key={key}
                className="flex flex-col rounded-card border border-lol-border bg-lol-card p-4"
              >
                <div className="mb-2 flex items-baseline justify-between">
                  <span className="text-body font-semibold text-lol-text-bright">{title}</span>
                  <span className="font-display text-title font-semibold tabular-nums text-lol-text-bright">
                    {formatNumber(values.at(-1) ?? 0)}
                  </span>
                </div>
                <SmoothChart
                  points={frames.map((f, i) => ({
                    label: clock(f.timestamp_ms),
                    games: 0,
                    value: values[i],
                    detail: title,
                  }))}
                  yMin={0}
                  yMax={top}
                  ticks={[0, top / 2, top]}
                  format={formatAxis}
                  tipFormat={formatNumber}
                  height={170}
                  area
                />
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
