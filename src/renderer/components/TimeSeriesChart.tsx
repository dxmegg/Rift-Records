import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { MIN_GAMES, winRateScale } from "../lib/trendStats";

export function useContainerWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

export const TIP_CLASS =
  "rounded-xl border border-[color-mix(in_srgb,var(--theme-crimson)_45%,var(--theme-border))] bg-[var(--theme-card)] px-3.5 py-2.5 text-center shadow-[0_12px_28px_-10px_rgba(0,0,0,0.9)]";

// The one layout of every Trends hover: title, big value, comparison, detail
export function TipBody({
  title,
  value,
  valueColor,
  compare,
  detail,
}: {
  title: ReactNode;
  value?: ReactNode;
  // The value in the colour of its grade
  valueColor?: string;
  compare?: ReactNode;
  detail?: ReactNode;
}) {
  return (
    <>
      <div className="text-[12px] font-bold uppercase tracking-widest text-lol-gold">{title}</div>
      {value != null && (
        <div
          className="font-display text-[22px] font-bold leading-tight text-lol-text-bright"
          style={valueColor ? { color: valueColor } : undefined}
        >
          {value}
        </div>
      )}
      {compare && <div className="text-[13px] text-lol-text-bright">{compare}</div>}
      {detail && <div className="text-[13px] text-lol-text">{detail}</div>}
    </>
  );
}

// Positioned like the old in-chart box (x, top inside the parent), but drawn through a portal:
// a tile's backdrop-filter makes its own stacking context, which let the next tile cover the box
export function HoverTooltip({
  x,
  width,
  label,
  detail,
  value,
  compare,
  valueColor,
  top = 4,
}: {
  top?: number;
  x: number;
  width: number;
  label: string;
  detail: ReactNode;
  value?: string | null;
  compare?: ReactNode;
  valueColor?: string;
}) {
  const anchor = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const left = Math.min(Math.max(x, 70), Math.max(width - 70, 70));
  useLayoutEffect(() => {
    const a = anchor.current?.getBoundingClientRect();
    const b = box.current?.getBoundingClientRect();
    if (!a || !b) return;
    const half = b.width / 2;
    let y = a.top;
    // Flip above the point when the box would leave the window
    if (y + b.height > window.innerHeight - 8) y = Math.max(8, a.top - b.height - 36);
    setPlace({
      left: Math.min(Math.max(a.left, half + 8), window.innerWidth - half - 8),
      top: y,
    });
  }, [left, top, label, value, detail, compare]);
  return (
    <>
      <span
        ref={anchor}
        aria-hidden="true"
        className="pointer-events-none absolute h-0 w-0"
        style={{ top, left }}
      />
      {createPortal(
        <div
          ref={box}
          className={`${TIP_CLASS} pointer-events-none fixed z-[100] min-w-[150px] whitespace-nowrap`}
          style={{
            left: place?.left ?? 0,
            top: place?.top ?? 0,
            transform: "translateX(-50%)",
            visibility: place ? "visible" : "hidden",
          }}
        >
          <TipBody
            title={label}
            value={value}
            valueColor={valueColor}
            compare={compare}
            detail={detail}
          />
        </div>,
        document.body,
      )}
    </>
  );
}

export interface SeriesPoint {
  label: string;
  // Tooltip title when the axis label is abbreviated ("Mon" → "Monday")
  long?: string;
  games: number;
  value: number | null;
  detail: ReactNode;
  // Too few games to mean much: drawn grey
  faded?: boolean;
  // Colour of this point's dot, when it differs from the line
  color?: string;
  // Difference to the average and the previous period, shown under the value
  compare?: ReactNode;
}

export function clockPoint(label: string, long: string, games: number, wins: number): SeriesPoint {
  const value = games > 0 ? (wins / games) * 100 : null;
  return {
    label,
    long,
    games,
    value,
    faded: games < MIN_GAMES,
    color: value == null ? undefined : winRateScale(value),
    detail: games > 0 ? `${games} games · ${wins}W–${games - wins}L` : "No games",
  };
}

