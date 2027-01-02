import { CircleHelpIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../../components/settings/parts";
import { TIP_CLASS } from "../../components/TimeSeriesChart";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";

export function ManagerHelp({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const width = wide ? "w-[min(720px,calc(100vw-2rem))]" : "w-[min(420px,calc(100vw-2rem))]";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="subtle">
          <CircleHelpIcon className="size-3.5" aria-hidden="true" /> How to use
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="How to use"
        className={`${TIP_CLASS} ${width} max-h-[min(75vh,var(--radix-popover-content-available-height))] space-y-4 overflow-y-auto p-4 text-left`}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
