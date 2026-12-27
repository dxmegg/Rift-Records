import type { ComponentPropsWithoutRef } from "react";
import { scorePillClass } from "../lib/quality";
import { cn } from "../lib/utils";
import { SegmentedControl } from "./SegmentedControl";

export function MatchRatingBadge({ score }: { score: number }) {
  const value = score.toFixed(0);
  return (
    <span
      title={`Rift Rating ${value}`}
      className={cn(
        "inline-flex h-[26px] min-w-[32px] shrink-0 items-center justify-center whitespace-nowrap rounded-tile px-1.5 font-display text-sm leading-none font-bold tabular-nums",
        scorePillClass(score),
      )}
    >
      <span className="sr-only">Rift Rating </span>
      {value}
    </span>
  );
}

export function MatchPanel({ className, ...props }: ComponentPropsWithoutRef<"div">) {
  return (
    <div
      className={cn("min-w-0 rounded-card border border-line bg-lol-card p-5", className)}
      {...props}
    />
  );
}

export function MatchTabs<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
}) {
  return (
    <div className="min-w-0 [&>[role=group]>button]:px-2.5">
      <SegmentedControl
        label={label}
        size="lg"
        value={value}
        onChange={(next) => next !== undefined && onChange(next)}
        options={options}
      />
    </div>
  );
}