export function TimeSeriesChart({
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
  // A filled line with no dots until hovered, instead of dots and bars behind it
  area?: boolean;
  // Points called out on the line, e.g. the best and the worst period
  marks?: { index: number; label: string; color: string; below?: boolean }[];
}) {
  const fill = useId();
  const { ref, width } = useContainerWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const M = { top: 18, right: 30, bottom: 24, left: 42 };
  const iw = Math.max(width - M.left - M.right, 0);
  const ih = height - M.top - M.bottom;
  const n = points.length;
  // First and last point sit on the edges, so every metric spans the whole panel
  const step = n > 1 ? iw / (n - 1) : 0;
  const x = (i: number) => (n > 1 ? M.left + step * i : M.left + iw / 2);
  // A thin sample can fall outside a narrowed scale: it stays on the edge
  const y = (v: number) =>
    M.top + ih - ((Math.min(yMax, Math.max(yMin, v)) - yMin) / (yMax - yMin)) * ih;
  const labelEvery = Math.max(1, Math.ceil(n / 8));

  const series = lines ?? [
    {
      label: "",
      color: area ? "var(--theme-crimson-bright)" : "var(--theme-accent)",
      values: points.map((p) => p.value),
    },
  ];
  // A bucket without a value is skipped, not a break in the line
  const plotted = (values: (number | null)[]) =>
    values.flatMap((v, i) => (v == null ? [] : [{ i, v }]));
  // Dots on top of each other say nothing
  const dots = n <= 60;

  const handleMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = step === 0 ? 0 : Math.round((e.clientX - rect.left - M.left) / step);
    setHover(n > 0 && i >= 0 && i < n ? i : null);
  };

  const hovered = hover != null ? points[hover] : null;

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg
          width={width}
          height={height}
          onMouseMove={handleMove}
          onMouseLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={M.left}
                x2={width - M.right}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--theme-border)"
                strokeOpacity={0.6}
              />
              <text
                x={M.left - 6}
                y={y(t) + 3}
                textAnchor="end"
                fontSize={12}
                fill="var(--theme-text)"
              >
                {format(t)}
              </text>
            </g>
          ))}
          {refValue != null && (
            <>
              <line
                x1={M.left}
                x2={width - M.right}
                y1={y(refValue)}
                y2={y(refValue)}
                stroke="var(--theme-text)"
                strokeDasharray="4 4"
              />
              {refLabel && (
                <text
                  x={width - M.right}
                  y={y(refValue) - 4}
                  textAnchor="end"
                  fontSize={11}
                  fill="var(--theme-text)"
                >
                  {refLabel}
                </text>
              )}
            </>
          )}
          {hover != null && (
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={M.top}
              y2={M.top + ih}
              stroke="var(--theme-text-bright)"
              strokeOpacity={0.35}
              strokeDasharray="3 3"
            />
          )}
          {area && !lines && (
            <>
              <defs>
                <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--theme-crimson)" stopOpacity="0.8" />
                  <stop offset="1" stopColor="var(--theme-crimson)" stopOpacity="0.03" />
                </linearGradient>
              </defs>
              {plotted(series[0].values).length > 1 && (
                <polygon
                  points={[
                    `${x(plotted(series[0].values)[0].i)},${M.top + ih}`,
                    ...plotted(series[0].values).map(({ i, v }) => `${x(i)},${y(v)}`),
                    `${x(plotted(series[0].values).slice(-1)[0].i)},${M.top + ih}`,
                  ].join(" ")}
                  fill={`url(#${fill})`}
                />
              )}
            </>
          )}
          {series.map((line) => (
            <g key={line.label}>
              <polyline
                points={plotted(line.values)
                  .map(({ i, v }) => `${x(i)},${y(v)}`)
                  .join(" ")}
                fill="none"
                stroke={line.color}
                strokeWidth={area ? 2.5 : 2}
                strokeLinejoin="round"
              />
              {plotted(line.values).map(({ i, v }) =>
                dots || hover === i ? (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(v)}
                    r={hover === i ? 5 : 3}
                    fill={points[i].faded ? "var(--theme-text)" : (points[i].color ?? line.color)}
                    stroke="var(--theme-card)"
                    strokeWidth={1.5}
                  />
                ) : null,
              )}
            </g>
          ))}
          {marks?.map(({ index, label, color, below }) => {
            const v = points[index]?.value;
            if (v == null) return null;
            return (
              <g key={`${label}-${index}`}>
                <circle cx={x(index)} cy={y(v)} r={9} fill="none" stroke={color} strokeWidth={2} />
                <text
                  x={x(index)}
                  y={below ? y(v) + 25 : y(v) - 15}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={700}
                  fill={color}
                >
                  {label}
                </text>
              </g>
            );
          })}
          {points.map((p, i) =>
            i % labelEvery === 0 ? (
              <text
                key={i}
                x={x(i)}
                y={height - 6}
                textAnchor="middle"
                fontSize={12}
                fill="var(--theme-text)"
              >
                {p.label}
              </text>
            ) : null,
          )}
        </svg>
      )}
      {hovered && hover != null && (
        <HoverTooltip
          x={x(hover)}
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
