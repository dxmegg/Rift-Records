import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { HoverTooltip, type SeriesPoint } from "../TimeSeriesChart";

// A smooth line chart (shadcn chart style, recharts) in the program's colours.
// Takes the same data as TimeSeriesChart; the hover box is the shared portal one.
// Width of the value axis and the room kept right of the last point
const AXIS = 42;
const RIGHT = 30;

export function SmoothChart({
  points,
  yMin,
  yMax,
  ticks,
  refValue,
  format,
  tipFormat = format,
  // Minimum height; the chart grows to the room its tile gives it
  height = 190,
  lines,
  area,
  markers,
}: {
  points: SeriesPoint[];
  yMin: number;
  yMax: number;
  ticks: number[];
  refValue?: number;
  format: (v: number) => string;
  // Value in the hover box, when the axis uses a shorter form
  tipFormat?: (v: number) => string;
  height?: number;
  // Several values per point (kills, deaths, assists) instead of the single `value`
  lines?: { label: string; color: string; values: (number | null)[] }[];
  // A filled line with no dots until hovered
  area?: boolean;
  // Vertical lines at points where something happened
  markers?: { index: number; color: string }[];
}) {
  const fill = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const { width } = size;
  const [hover, setHover] = useState<{ index: number; x: number } | null>(null);

  const { series, rows } = useMemo(() => {
    const series = lines ?? [
      {
        label: "value",
        color: "var(--theme-crimson-bright)",
        values: points.map((p) => p.value),
      },
    ];
    // A thin sample can fall outside a narrowed scale: it stays on the edge.
    const clamp = (v: number | null) => (v == null ? null : Math.min(yMax, Math.max(yMin, v)));
    const rows = points.map((_, i) => ({
      i,
      ...Object.fromEntries(series.map((s, k) => [`s${k}`, clamp(s.values[i])])),
    }));
    return { series, rows };
  }, [lines, points, yMin, yMax]);
  // Room above and below, so a value on the edge is not cut off
  const pad = (yMax - yMin) * 0.06;
  const dots = points.length <= 60;
  const every = Math.max(1, Math.ceil(points.length / 8));
  const hovered = hover ? points[hover.index] : null;

  return (
    <div ref={ref} className="relative flex-1" style={{ minHeight: height }}>
      <div className="absolute inset-0">
        {width > 0 && (
          <ComposedChart
            width={width}
            height={size.height}
            data={rows}
            margin={{ top: 18, right: RIGHT, bottom: 0, left: 0 }}
            onMouseMove={(s) => {
              // Past the last point the chart reports the first one, so the index comes from x
              const x = s.activeCoordinate?.x;
              const n = points.length;
              const step = n > 1 ? (width - AXIS - RIGHT) / (n - 1) : 0;
              const index = x == null ? -1 : n === 1 ? 0 : Math.round((x - AXIS) / step);
              const next =
                x != null && x >= AXIS && x <= width - RIGHT && index >= 0 && index < n
                  ? { index, x: AXIS + index * step }
                  : null;
              setHover((previous) =>
                previous?.index === next?.index && previous?.x === next?.x ? previous : next,
              );
            }}
            onMouseLeave={() => setHover(null)}
          >
            <defs>
              <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--theme-crimson)" stopOpacity="0.8" />
                <stop offset="1" stopColor="var(--theme-crimson)" stopOpacity="0.03" />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              horizontalValues={ticks}
              stroke="var(--theme-border)"
              strokeOpacity={0.6}
            />
            <XAxis
              dataKey="i"
              padding={{ left: 0, right: 0 }}
              interval={every - 1}
              tickLine={false}
              axisLine={false}
              tickMargin={6}
              tick={{ fontSize: 12, fill: "var(--theme-text)" }}
              tickFormatter={(i: number) => points[i]?.label ?? ""}
            />
            <YAxis
              width={AXIS}
              domain={[yMin - pad, yMax + pad]}
              ticks={ticks}
              allowDataOverflow
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: "var(--theme-text)" }}
              tickFormatter={format}
            />
            {refValue != null && (
              <ReferenceLine
                y={refValue}
                zIndex={50}
                stroke="var(--theme-text)"
                strokeOpacity={0.3}
                strokeDasharray="4 4"
              />
            )}
            {markers?.map((marker, k) => (
              <ReferenceLine
                key={k}
                x={marker.index}
                stroke={marker.color}
                strokeOpacity={0.55}
                strokeDasharray="2 3"
              />
            ))}
            <Tooltip
              content={() => null}
              cursor={{
                stroke: "var(--theme-text-bright)",
                strokeOpacity: 0.35,
                strokeDasharray: "3 3",
              }}
            />
            {area && !lines && (
              <Area
                dataKey="s0"
                type="monotone"
                baseValue={yMin}
                stroke="none"
                fill={`url(#${fill})`}
                connectNulls
                isAnimationActive={false}
                activeDot={false}
              />
            )}
            {series.map((line, k) => (
              <Line
                key={line.label}
                dataKey={`s${k}`}
                type="monotone"
                stroke={line.color}
                strokeWidth={area ? 2.5 : 2}
                connectNulls
                isAnimationActive={false}
                dot={
                  dots
                    ? ({ cx, cy, payload }) => (
                        <circle
                          key={payload.i}
                          cx={cx}
                          cy={cy}
                          r={3}
                          fill={
                            points[payload.i]?.faded
                              ? "var(--theme-text)"
                              : (points[payload.i]?.color ?? line.color)
                          }
                          stroke="var(--theme-card)"
                          strokeWidth={1.5}
                        />
                      )
                    : false
                }
                activeDot={{ r: 5, stroke: "var(--theme-card)", strokeWidth: 1.5 }}
              />
            ))}
          </ComposedChart>
        )}
        {hovered && hover && (
          <HoverTooltip
            x={hover.x}
            width={width}
            label={hovered.long ?? hovered.label}
            detail={hovered.detail}
            compare={hovered.compare}
            value={!lines && hovered.value != null ? tipFormat(hovered.value) : null}
            valueColor={hovered.color}
          />
        )}
      </div>
    </div>
  );
}
