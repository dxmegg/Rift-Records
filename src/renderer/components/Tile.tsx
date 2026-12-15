import type { CSSProperties, ReactNode } from "react";

export function Tile({
  icon,
  title,
  subtitle,
  tier,
  trackValue,
  trackColor,
  onClick,
  accent,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  tier?: "S" | "G" | "P";
  trackValue?: number;
  // Bar colour from the quality ladder (qualityColor); without it the bar is neutral
  trackColor?: string;
  onClick?: () => void;
  accent?: string;
}) {
  const tileAccent =
    accent ??
    (tier === "S"
      ? "var(--theme-rank-silver)"
      : tier === "G"
        ? "var(--theme-gold)"
        : tier === "P"
          ? "var(--theme-violet)"
          : "var(--theme-crimson)");
  const content = (
    <>
      {tier && (
        <span className={`tier ${tier}`}>
          {tier === "S" ? "SILVER" : tier === "G" ? "GOLD" : "PRISMATIC"}
        </span>
      )}
      <span className="tile-icon">{icon}</span>
      <b>
        <span className="tile-dot" aria-hidden="true" />
        {title}
      </b>
      <small>{subtitle}</small>
      {trackValue != null && (
        <div className="h-[5px] overflow-hidden rounded-full bg-white/[0.05]">
          <i
            className="grow-x block h-full rounded-full"
            style={{
              width: `${Math.max(0, Math.min(100, trackValue))}%`,
              background: trackColor ?? "var(--theme-text)",
            }}
          />
        </div>
      )}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="tile cursor-pointer text-left transition-[background-color,border-color,box-shadow] hover:border-lol-crimson/40"
        style={{ "--tile-accent": tileAccent } as CSSProperties}
      >
        {content}
      </button>
    );
  }
  return (
    <div
      className="tile transition-[background-color,border-color,box-shadow] hover:border-lol-crimson/40"
      style={{ "--tile-accent": tileAccent } as CSSProperties}
    >
      {content}
    </div>
  );
}
