import type { ReactNode } from "react";
import { HomeCard } from "./HomeCard";

export type StatAccent = "gold" | "win" | "sky" | "purple";

// A soft corner glow and a tinted icon chip, so a row of cards reads as
// distinct tiles rather than one flat block. Exported so the Records page can
// build its clickable cards out of the same palette.
export const ACCENTS: Record<StatAccent, { glow: string; chip: string }> = {
  gold: {
    glow: "bg-lol-gold/[0.07]",
    chip: "bg-lol-gold/10 text-lol-gold",
  },
  win: {
    glow: "bg-lol-win/[0.07]",
    chip: "bg-lol-win/10 text-lol-win",
  },
  sky: {
    glow: "bg-lol-assist/[0.07]",
    chip: "bg-lol-assist/10 text-lol-assist",
  },
  purple: {
    glow: "bg-lol-crimson-bright/[0.07]",
    chip: "bg-lol-crimson-bright/10 text-lol-crimson-bright",
  },
};

interface StatCardProps {
  label: string;
  value?: ReactNode;
  subtext?: ReactNode;
  icon?: ReactNode;
  accent?: StatAccent;
  className?: string;
  // Footer content — rendered below the main card content
  children?: ReactNode;
}

export default function StatCard({
  label,
  value,
  subtext,
  icon,
  accent,
  className = "",
  children,
}: StatCardProps) {
  const a = accent ? ACCENTS[accent] : null;

  return (
    <HomeCard className={`flex flex-col p-4 ${className}`}>
      <div className="flex flex-col h-full justify-center gap-2 min-h-0">
        <div className="relative flex items-center gap-1.5 mb-1">
          {icon && a && (
            <span
              className={`flex h-5 w-5 2xl:h-6 2xl:w-6 items-center justify-center rounded-tile ${a.chip}`}
            >
              {icon}
            </span>
          )}
          <span className="text-label xl:text-label 2xl:text-caption font-bold tracking-wider text-lol-text uppercase">
            {label}
          </span>
        </div>
        {value !== undefined && (
          <div className="relative flex items-center min-w-0 mt-1 text-headline xl:text-headline 2xl:text-headline font-bold text-lol-text-bright leading-none">
            {value}
          </div>
        )}
        {subtext && (
          <div className="relative text-caption xl:text-body 2xl:text-body text-lol-text mt-0.5">
            {subtext}
          </div>
        )}
        {children && <div className="relative mt-0">{children}</div>}
      </div>
    </HomeCard>
  );
}
