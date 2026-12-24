// Building blocks shared by the Trends tabs
import { CircleHelp } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { formatNumber } from "../../lib/format";
import { rate, MIN_GAMES } from "../../lib/trendStats";
import { Title } from "../live/shared";
import { TIP_CLASS, TipBody } from "../TimeSeriesChart";
import type { QualityMode } from "../../lib/quality";
import { useQualityMode } from "../QualityValue";
import { rateColor } from "../TrendRate";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";
import { EmptyState } from "../EmptyState";
import { Button } from "../ui/button";

export const ROW = "rounded-card border border-lol-border/40 bg-black/25";

export { rate };
export const kdaOf = (kills: number, deaths: number, assists: number) =>
  (kills + assists) / Math.max(deaths, 1);

// The loading, empty and failed state of every Trends tab
export function TrendsState({
  text,
  error,
  onRetry,
}: {
  text: string;
  error?: string | null;
  onRetry?: () => unknown;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <EmptyState variant="roomy" text={error ? `${text} ${error}` : text} className="w-full" />
      {error && onRetry && (
        <Button type="button" size="sm" variant="outline" onClick={() => void onRetry()}>
          Retry
        </Button>
      )}
    </div>
  );
}

// A small "?" whose hover carries the explanation a panel would otherwise print as fine text
export function InfoTip({ children }: { children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label="More info"
          className="inline-flex text-lol-text transition-colors hover:text-lol-text-bright"
        >
          <CircleHelp className="size-[18px]" />
        </button>
      </TooltipTrigger>
      <TooltipContent
        className={`${TIP_CLASS} max-w-xs whitespace-normal text-body text-lol-text-bright`}
      >
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

export function Tile({
  title,
  note,
  info,
  className = "",
  children,
}: {
  title: string;
  // A short, essential label (the range); longer explanations go in `info`
  note?: ReactNode;
  info?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={`flex min-w-0 flex-col rounded-panel bg-lol-card p-[var(--theme-space-panel)] ${className}`}
    >
      <Title
        aside={
          (note || info) && (
            <span className="flex items-center gap-2 text-body text-lol-text">
              {note}
              {info && <InfoTip>{info}</InfoTip>}
            </span>
          )
        }
      >
        {title}
      </Title>
      {children}
    </section>
  );
}

// "▲ 3.2 pp above your average (56%)": the arrow and number in the colour of the direction
export function Delta({
  value,
  to,
  what,
  unit,
  digits,
  shown,
  good = "up",
}: {
  value: number;
  to: number;
  what: string;
  unit: string;
  digits: number;
  shown: string;
  // "none" for figures where more is not better (damage taken): the colour stays neutral
  good?: "up" | "none";
}) {
  const up = value >= to;
  return (
    <div>
      <b
        style={{
          color:
            good === "none"
              ? "var(--theme-text-bright)"
              : up
                ? "var(--theme-win)"
                : "var(--theme-loss-text)",
        }}
      >
        {up ? "▲" : "▼"} {Math.abs(value - to).toFixed(digits)}
        {unit}
      </b>{" "}
      {up ? "above" : "below"} {what} <span className="text-lol-text">({shown})</span>
    </div>
  );
}

// "120 games · 70W–50L" with the wins and losses in their colours
export function WinLoss({ games, wins }: { games: number; wins: number }) {
  return (
    <>
      {formatNumber(games)} games · <b className="text-lol-win">{wins}W</b>–
      <b className="text-lol-loss-text">{games - wins}L</b>
    </>
  );
}

export function Empty({ text = "Not enough data" }: { text?: string }) {
  return <p className="py-10 text-center text-body text-fg-subtle">{text}</p>;
}

// The one hover box of the tabs; the child must take a ref (a plain element or a button)
export function Hover({ tip, children }: { tip: ReactNode; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent className={`${TIP_CLASS} text-body text-lol-text-bright`}>
        {tip}
      </TooltipContent>
    </Tooltip>
  );
}

export function Ring({
  value,
  games,
  label,
  size = "w-32",
  mode,
}: {
  value: number;
  games?: number;
  label: string;
  // Width class of the ring
  size?: string;
  // A ring of one queue grades by that queue's mode, not the page filter's
  mode?: QualityMode | null;
}) {
  const quality = useQualityMode();
  const color = rateColor(value, games ?? Infinity, mode === undefined ? quality : mode);
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      <svg viewBox="0 0 42 42" className={`${size} max-w-full`} aria-hidden="true">
        <circle cx="21" cy="21" r="17" fill="none" stroke="var(--theme-border)" strokeWidth="5" />
        {/* No games or 0%: an empty track, not a dot from the round line cap */}
        {games !== 0 && value > 0 && (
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
        )}
        <text
          x="21"
          y="22.5"
          textAnchor="middle"
          fill="var(--theme-text-bright)"
          fontSize="9"
          fontWeight="700"
        >
          {games === 0 ? "—" : `${value.toFixed(0)}%`}
        </text>
        {/* The number is a win rate, not a share of games: rings of one list do not add up to 100% */}
        <text x="21" y="28" textAnchor="middle" fill="var(--theme-text)" fontSize="3.6">
          win rate
        </text>
      </svg>
      <div className="text-title font-bold text-lol-text-bright">{label}</div>
      {games != null && (
        <div className="text-body text-lol-text">
          {formatNumber(games)} {games === 1 ? "game" : "games"}
        </div>
      )}
    </div>
  );
}

// Win rate per group as columns standing on the panel's bottom edge, with the period's average
// as a thin grey line behind them. The tile stretches the plot; `height` is its minimum.
export function RateColumns({
  rows,
  average,
  height = 275,
}: {
  rows: { label: string; games: number; wins: number }[];
  average: number;
  height?: number;
}) {
  const quality = useQualityMode();
  const values = rows.filter((r) => r.games >= MIN_GAMES).map((r) => rate(r.wins, r.games));
  // The scale starts below the lowest column, so the differences show
  const low = Math.max(0, Math.min(40, ...values.map((v) => Math.floor(v / 10) * 10 - 10)));
  const high = Math.max(75, ...values.map((v) => v + 5));
  const at = (v: number) => Math.min(100, Math.max(2, ((v - low) / (high - low)) * 100));
  return (
    <div className="flex flex-1 flex-col">
      <div className="relative flex flex-1 items-stretch gap-2 pt-7" style={{ minHeight: height }}>
        <div
          className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--theme-text)]/30"
          style={{ bottom: `${at(average)}%` }}
        />
        {rows.map((row) => {
          const value = rate(row.wins, row.games);
          const thin = row.games < MIN_GAMES;
          return (
            <Hover
              key={row.label}
              tip={
                <TipBody
                  title={row.label}
                  value={row.games ? `${value.toFixed(0)}%` : "—"}
                  valueColor={row.games && !thin ? rateColor(value, row.games, quality) : undefined}
                  compare={
                    row.games && !thin ? (
                      <Delta
                        value={value}
                        to={average}
                        what="your average"
                        unit=" pp"
                        digits={1}
                        shown={`${average.toFixed(0)}%`}
                      />
                    ) : undefined
                  }
                  detail={
                    <>
                      <WinLoss games={row.games} wins={row.wins} />
                      {thin ? " (too few to judge)" : ""}
                    </>
                  }
                />
              }
            >
              <div className="relative min-w-0 flex-1">
                <div
                  className="grow-y absolute inset-x-0 mx-auto w-[62%] max-w-16 bottom-0 rounded-tile transition-[filter] hover:brightness-125"
                  style={{
                    height: `${row.games ? at(value) : 2}%`,
                    backgroundColor: thin
                      ? "var(--theme-border)"
                      : rateColor(value, row.games, quality),
                  }}
                >
                  <b className="absolute inset-x-0 -mx-4 -top-7 text-center font-display text-title tabular-nums text-lol-text-bright">
                    {row.games ? `${value.toFixed(0)}%` : "—"}
                  </b>
                </div>
              </div>
            </Hover>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2 text-center">
        {rows.map((row) => (
          <div key={row.label} className="min-w-0 flex-1">
            <div className="truncate text-body font-semibold text-lol-text-bright">{row.label}</div>
            <div className="text-body text-lol-text">{formatNumber(row.games)} games</div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-end gap-2 text-body text-lol-text">
        <i
          className="block w-5 border-t border-dashed border-[var(--theme-text)]/60"
          aria-hidden="true"
        />
        your win rate over the whole range:{" "}
        <b className="text-lol-text-bright">{average.toFixed(0)}%</b>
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
      <div className="flex items-baseline justify-between gap-2 text-body">
        <b className="font-mono tabular-nums text-lol-win">{format(win)}</b>
        <span className="text-lol-text">{label}</span>
        <b className="font-mono tabular-nums text-lol-loss-text">{format(loss)}</b>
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
