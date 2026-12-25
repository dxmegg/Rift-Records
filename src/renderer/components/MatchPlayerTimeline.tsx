import { useState } from "react";
import type { TimelineData, TimelineFrame } from "../../shared/api";
import { totalDamage } from "../../shared/deaths";
import { lastTakedownMs, levelTimes } from "../../shared/match-build";
import { formatAxis, formatDuration, formatNumber } from "../lib/format";
import type { parseParticipants } from "../lib/participants";
import { FilterSelect } from "./FilterSelect";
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

const METRICS = [
  { value: "level", label: "Level" },
  { value: "xp", label: "XP" },
  { value: "pocket_gold", label: "Gold in pocket" },
  { value: "attack_damage", label: "Attack damage" },
  { value: "ability_power", label: "Ability power" },
  { value: "armor", label: "Armor" },
  { value: "magic_resist", label: "Magic resist" },
  { value: "attack_speed", label: "Attack speed" },
  { value: "ability_haste", label: "Ability haste" },
  { value: "move_speed", label: "Move speed" },
  { value: "max_health", label: "Max health" },
] as const satisfies { value: keyof TimelineFrame; label: string }[];

type Metric = (typeof METRICS)[number]["value"];

// The levels that unlock or upgrade an ultimate
const MARKED_LEVELS = [6, 11, 16];

function MetricChart({ frames, levels }: { frames: TimelineFrame[]; levels: Map<number, number> }) {
  const [picked, setPicked] = useState<Metric>("level");
  // Only what this timeline actually carries
  const options = METRICS.filter((m) => frames.some((f) => (f[m.value] ?? 0) > 0));
  const metric = options.find((m) => m.value === picked) ?? options[0];
  if (!metric) return null;
  const values = frames.map((f) => f[metric.value] ?? 0);
  const top = Math.max(...values);
  const exact = (v: number) => (metric.value === "attack_speed" ? v.toFixed(2) : formatNumber(v));
  const marks = MARKED_LEVELS.flatMap((level) => {
    const ms = levels.get(level);
    if (ms == null) return [];
    const index = frames.findIndex((f) => f.timestamp_ms >= ms);
    return [{ level, ms, index: index < 0 ? frames.length - 1 : index }];
  });

  return (
    <div className="flex flex-col rounded-card border border-lol-border bg-lol-card p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <FilterSelect
          value={metric.value}
          onChange={(v) => v && setPicked(v)}
          options={[...options]}
          placeholder="Metric"
          allowClear={false}
        />
        <span className="text-caption tabular-nums text-lol-text">
          {marks.map((m) => `Level ${m.level} at ${clock(m.ms)}`).join(" · ")}
        </span>
        <span className="font-display text-title font-semibold tabular-nums text-lol-text-bright">
          {exact(values.at(-1) ?? 0)}
        </span>
      </div>
      <SmoothChart
        points={frames.map((f, i) => ({
          label: clock(f.timestamp_ms),
          games: 0,
          value: values[i],
          detail: [
            metric.label,
            ...marks.filter((m) => m.index === i).map((m) => `Level ${m.level}`),
          ].join(" · "),
        }))}
        yMin={0}
        yMax={top}
        ticks={[0, top / 2, top]}
        format={metric.value === "attack_speed" ? exact : formatAxis}
        tipFormat={exact}
        height={170}
        area
        markers={marks.map((m) => ({ index: m.index, color: "var(--theme-text-bright)" }))}
      />
    </div>
  );
}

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
        <MetricChart frames={frames} levels={levelTimes(data.events, player.participantId)} />
      </section>
    </div>
  );
}
