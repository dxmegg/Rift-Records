// Building blocks shared by the Trends tabs
import type { ReactElement, ReactNode } from "react";
import { formatNumber } from "../../lib/format";
import { winRateScale, MIN_GAMES } from "../../lib/trendStats";
import { Title } from "../live/shared";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";

export const ROW = "rounded-xl border border-lol-border/40 bg-black/25";

export const rate = (wins: number, games: number) => (games > 0 ? (wins / games) * 100 : 0);
export const kdaOf = (kills: number, deaths: number, assists: number) =>
  (kills + assists) / Math.max(deaths, 1);

export function Tile({
  title,
  note,
  className = "",
  children,
}: {
  title: string;
  note?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`app-tile flex min-w-0 flex-col !p-4 ${className}`}>
      <Title aside={note && <span className="text-[12px] text-lol-text">{note}</span>}>
        {title}
      </Title>
      {children}
    </section>
  );
}

export function Empty({ text = "Not enough data" }: { text?: string }) {
  return <p className="py-10 text-center text-sm text-lol-text/70">{text}</p>;
}

// The one hover box of the tabs; the child must take a ref (a plain element or a button)
export function Hover({ tip, children }: { tip: ReactNode; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent className="rounded-xl border-[color-mix(in_srgb,var(--theme-crimson)_45%,var(--theme-border))] bg-[var(--theme-card)] px-3 py-2 text-center text-xs text-lol-text-bright">
        {tip}
      </TooltipContent>
    </Tooltip>
  );
}

export function Ring({ value, games, label }: { value: number; games?: number; label: string }) {
  const color = games != null && games < MIN_GAMES ? "var(--theme-text)" : winRateScale(value);
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      <svg viewBox="0 0 42 42" className="w-32 max-w-full" aria-hidden="true">
        <circle cx="21" cy="21" r="17" fill="none" stroke="var(--theme-border)" strokeWidth="5" />
        <circle
          cx="21"
          cy="21"
          r="17"
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeLinecap="round"
          // The circle is 106.8 long
          strokeDasharray={`${value * 1.068} 107`}
          transform="rotate(-90 21 21)"
        />
        <text
          x="21"
          y="24.5"
          textAnchor="middle"
          fill="var(--theme-text-bright)"
          fontSize="9"
          fontWeight="700"
        >
          {value.toFixed(0)}%
        </text>
      </svg>
      <div className="text-[14px] font-bold text-lol-text-bright">{label}</div>
      {games != null && (
        <div className="text-[12px] text-lol-text">{formatNumber(games)} games</div>
      )}
    </div>
  );
}

// Win rate per group as columns, with the period's average as a line across them
export function RateColumns({
  rows,
  average,
  height = 230,
}: {
  rows: { label: string; games: number; wins: number }[];
  average: number;
  height?: number;
}) {
  const values = rows.filter((r) => r.games >= MIN_GAMES).map((r) => rate(r.wins, r.games));
  // The scale starts below the lowest column, so the differences show
  const low = Math.max(0, Math.min(40, ...values.map((v) => Math.floor(v / 10) * 10 - 10)));
  const high = Math.max(75, ...values.map((v) => v + 5));
  const at = (v: number) => Math.min(100, Math.max(2, ((v - low) / (high - low)) * 100));
  return (
    <div className="flex flex-1 flex-col">
      <div className="relative flex items-stretch gap-2 pt-5" style={{ height }}>
        {rows.map((row) => {
          const value = rate(row.wins, row.games);
          const thin = row.games < MIN_GAMES;
          return (
            <Hover
              key={row.label}
              tip={`${row.label}: ${row.wins}W–${row.games - row.wins}L over ${row.games} games`}
            >
              <div className="relative min-w-0 flex-1">
                <div
                  className="absolute inset-x-0 bottom-0 rounded-md transition-[filter] hover:brightness-125"
                  style={{
                    height: `${row.games ? at(value) : 2}%`,
                    backgroundColor: thin ? "var(--theme-border)" : winRateScale(value),
                  }}
                >
                  <b className="absolute inset-x-0 -top-5 text-center font-display text-[14px] tabular-nums text-lol-text-bright">
                    {row.games ? `${value.toFixed(0)}%` : "—"}
                  </b>
                </div>
              </div>
            </Hover>
          );
        })}
        <div
          className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--theme-gold)]"
          style={{ bottom: `calc((100% - 1.25rem) * ${at(average) / 100})` }}
        >
          <span className="absolute -top-4 right-0 text-[11px] text-lol-gold">
            your {average.toFixed(0)}%
          </span>
        </div>
      </div>
      <div className="mt-2 flex gap-2 text-center">
        {rows.map((row) => (
          <div key={row.label} className="min-w-0 flex-1">
            <div className="truncate text-[12px] text-lol-text-bright">{row.label}</div>
            <div className="text-[11px] text-lol-text">{row.games} games</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Two bars growing away from the label: wins to the left, losses to the right
export function Versus({
  label,
  win,
  loss,
  format,
}: {
  label: string;
  win: number;
  loss: number;
  format: (value: number) => string;
}) {
  const max = Math.max(win, loss, 1e-9);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <b className="tabular-nums text-lol-win">{format(win)}</b>
        <span className="text-lol-text">{label}</span>
        <b className="tabular-nums text-lol-loss">{format(loss)}</b>
      </div>
      <div className="mt-1 flex gap-1">
        <div className="flex h-2 flex-1 justify-end overflow-hidden rounded-full bg-white/[0.08]">
          <div className="h-full bg-lol-win" style={{ width: `${(win / max) * 100}%` }} />
        </div>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
          <div className="h-full bg-lol-loss" style={{ width: `${(loss / max) * 100}%` }} />
        </div>
      </div>
    </div>
  );
}
