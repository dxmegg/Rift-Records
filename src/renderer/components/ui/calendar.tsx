import * as React from "react";
import { DayPicker } from "react-day-picker";

import { cn } from "@/lib/utils";

const NAV_BUTTON =
  "inline-flex size-7 items-center justify-center rounded-tile text-lol-text transition-colors hover:bg-lol-crimson/15 hover:text-lol-text-bright disabled:opacity-30";

// shadcn's Calendar, styled with the app's theme variables
function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: React.ComponentProps<typeof DayPicker>) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("w-fit text-body", className)}
      classNames={{
        months: "relative flex flex-col",
        month: "flex flex-col gap-2",
        nav: "absolute inset-x-0 top-0 flex items-center justify-between",
        button_previous: NAV_BUTTON,
        button_next: NAV_BUTTON,
        chevron: "size-4 fill-current",
        month_caption: "flex h-7 items-center justify-center",
        caption_label: "font-display text-body font-semibold text-lol-text-bright",
        month_grid: "border-collapse",
        weekdays: "flex",
        weekday: "w-8 text-center text-label font-semibold uppercase text-lol-text",
        week: "mt-1 flex",
        day: "size-8 p-0 text-center",
        day_button:
          "size-8 rounded-tile text-lol-text-bright font-mono tabular-nums transition-colors hover:bg-lol-crimson/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson",
        selected:
          "[&>button]:bg-lol-crimson [&>button]:text-on-accent [&>button]:hover:bg-lol-crimson",
        today: "[&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-lol-crimson",
        outside: "[&>button]:text-fg-subtle",
        disabled: "[&>button]:pointer-events-none [&>button]:opacity-30",
        hidden: "invisible",
        ...classNames,
      }}
      {...props}
    />
  );
}

export { Calendar };
