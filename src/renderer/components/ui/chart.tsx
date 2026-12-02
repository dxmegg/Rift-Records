import { useId, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { HoverTooltip, useContainerWidth, type SeriesPoint } from "../TimeSeriesChart";

// A smooth line chart (shadcn chart style, recharts) in the program's colours.
// Takes the same data as TimeSeriesChart; the hover box is the shared portal one.
export function SmoothChart({
  points,
  yMin,
  yMax,
  ticks,
  refValue,
  refLabel,
  format,
  height = 190,
  lines,
  area,
  marks,
}: {
  points: SeriesPoint[];
  yMin: number;
  yMax: number;
  ticks: number[];
  refValue?: number;
  refLabel?: string;
  format: (v: number) => string;
  height?: number;
  // Several values per point (kills, deaths, assists) instead of the single `value`
  lines?: { label: string; color: string; values: (number | null)[] }[];
  // A filled line with no dots until hovered
  area?: boolean;
  marks?: { index: number; label: string; color: string; below?: boolean }[];
}) {
  const fill = useId();
  const { ref, width } = useContainerWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ index: number; x: number } | null>(null);

  const series = lines ?? [
    {
      label: "value",
      color: area ? "var(--theme-crimson-bright)" : "var(--theme-accent)",
      values: points.map((p) => p.value),
    },
  ];
  // A thin sample can fall outside a narrowed scale: it stays on the edge
  const clamp = (v: number | null) => (v == null ? null : Math.min(yMax, Math.max(yMin, v)));
  const rows = points.map((_, i) => ({
    i,
    ...Object.fromEntries(series.map((s, k) => [`s${k}`, clamp(s.values[i])])),
  }));
  const dots = points.length <= 60;
  const every = Math.max(1, Math.ceil(points.length / 8));
  const hovered = hover ? points[hover.index] : null;

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <ComposedChart
          width={width}
          height={height}
          data={rows}
          margin={{ top: 18, right: 30, bottom: 0, left: 0 }}
          onMouseMove={(s) => {
            const index = Number(s.activeTooltipIndex);
            setHover(
              s.activeCoordinate && Number.isInteger(index) && index >= 0 && index < points.length
                ? { index, x: s.activeCoordinate.x }
                : null,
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
            width={42}
            domain={[yMin, yMax]}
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
              stroke="var(--theme-text)"
              strokeDasharray="4 4"
              label={
                refLabel
                  ? {
                      value: refLabel,
                      position: "insideTopRight",
                      fontSize: 11,
                      fill: "var(--theme-text)",
                    }
                  : undefined
              }
            />
          )}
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
          {marks?.map(({ index, label, color, below }) => {
            const v = clamp(points[index]?.value ?? null);
            if (v == null) return null;
            return (
              <ReferenceDot
                key={`${label}-${index}`}
                x={index}
                y={v}
                r={9}
                fill="none"
                stroke={color}
                strokeWidth={2}
                ifOverflow="visible"
                label={{
                  value: label,
                  position: below ? "bottom" : "top",
                  offset: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  fill: color,
                }}
              />
            );
          })}
        </ComposedChart>
      )}
      {hovered && hover && (
        <HoverTooltip
          x={hover.x}
          width={width}
          label={hovered.long ?? hovered.label}
          detail={hovered.detail}
          compare={hovered.compare}
          value={!lines && hovered.value != null ? format(hovered.value) : null}
        />
      )}
    </div>
  );
}
