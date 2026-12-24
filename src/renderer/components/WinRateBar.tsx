import { QualityValue, useQualityMode } from "./QualityValue";
import { rateBarColor, rateTier } from "./TrendRate";

interface WinRateBarProps {
  wins: number;
  total: number;
  showPercent?: boolean;
}

export default function WinRateBar({ wins, total, showPercent = true }: WinRateBarProps) {
  const rate = total > 0 ? (wins / total) * 100 : 0;
  const mode = useQualityMode();
  const tier = rateTier(rate, total, mode);

  return (
    <div className="flex items-center gap-2">
      <div className="h-2.5 min-w-16 flex-1 overflow-hidden rounded-full bg-white/10">
        <div
          className="grow-x h-full rounded-item transition-colors"
          style={{
            width: `${rate}%`,
            backgroundColor: rateBarColor(rate, total, mode),
          }}
        />
      </div>
      {showPercent && (
        <span className="min-w-12 text-right text-body font-semibold">
          <QualityValue tier={tier} games={total}>
            {rate.toFixed(1)}%
          </QualityValue>
        </span>
      )}
    </div>
  );
}
