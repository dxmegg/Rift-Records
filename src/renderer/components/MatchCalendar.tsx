import { useState } from "react";
import { ChevronLeft, ChevronRight, ChevronDown, X } from "lucide-react";
import type { MatchFilters } from "../../shared/api";
import { useScopedIpc } from "../hooks/useIpc";
import { dayStart, matchRange } from "../lib/matchSessions";
import { Popover, PopoverTrigger, PopoverContent } from "./ui/popover";

type CalendarProps = {
  filters: MatchFilters;
  selected?: number;
  onChange: (day: number | undefined) => void;
};

async function loadDays(filters: MatchFilters, month: number) {
  const days = new Map<number, { games: number; wins: number; losses: number }>();
  const range = matchRange(month, true);
  let offset = 0;
  while (true) {
    const { matches, total } = await window.api.getMatchHistory(500, offset, {
      ...filters,
      ...range,
      lean: true,
    });
    for (const game of matches) {
      const key = dayStart(game.game_creation);
      const entry = days.get(key) ?? { games: 0, wins: 0, losses: 0 };
      entry.games++;
      if (!game.is_remake) entry[game.win ? "wins" : "losses"]++;
      days.set(key, entry);
    }
    offset += matches.length;
    if (!matches.length || offset >= total) return days;
  }
}

function Month({ filters, selected, onChange }: CalendarProps) {
  const now = new Date(dayStart(Date.now()));
  const initial = new Date(selected ?? now.getTime());
  const [month, setMonth] = useState(() => new Date(initial.getFullYear(), initial.getMonth(), 1));
  const date = (delta: number, day = 1) =>
    new Date(month.getFullYear(), month.getMonth() + delta, day);
  const { data, error, loading, refetch } = useScopedIpc(
    () => loadDays(filters, month.getTime()),
    [JSON.stringify(filters), month.getTime()],
  );
  return (
    <>
      <div className="mb-3 flex items-center justify-between font-semibold">
        <button
          type="button"
          aria-label="Previous month"
          className="rounded-full p-2 hover:bg-card-active"
          onClick={() => setMonth(date(-1))}
        >
          <ChevronLeft size={16} />
        </button>
        {month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
        <button
          type="button"
          aria-label="Next month"
          className="rounded-full p-2 hover:bg-card-active disabled:opacity-30"
          disabled={date(1) > now}
          onClick={() => setMonth(date(1))}
        >
          <ChevronRight size={16} />
        </button>
      </div>
      {error ? (
        <button type="button" onClick={refetch}>
          Could not load matches. Retry
        </button>
      ) : loading ? (
        <p role="status">Loading matches…</p>
      ) : (
        <div className="grid grid-cols-7 gap-1 text-center text-caption tabular-nums">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
            <span className="pb-1 font-bold text-lol-text-bright" key={i}>
              {d}
            </span>
          ))}
          {Array.from({ length: date(1, 0).getDate() }, (_, i) => {
            const day = date(0, i + 1);
            const key = day.getTime();
            const counts = data?.get(key);
            const label =
              day.toLocaleDateString("en-GB", { dateStyle: "medium" }) +
              (counts
                ? " · " + counts.games + " games · " + counts.wins + "W " + counts.losses + "L"
                : " · No games");
            const color = !counts
              ? "text-fg-subtle opacity-45"
              : counts.wins + counts.losses === 0
                ? "bg-card-active"
                : counts.wins >= counts.losses
                  ? "bg-lol-win/10 text-lol-win"
                  : "bg-lol-loss/10 text-lol-loss-text";
            return (
              <button
                key={key}
                type="button"
                disabled={!counts}
                aria-label={label}
                aria-pressed={key === selected}
                title={label}
                style={i === 0 ? { gridColumnStart: ((day.getDay() + 6) % 7) + 1 } : undefined}
                className={`h-8 rounded-inner font-semibold enabled:hover:ring-1 enabled:hover:ring-lavender ${key === selected ? "bg-button text-on-button" : color}`}
                onClick={() => onChange(key)}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      )}
      {!error && !loading && data?.size === 0 && (
        <p className="mt-2 text-center text-caption text-lol-text">No games this month</p>
      )}
    </>
  );
}

export function MatchCalendar(props: CalendarProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="flex items-center gap-2 rounded-full bg-button px-4 py-2 text-caption font-semibold text-on-button">
        {props.selected == null
          ? "Calendar"
          : new Date(props.selected).toLocaleDateString("en-GB", { dateStyle: "medium" })}
        <ChevronDown size={14} />
      </PopoverTrigger>
      {props.selected != null && (
        <button
          type="button"
          className="rounded-full bg-lol-card p-2"
          aria-label="Clear date"
          onClick={() => props.onChange(undefined)}
        >
          <X size={16} />
        </button>
      )}
      <PopoverContent
        align="end"
        className="w-80 max-h-[var(--radix-popover-content-available-height)] overflow-y-auto rounded-panel border-line bg-lol-card p-4 text-body text-lol-text-bright"
      >
        <Month
          {...props}
          onChange={(day) => {
            props.onChange(day);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
