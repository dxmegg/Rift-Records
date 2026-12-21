import { qualityColor, qualityTier, type QualityMode } from "../lib/quality";
import { QualityValue, useQualityMode } from "./QualityValue";

// The one way Trends grades a win rate: the quality ladder of the filter's mode
export const rateTier = (value: number, games: number, mode: QualityMode | null) =>
  qualityTier("winRate", value, mode, games);
export const rateColor = (value: number, games: number, mode: QualityMode | null) =>
  qualityColor(rateTier(value, games, mode));

// A bar without a step (few games, ALL view) is dimmed instead of bright
export const rateBarColor = (value: number, games: number, mode: QualityMode | null) =>
  rateTier(value, games, mode) ? rateColor(value, games, mode) : "var(--theme-text-disabled)";

export function WinRate({
  rate,
  games,
  mode,
  digits = 1,
}: {
  rate: number;
  games: number;
  mode: QualityMode | null;
  digits?: number;
}) {
  return (
    <QualityValue tier={rateTier(rate, games, mode)} games={games}>
      {`${rate.toFixed(digits)}%`}
    </QualityValue>
  );
}

export function RateTrack({ value, color }: { value: number; color: string }) {
  return (
    <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
      <div
        className="grow-x h-full rounded-full"
        style={{ width: `${Math.min(100, Math.max(0, value))}%`, backgroundColor: color }}
      />
    </div>
  );
}

export function TrendRate({ wins, games }: { wins: number; games: number }) {
  const mode = useQualityMode();
  const value = games > 0 ? (wins / games) * 100 : 0;
  const tier = rateTier(value, games, mode);
  return (
    <div className="flex items-center gap-2.5">
      <RateTrack value={value} color={rateBarColor(value, games, mode)} />
      <b className="w-14 text-right font-display text-title tabular-nums text-lol-text">
        <QualityValue tier={tier} games={games}>
          {games > 0 ? `${value.toFixed(1)}%` : "—"}
        </QualityValue>
      </b>
    </div>
  );
}
