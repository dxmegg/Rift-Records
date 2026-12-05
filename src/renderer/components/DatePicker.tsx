import { useState } from "react";
import { CalendarIcon } from "lucide-react";
import { Calendar } from "./ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { INPUT_CLASS } from "./settings/parts";

// The value is a local day as "YYYY-MM-DD" (what a date input gives), or "" for none
function toDate(value: string): Date | undefined {
  const [year, month, day] = value.split("-").map(Number);
  return year && month && day ? new Date(year, month - 1, day) : undefined;
}

function toValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function DatePicker({
  value,
  onChange,
  disabled,
  placeholder = "Any day",
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = toDate(value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={`${INPUT_CLASS} inline-flex w-36 items-center justify-between gap-2 text-left disabled:opacity-40 ${selected ? "" : "text-lol-text"}`}
        >
          {selected
            ? selected.toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })
            : placeholder}
          <CalendarIcon className="size-3.5 shrink-0 text-lol-text" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-auto border-lol-crimson/40 bg-[linear-gradient(160deg,var(--theme-card-hover),var(--theme-card))] p-2"
      >
        <Calendar
          mode="single"
          weekStartsOn={1}
          selected={selected}
          defaultMonth={selected}
          onSelect={(date) => {
            onChange(date ? toValue(date) : "");
            setOpen(false);
          }}
        />
        <div className="mt-1 flex justify-between border-t border-white/[0.06] pt-1.5">
          <button
            type="button"
            className="rounded-tile px-2 py-1 text-caption font-semibold text-lol-text hover:text-lol-text-bright"
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
          >
            Clear
          </button>
          <button
            type="button"
            className="rounded-tile px-2 py-1 text-caption font-semibold text-lol-text hover:text-lol-text-bright"
            onClick={() => {
              onChange(toValue(new Date()));
              setOpen(false);
            }}
          >
            Today
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
