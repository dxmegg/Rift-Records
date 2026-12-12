interface WinRateBarProps {
  wins: number;
  total: number;
  showPercent?: boolean;
  percentClassName?: (rate: number) => string;
}

export default function WinRateBar({
  wins,
  total,
  showPercent = true,
  percentClassName,
}: WinRateBarProps) {
  const rate = total > 0 ? (wins / total) * 100 : 0;

  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2.5 bg-lol-loss/20 rounded-full overflow-hidden min-w-16">
        <div
          className="grow-x h-full rounded-full transition-colors bg-lol-win"
          style={{ width: `${rate}%` }}
        />
      </div>
      {showPercent && (
        <span
          className={`text-body font-semibold min-w-12 text-right ${
            percentClassName
              ? percentClassName(rate)
              : rate >= 60
                ? "text-lol-win"
                : rate >= 50
                  ? "text-sky-400"
                  : "text-lol-loss-text"
          }`}
        >
          {rate.toFixed(1)}%
        </span>
      )}
    </div>
  );
}
