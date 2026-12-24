import { createContext, useContext, type ReactNode } from "react";
import { cn } from "../lib/utils";
import { useHoverTips } from "./HoverTips";
import { qualityClass, type QualityMode, type QualityTier } from "../lib/quality";

// The thresholds of a page's mode filter, for pages that colour values deep in many panels (Trends)
export const QualityModeContext = createContext<QualityMode | null>(null);
export const useQualityMode = () => useContext(QualityModeContext);

const WIN_RATE_LEGEND =
  "red poor · lilac average · green good · blue great · orange elite · gold prestige";

// A value coloured by the quality ladder. Only a win rate has a hover: it names the step,
// the games it rests on (few games are graded closer to the middle) and what the colours mean
export function QualityValue({
  tier,
  games,
  className,
  children,
}: {
  tier: QualityTier | null;
  games?: number;
  className?: string;
  children: ReactNode;
}) {
  const tips = useHoverTips();
  // games is passed for win rates only: those carry the colour legend
  const title =
    games == null
      ? undefined
      : tier
        ? `${tier} · based on ${games} games\n${WIN_RATE_LEGEND}`
        : games < 10
          ? `Under 10 games: no colour\n${WIN_RATE_LEGEND}`
          : `No colour in the All view: pick a mode\n${WIN_RATE_LEGEND}`;
  return (
    <span className={cn(qualityClass(tier), className)} title={tips ? title : undefined}>
      {children}
    </span>
  );
}
