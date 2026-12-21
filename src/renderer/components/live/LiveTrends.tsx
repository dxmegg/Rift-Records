import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Dot,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatNumber } from "../../lib/format";
import { compact, fmtClock } from "../../lib/live";
import {
  leadReadings,
  type LiveHistoryPoint,
  type LiveTeam,
  type TeamPoint,
} from "../../lib/liveSession";
import { FilterChip } from "../FilterChip";
import { Panel } from "../Panel";
import { PANEL_HEADING, SIDE } from "./shared";

const METRICS: { key: keyof TeamPoint; label: string; unit: string }[] = [
  { key: "kills", label: "Kill lead", unit: "kills" },
  { key: "itemValue", label: "Item value lead", unit: "gold" },
  { key: "cs", label: "CS lead", unit: "CS" },
];

const INK = "var(--theme-text)";
const SEAM = "var(--theme-border)";
const STROKE = "var(--theme-crimson-bright)";
const AXIS_TICK = { fontSize: 12, fill: INK };
const signed = (value: number, format = formatNumber) =>
  (value > 0 ? "+" : value < 0 ? "−" : "") + format(Math.abs(value));
const amount = (value: number, unit: string) =>
  `${signed(value)} ${Math.abs(value) === 1 && unit === "kills" ? "kill" : unit}`;
const tone = (value: number) =>
  value > 0 ? SIDE.ally.text : value < 0 ? SIDE.enemy.text : "text-lol-text-bright";

type Reading = ReturnType<typeof leadReadings>[number];

