import type { ReactNode } from "react";

// Section heading of the match page: "Title." in bright text, a dimmer note after it
export function MatchHeading({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  // Control placed after the heading (a picker, a legend)
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <h2 className="font-display text-[20px] font-semibold text-lol-text-bright">
        {title}
        {note && <span className="ml-2.5 text-[16px] font-medium text-lol-text/70">{note}</span>}
      </h2>
      {children}
    </div>
  );
}
