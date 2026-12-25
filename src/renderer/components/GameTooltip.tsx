import type { ReactNode } from "react";

// The card an item or augment shows on hover: art and name on top, the rules text below, and a
// footer that says the icon opens its page. Sits inside HoverCard's `rich` skin.
export default function GameTooltip({
  icon,
  title,
  chip,
  chipClass,
  hint,
  children,
}: {
  icon?: string | null;
  title: string;
  // Price for an item, rarity for an augment
  chip?: string;
  chipClass?: string;
  // Left out where the icon opens nothing
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-3 border-b border-lol-border/60 px-4 py-3">
        {icon && (
          <img
            src={icon}
            alt=""
            width={44}
            height={44}
            className="size-11 shrink-0 rounded-tile border border-lol-border"
          />
        )}
        <div className="min-w-0 flex-1 font-display text-[17px] font-extrabold leading-tight text-lol-text-bright">
          {title}
        </div>
        {chip && (
          <span
            className={`shrink-0 rounded-tile border px-2 py-0.5 font-display text-[13px] font-bold tabular-nums ${chipClass ?? "border-lol-border text-lol-text-bright"}`}
          >
            {chip}
          </span>
        )}
      </div>
      <div className="px-4 py-3 text-[14px] leading-relaxed text-lol-text">{children}</div>
      {hint && (
        <div className="border-t border-lol-border/60 bg-white/[0.03] px-4 py-2 text-[12px] font-semibold uppercase tracking-wider text-fg-subtle">
          {hint} →
        </div>
      )}
    </div>
  );
}
