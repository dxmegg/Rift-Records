import { useState } from "react";
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import type { StoredLiveGame } from "../../../shared/api";
import { fmtClock } from "../../lib/live";
import { PEAK_ROWS, formatPeak } from "../../lib/liveStats";
import { FilterChip } from "../FilterChip";

const METRICS = [
  "attackDamage",
  "abilityPower",
  "maxHealth",
  "armor",
  "magicResist",
  "abilityHaste",
  "attackSpeed",
  "moveSpeed",
];

const INK = "var(--theme-text)";
const SEAM = "var(--theme-border)";
const STROKE = "var(--theme-crimson-bright)";
const AXIS_TICK = { fontSize: 12, fill: INK };

// Your champion stats over the game, as the recorder sampled them
export function LiveStatSeries({ series }: { series: NonNullable<StoredLiveGame["statSeries"]> }) {
  const [selected, setSelected] = useState("");
  // A stat that stayed at zero has no chip
  const rows = METRICS.flatMap((key) => {
    const row = PEAK_ROWS.find((r) => r.key === key);
    return row && series.some((s) => s.stats[key] > 0) ? [row] : [];
  });
  const metric = rows.find((r) => r.key === selected) ?? rows[0];
  if (!metric || series.length < 2) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="font-display text-body font-semibold text-lol-text-bright">
        Your stats over time
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Stat">
        {rows.map((row) => (
          <FilterChip
            key={row.key}
            active={row.key === metric.key}
            onClick={() => setSelected(row.key)}
            className="min-h-9 px-3 text-body normal-case"
          >
            {row.label}
          </FilterChip>
        ))}
      </div>
      <LineChart
        responsive
        style={{ width: "100%", height: 220 }}
        data={series.map((s) => ({ t: s.t, value: s.stats[metric.key] ?? null }))}
        title={metric.label + " over game time"}
        margin={{ top: 10, right: 16, bottom: 0, left: 0 }}
      >
        <CartesianGrid vertical={false} stroke={SEAM} />
        <XAxis
          type="number"
          dataKey="t"
          domain={["dataMin", "dataMax"]}
          minTickGap={32}
          tickFormatter={fmtClock}
          tick={AXIS_TICK}
          axisLine={{ stroke: SEAM }}
          tickLine={false}
        />
        <YAxis
          width={58}
          tickFormatter={(value: number) => formatPeak(value, metric.fmt)}
          tick={AXIS_TICK}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          cursor={{ stroke: INK, strokeDasharray: "3 3" }}
          content={({ active, label, payload }) => {
            const value = payload?.[0]?.value;
            if (!active || typeof value !== "number") return null;
            return (
              <div className="rounded-tile border border-lol-border bg-lol-card px-3 py-2 text-body text-lol-text">
                <span className="mr-3 font-mono">{fmtClock(Number(label))}</span>
                <span className="font-mono text-lol-text-bright">
                  {formatPeak(value, metric.fmt)}
                </span>
              </div>
            );
          }}
        />
        <Line
          dataKey="value"
          stroke={STROKE}
          strokeWidth={2.5}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </div>
  );
}
