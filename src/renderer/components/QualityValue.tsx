import type { ReactNode } from "react";
import { cn } from "../lib/utils";
import { qualityClass, type QualityTier } from "../lib/quality";

// A value coloured by the quality ladder; the hover names the step ("good", "elite", "prestige")
export function QualityValue({
  tier,
  className,
  children,
}: {
  tier: QualityTier | null;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn(qualityClass(tier), className)} title={tier ?? undefined}>
      {children}
    </span>
  );
}
