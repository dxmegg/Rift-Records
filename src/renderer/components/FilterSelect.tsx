import { useState } from "react";
import { ArrowDownIcon } from "./icons";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

type FilterOption<T extends string | number> = {
  value: T;
  label: string;
};

type NewFilterSelectProps<T extends string | number> = {
  value: T | undefined;
  onChange: (value: T | undefined) => void;
  options: FilterOption<T>[];
  placeholder: string;
  className?: string;
  variant?: "default" | "segmented";
  title?: string;
  disabled?: boolean;
  allowClear?: boolean;
};

export function FilterSelect<T extends string | number>(props: NewFilterSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const selectedLabel =
    props.value === undefined
      ? props.placeholder
      : (props.options.find((option) => option.value === props.value)?.label ?? props.placeholder);

  const selectOption = (value: T | undefined) => {
    props.onChange(value);
    setOpen(false);
  };

  return (
    <div
      className={`relative inline-block ${
        props.variant === "segmented"
          ? "rounded-tile border border-lol-border bg-lol-card p-[3px]"
          : ""
      } ${props.className ?? ""}`}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            title={props.title}
            disabled={props.disabled}
            className={`inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--theme-bg-deep)] disabled:cursor-not-allowed disabled:opacity-50 ${
              props.variant === "segmented"
                ? `rounded-tile px-5 py-1.5 font-display text-body font-semibold ${
                    open || props.value !== undefined
                      ? "bg-card-active text-lol-text-bright ring-1 ring-inset ring-line-hover"
                      : "text-lol-text hover:text-lol-text-bright"
                  }`
                : `rounded-tile border px-2.5 py-1 text-caption font-bold uppercase tracking-wider ${
                    open || props.value !== undefined
                      ? "border-lol-crimson/60 bg-lol-crimson/20 text-lol-text-bright"
                      : "border-lol-border/50 bg-lol-card/40 text-lol-text hover:border-lol-crimson/40 hover:text-lol-text-bright"
                  }`
            }`}
          >
            <span>{selectedLabel}</span>
            <ArrowDownIcon
              className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`}
            />
          </button>
        </PopoverTrigger>
        {/* In a portal, so a panel that clips its content cannot cut the list off */}
        <PopoverContent
          role="listbox"
          align="start"
          sideOffset={4}
          className={`max-h-80 w-auto min-w-[var(--radix-popover-trigger-width)] overflow-y-auto rounded-tile border border-lol-crimson/40 p-1 text-popover-foreground ring-1 ring-inset ring-white/[0.03] ${
            props.variant === "segmented"
              ? "bg-lol-card"
              : "bg-[linear-gradient(160deg,var(--theme-card-hover),var(--theme-card))]"
          }`}
        >
          {props.allowClear && (
            <button
              type="button"
              role="option"
              aria-selected={props.value === undefined}
              onClick={() => selectOption(undefined)}
              className={`block w-full whitespace-nowrap rounded-tile px-2.5 py-1.5 text-left text-caption font-bold uppercase tracking-wider transition-colors ${
                props.value === undefined
                  ? "bg-lol-crimson/20 text-lol-text-bright"
                  : "text-lol-text hover:bg-lol-crimson/10 hover:text-lol-text-bright"
              }`}
            >
              {props.placeholder}
            </button>
          )}
          {props.options.map((option) => (
            <button
              key={String(option.value)}
              type="button"
              role="option"
              aria-selected={option.value === props.value}
              onClick={() => selectOption(option.value)}
              className={`block w-full whitespace-nowrap rounded-tile px-2.5 py-1.5 text-left text-caption font-bold uppercase tracking-wider transition-colors ${
                option.value === props.value
                  ? "bg-lol-crimson/20 text-lol-text-bright"
                  : "text-lol-text hover:bg-lol-crimson/10 hover:text-lol-text-bright"
              }`}
            >
              {option.label}
            </button>
          ))}
        </PopoverContent>
      </Popover>
    </div>
  );
}
