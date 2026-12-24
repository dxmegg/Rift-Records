import { useState, type MouseEvent } from "react";

export function LineChart({
  values,
  format,
  color = "var(--theme-win)",
  min,
  xLabels,
  height = 150,
}: {
  values: number[];
  format: (v: number) => string;
  color?: string;
  min?: number;
  xLabels?: string[];
  height?: number;
}) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const pointCount = values.length;

  if (pointCount === 0) {
    return <div className="text-body text-lol-text">No data</div>;
  }

  const W = 600;
  const H = height;
  const P = 16;
  const plotRight = W - 4;
  const lo = min ?? Math.min(...values) - 1;
  const hi = Math.max(...values) + 1;
  const range = hi - lo || 1;
  const plotTop = P + 8;
  const plotHeight = H - 2 * P - 16;
  const x = (i: number) => (i * plotRight) / (pointCount - 1 || 1);
  const y = (v: number) => plotTop + (1 - (v - lo) / range) * plotHeight;
  const handleMove = (event: MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const chartX = ((event.clientX - rect.left) / rect.width) * W;
    const nearestIndex = Math.round((chartX / plotRight) * (pointCount - 1));
    setHoverIndex(Math.min(Math.max(nearestIndex, 0), pointCount - 1));
  };
  const hoveredValue = hoverIndex == null ? undefined : values[hoverIndex];

  const xLabelIndices = (() => {
    if (!xLabels?.length) return [];
    const step = pointCount <= 6 ? 1 : pointCount <= 12 ? 2 : pointCount <= 20 ? 3 : 4;
    const lastIndex = pointCount - 1;
    const candidates = new Set<number>([0, lastIndex]);
    for (let index = step; index < lastIndex; index += step) candidates.add(index);

    const sorted = [...candidates].sort((a, b) => a - b);
    const accepted = [sorted[0]];
    const unitsPerIndex = plotRight / (pointCount - 1 || 1);
    for (const index of sorted.slice(1)) {
      const spacing = unitsPerIndex * (index - accepted[accepted.length - 1]);
      if (spacing >= 55 || index === lastIndex) {
        if (index === lastIndex && spacing < 55 && accepted.length > 1) {
          accepted.pop();
        }
        accepted.push(index);
      }
    }
    return accepted;
  })();

  return (
    <div>
      <div className="relative min-w-0" style={{ aspectRatio: `${W} / ${H}` }}>
        <svg
          className="svgc block h-full w-full"
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          onMouseMove={handleMove}
          onMouseLeave={() => setHoverIndex(null)}
        >
          <line x1={0} x2={plotRight} y1={H - P} y2={H - P} stroke="var(--theme-border)" />
          {hoverIndex != null && (
            <line
              x1={x(hoverIndex)}
              x2={x(hoverIndex)}
              y1={plotTop}
              y2={H - P}
              stroke="var(--theme-border-hover)"
              strokeDasharray="3 3"
            />
          )}
          <polyline
            points={values.map((v, i) => `${x(i)},${y(v).toFixed(1)}`).join(" ")}
            fill="none"
            stroke={color}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {values.map((value, index) => (
            <circle
              key={index}
              cx={x(index)}
              cy={y(value).toFixed(1)}
              r={hoverIndex === index ? 5 : 3.5}
              fill={color}
              stroke="var(--theme-card)"
              strokeWidth={2}
            />
          ))}
          {xLabelIndices.map((index) => {
            const label = xLabels?.[index];
            if (label == null) return null;
            const anchor = index === 0 ? "start" : index === pointCount - 1 ? "end" : "middle";
            return (
              <text
                key={index}
                x={x(index)}
                y={H - 2}
                textAnchor={anchor}
                className="fill-lol-text text-caption"
              >
                {label}
              </text>
            );
          })}
        </svg>
        {hoverIndex != null && hoveredValue !== undefined && (
          <div
            className="absolute top-1 z-50 pointer-events-none max-w-[240px] -translate-x-1/2 whitespace-pre-wrap rounded-tile border border-lol-border bg-[var(--theme-card)] p-2 text-caption leading-4 text-lol-text"
            style={{ left: `${(x(hoverIndex) / W) * 100}%` }}
          >
            <div className="font-medium text-lol-text-bright">
              {xLabels?.[hoverIndex] ?? `Point ${hoverIndex + 1}`}
            </div>
            <div>Value: {format(hoveredValue)}</div>
          </div>
        )}
      </div>
    </div>
  );
}
