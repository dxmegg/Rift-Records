import type { ReactNode } from "react";
import { TIP_CLASS } from "./TimeSeriesChart";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

// A short hover note in the app's hover box style. The wrapper span keeps it working on a
// disabled button, which gets no pointer events of its own.
export function Hint({ text, children }: { text: ReactNode; children: ReactNode }) {
  if (!text) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex min-w-0 max-w-full">{children}</span>
      </TooltipTrigger>
      <TooltipContent
        className={`${TIP_CLASS} max-w-xs whitespace-normal text-left text-[12.5px] leading-snug text-lol-text-bright`}
      >
        {text}
      </TooltipContent>
    </Tooltip>
  );
}
