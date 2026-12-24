import { useState } from "react";
import { ArrowDownIcon } from "./icons";
import { useHoverTips } from "./HoverTips";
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
  const tips = useHoverTips();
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
            title={tips ? props.title : undefined}
            disabled={props.disabled}
            className={`inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--theme-bg-deep)] disabled:cursor-not-allowed disabled:opacity-50 ${
              props.variant === "segmented"
                ? `rounded-item px-5 py-1.5 text-body font-semibold ${
                    open || props.value !== undefined
                      ? "bg-button text-on-button"
                      : "text-lol-text hover:text-lol-text-bright"
                  }`
                : `rounded-item border px-3 py-1 text-caption font-medium ${
                    open || props.value !== undefined
                      ? "border-transparent bg-button text-on-button"
                      : "border-line bg-lol-card text-lol-text hover:bg-card-active hover:text-lol-text-bright"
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
          className="scroll-themed flex max-h-80 w-auto min-w-[var(--radix-popover-trigger-width)] flex-col gap-0.5 overflow-y-auto p-1.5 text-popover-foreground"
        >
          {props.allowClear && (
            <button
              type="button"
              role="option"
              aria-selected={props.value === undefined}
              onClick={() => selectOption(undefined)}
              className={`block w-full shrink-0 whitespace-nowrap px-3 py-2 text-left text-body font-medium ${
                props.value === undefined ? "" : "text-lol-text"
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
              className={`block w-full shrink-0 whitespace-nowrap px-3 py-2 text-left text-body font-medium ${
                option.value === props.value ? "" : "text-lol-text"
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
