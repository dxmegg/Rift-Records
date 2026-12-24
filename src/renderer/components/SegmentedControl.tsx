type SegmentedControlOption<T extends string | number> = {
  value: T | undefined;
  label: string;
};

interface SegmentedControlProps<T extends string | number> {
  value: T | undefined;
  onChange: (value: T | undefined) => void;
  options: readonly SegmentedControlOption<T>[];
  label: string;
  size?: "sm" | "lg";
}

export function SegmentedControl<T extends string | number>({
  value,
  onChange,
  options,
  label,
  size = "sm",
}: SegmentedControlProps<T>) {
  const large = size === "lg";
  return (
    <div
      aria-label={label}
      className={
        large
          ? "rr-slide inline-flex max-w-full items-center gap-1 self-start overflow-x-auto rounded-item border border-line bg-lol-card p-1"
          : "rr-slide inline-flex max-w-full flex-wrap gap-2"
      }
      role="group"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value === undefined ? "all" : String(option.value)}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`shrink-0 rounded-item outline-none transition-colors focus-visible:ring-2 focus-visible:ring-lavender ${
              large ? "px-4 py-2 text-nav font-medium" : "border px-3 py-1 text-caption font-medium"
            } ${
              active
                ? "border-transparent bg-button text-on-button"
                : large
                  ? "text-lol-text hover:text-lol-text-bright"
                  : "border-line bg-lol-card text-lol-text hover:bg-card-active hover:text-lol-text-bright"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
