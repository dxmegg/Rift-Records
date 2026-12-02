import { MIN_GAMES, winRateScale } from "../lib/trendStats";

// The one way Trends colours a win rate; too few games stay grey
export const rateColor = (value: number, games: number) =>
  games < MIN_GAMES ? "var(--theme-text)" : winRateScale(value);

export function RateTrack({ value, color }: { value: number; color: string }) {
  return (
    <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
      <div
        className="h-full rounded-full"
        style={{ width: `${Math.min(100, Math.max(0, value))}%`, backgroundColor: color }}
      />
    </div>
  );
}

export function TrendRate({ wins, games }: { wins: number; games: number }) {
  const value = games > 0 ? (wins / games) * 100 : 0;
  const color = rateColor(value, games);
  return (
    <div className="flex items-center gap-2.5">
      <RateTrack value={value} color={color} />
      <b className="w-14 text-right font-display text-[15px] tabular-nums" style={{ color }}>
        {games > 0 ? `${value.toFixed(1)}%` : "—"}
      </b>
    </div>
  );
}
