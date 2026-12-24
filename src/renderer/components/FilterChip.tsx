import type { ReactNode } from "react";

export function FilterChip({
  active = false,
  onClick,
  children,
  icon,
  className = "",
  title,
  disabled = false,
}: {
  active?: boolean;
  onClick?: () => void;
  children?: ReactNode;
  icon?: ReactNode;
  className?: string;
  title?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      disabled={disabled}
      aria-pressed={active}
      className={`inline-flex items-center justify-center gap-1.5 rounded-item border px-3 py-1 text-caption font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-lavender disabled:opacity-50 ${
        active
          ? "border-transparent bg-button text-on-button"
          : "border-line bg-lol-card text-lol-text hover:bg-card-active hover:text-lol-text-bright"
      } ${className}`}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      {children}
    </button>
  );
}
