import { Link } from "react-router-dom";

// Way back to the list from a champion, item or augment page
export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="w-fit self-start rounded-tile border border-lol-border bg-[var(--theme-card)] px-3 py-1.5 text-body font-medium text-lol-text-bright transition-colors hover:border-lol-crimson/70"
    >
      ← {label}
    </Link>
  );
}
