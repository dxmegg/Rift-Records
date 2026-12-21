import type { HomeTimePeriod } from "../../shared/api";

// Time range of the Champions list and a champion's page
export function PeriodButtons({
  value,
  onChange,
}: {
  value: HomeTimePeriod;
  onChange: (period: HomeTimePeriod) => void;
}) {
  return (
    <div className="inline-flex items-center gap-1">
      {(["24h", "7d", "30d", "full"] as const).map((period) => (
        <button
          key={period}
          type="button"
          aria-pressed={period === value}
          onClick={() => onChange(period)}
          className={`h-9 rounded-full px-2.5 text-caption font-semibold transition-colors ${
            period === value
              ? "bg-button text-on-button"
              : "text-lol-text hover:text-lol-text-bright"
          }`}
        >
          {period === "full" ? "Full" : period}
        </button>
      ))}
    </div>
  );
}
