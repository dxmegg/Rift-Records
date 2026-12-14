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
    <div className="inline-flex h-9 items-center rounded-tile border border-lol-border/60 bg-lol-card/40 p-[3px]">
      {(["24h", "7d", "30d", "full"] as const).map((period) => (
        <button
          key={period}
          type="button"
          aria-pressed={period === value}
          onClick={() => onChange(period)}
          className={`h-full rounded-tile px-2.5 text-caption font-semibold transition-colors ${
            period === value
              ? "bg-card-active text-lol-text-bright ring-1 ring-inset ring-line-hover"
              : "text-lol-text hover:text-lol-text-bright"
          }`}
        >
          {period === "full" ? "Full" : period}
        </button>
      ))}
    </div>
  );
}
