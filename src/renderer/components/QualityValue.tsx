import { createContext, useContext, type ReactNode } from "react";
import { cn } from "../lib/utils";
import { qualityClass, type QualityMode, type QualityTier } from "../lib/quality";

// The thresholds of a page's mode filter, for pages that colour values deep in many panels (Trends)
export const QualityModeContext = createContext<QualityMode | null>(null);
export const useQualityMode = () => useContext(QualityModeContext);

// A value coloured by the quality ladder; the hover names the step ("good", "elite", "prestige")
// and, for a win rate, the games it rests on (few games are graded closer to the middle)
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
  const title = tier && games != null ? `${tier} · based on ${games} games` : tier;
  return (
    <span className={cn(qualityClass(tier), className)} title={title ?? undefined}>
      {children}
    </span>
  );
}
