import type { ReactNode } from "react";

type PanelVariant = "default" | "accent" | "muted" | "tile" | "featured";

const PANEL_VARIANTS: Record<PanelVariant, string> = {
  default: "glass-card",
  // DESIGN.md: no coloured top edges; kept as a name so call sites compile
  accent: "glass-card",
  muted: "border-lol-border/50 bg-black/25",
  // The shared tile style, defined once in global.css (.app-tile)
  tile: "app-tile",
  featured: "app-tile app-tile-featured",
};

export function Panel({
  children,
  className = "",
  variant = "default",
}: {
  children?: ReactNode;
  className?: string;
  variant?: PanelVariant;
  // Kept so existing call sites compile; tiles no longer have a coloured edge
  accent?: string;
}) {
  return (
    <div
      className={`min-w-0 border ${variant === "tile" || variant === "featured" ? "" : "rounded-panel p-[var(--theme-space-panel)]"} ${PANEL_VARIANTS[variant]} ${className}`}
    >
      {children}
    </div>
  );
}
