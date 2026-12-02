import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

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
