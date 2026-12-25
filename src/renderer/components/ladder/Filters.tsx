import { useEffect, useState } from "react";
import type { LadderMode, LadderPeriod } from "../../../shared/ladder";
import { useActiveMode } from "../../hooks/useActiveMode";
import { FilterChip } from "../FilterChip";

const PERIODS: [LadderPeriod, string][] = [
  ["all", "All time"],
  ["30d", "Last 30 days"],
  ["7d", "Last 7 days"],
];

const MODES: [LadderMode, string][] = [
  ["mayhem", "ARAM Mayhem"],
  ["aram", "ARAM"],
];

// The board of the app's mode, until another is picked; modes without a board open Mayhem
export function useLadderMode() {
  const [appMode] = useActiveMode();
  const [mode, setMode] = useState<LadderMode>(appMode === "aram" ? "aram" : "mayhem");
  useEffect(() => setMode(appMode === "aram" ? "aram" : "mayhem"), [appMode]);
  return [mode, setMode] as const;
}

// The mode and period switches shared by the online pages
export function LadderFilters({
  mode,
  onMode,
  period,
  onPeriod,
}: {
  mode: LadderMode;
  onMode: (mode: LadderMode) => void;
  period: LadderPeriod;
  onPeriod: (period: LadderPeriod) => void;
}) {
  return (
    <div data-surface="operate" className="flex flex-wrap justify-end gap-x-6 gap-y-2">
      <div role="group" aria-label="Game mode" className="flex flex-wrap gap-2">
        {MODES.map(([value, label]) => (
          <FilterChip key={value} active={mode === value} onClick={() => onMode(value)}>
            {label}
          </FilterChip>
        ))}
      </div>
      <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
        {PERIODS.map(([value, label]) => (
          <FilterChip key={value} active={period === value} onClick={() => onPeriod(value)}>
            {label}
          </FilterChip>
        ))}
      </div>
    </div>
  );
}