function LeadChart({
  points,
  label,
  unit,
  span,
}: {
  points: Reading[];
  label: string;
  unit: string;
  span: number;
}) {
  const last = points.findLastIndex((point) => point.value !== null);

  return (
    <LineChart
      responsive
      style={{ width: "100%", height: 220 }}
      data={points}
      title={label + " over game time"}
      margin={{ top: 10, right: 16, bottom: 0, left: 0 }}
      className="focus-within:ring-2 focus-within:ring-ring"
    >
      <CartesianGrid vertical={false} horizontalValues={[-span, span]} stroke={SEAM} />
      <XAxis
        type="number"
        dataKey="t"
        domain={["dataMin", "dataMax"]}
        minTickGap={32}
        tickCount={7}
        tickFormatter={fmtClock}
        tick={AXIS_TICK}
        axisLine={{ stroke: SEAM }}
        tickLine={false}
      />
      <YAxis
        width={58}
        domain={[-span * 1.15, span * 1.15]}
        ticks={[-span, 0, span]}
        tickFormatter={(value: number) => signed(value, compact)}
        tick={AXIS_TICK}
        axisLine={false}
        tickLine={false}
      />
      <ReferenceLine y={0} stroke={INK} strokeDasharray="4 4" />
      <Tooltip
        filterNull={false}
        cursor={{ stroke: INK, strokeDasharray: "3 3" }}
        content={({ active, activeIndex }) => {
          const point = activeIndex == null ? undefined : points[Number(activeIndex)];
          if (!active || !point) return null;
          return (
            <div
              role="status"
              className="min-w-36 rounded-tile border border-lol-border bg-lol-card px-3 py-2 text-body text-lol-text"
            >
              <div className="mb-1 font-mono text-lol-text-bright">{fmtClock(point.t)}</div>
              {point.value === null || point.ally === null || point.enemy === null ? (
                <div>No complete sample</div>
              ) : (
                <>
                  <div className={"mb-1 font-medium " + tone(point.value)}>
                    {point.value === 0 ? `Even · ${amount(0, unit)}` : amount(point.value, unit)}
                  </div>
                  <div className="flex justify-between gap-3">
                    Your team <span className="font-mono">{formatNumber(point.ally)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    Enemy team <span className="font-mono">{formatNumber(point.enemy)}</span>
                  </div>
                </>
              )}
            </div>
          );
        }}
      />
      <Line
        dataKey="value"
        type="linear"
        stroke={STROKE}
        strokeWidth={2.5}
        activeDot={{ r: 5, fill: STROKE }}
        dot={({ cx, cy, index }) => {
          const isolated = points[index - 1]?.value == null && points[index + 1]?.value == null;
          return points[index]?.value != null && (index === last || isolated) ? (
            <Dot cx={cx} cy={cy} r={3.5} fill={STROKE} />
          ) : null;
        }}
        isAnimationActive={false}
      />
    </LineChart>
  );
}

export function LiveTrends({
  history,
  allyTeam,
  active = true,
  cs = true,
}: {
  history: LiveHistoryPoint[];
  allyTeam: LiveTeam;
  active?: boolean;
  cs?: boolean;
}) {
  const [selected, setSelected] = useState<keyof TeamPoint>("kills");
  const series = useMemo(
    () =>
      METRICS.filter((metric) => cs || metric.key !== "cs").map((metric) => {
        const points = leadReadings(history, allyTeam, metric.key);
        const latest = points.findLast((point) => point.value !== null);
        return { metric, points, latest };
      }),
    [history, allyTeam, cs],
  );
  const { metric, points, latest } =
    series.find((entry) => entry.metric.key === selected) ?? series[0];
  const first = history[0]?.t;
  const last = history.at(-1)?.t;
  let high: Reading | undefined;
  let low: Reading | undefined;
  for (const point of points) {
    if (point.value === null) continue;
    if (point.value > (high?.value ?? 0)) high = point;
    if (point.value < (low?.value ?? 0)) low = point;
  }
  const span = Math.max(1, high?.value ?? 0, -(low?.value ?? 0));

  return (
    <Panel variant="tile" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className={PANEL_HEADING}>Team leads</h2>
        {history.length > 0 && (
          <div className="mr-auto flex flex-wrap gap-2" role="group" aria-label="Team lead metric">
            {series.map((entry) => {
              const value = entry.latest?.value;
              return (
                <FilterChip
                  key={entry.metric.key}
                  active={selected === entry.metric.key}
                  onClick={() => setSelected(entry.metric.key)}
                  className="min-h-9 gap-3 px-3 text-body normal-case"
                >
                  {entry.metric.label}
                  <span className={"font-mono " + (value == null ? "" : tone(value))}>
                    {value == null ? "—" : signed(value, compact)}
                  </span>
                </FilterChip>
              );
            })}
          </div>
        )}
        {first !== undefined && last !== undefined && (
          <span className="font-mono text-caption text-lol-text">
            {first === last ? fmtClock(first) : fmtClock(first) + "–" + fmtClock(last)}
          </span>
        )}
      </div>
      {history.length === 0 ? (
        <p className="text-body text-lol-text">Waiting for scoreboard samples.</p>
      ) : (
        <>
          {latest ? (
            <>
              <p className="text-body text-lol-text">
                Your team leads above zero. Gaps show missing samples.
              </p>
              {first === last ? (
                <p className="text-body text-lol-text">Only one scoreboard sample is available.</p>
              ) : (
                active && (
                  <LeadChart points={points} label={metric.label} unit={metric.unit} span={span} />
                )
              )}
              <dl className="flex flex-wrap gap-x-8 gap-y-2 border-t border-lol-border pt-3 text-body">
                {[
                  { label: "Latest sample", point: latest },
                  { label: "Biggest lead", point: high },
                  { label: "Biggest deficit", point: low },
                ].map(
                  ({ label, point }) =>
                    point?.value != null && (
                      <div key={label} className="flex flex-wrap items-baseline gap-x-2">
                        <dt className="text-lol-text">{label}</dt>
                        <dd className={"font-mono font-semibold " + tone(point.value)}>
                          {amount(point.value, metric.unit)}
                        </dd>
                        <dd className="font-mono text-caption text-lol-text">
                          {fmtClock(point.t)}
                        </dd>
                      </div>
                    ),
                )}
              </dl>
            </>
          ) : (
            <p className="text-body text-lol-text">
              Waiting for complete readings from both teams.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}
