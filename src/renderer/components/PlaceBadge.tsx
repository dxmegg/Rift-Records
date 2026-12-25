// The three rows on top of a list get a medal: gold, then plain
const PODIUM = [
  "border-lol-gold/70 bg-lol-gold/15 text-lol-gold-light",
  "border-lol-border text-lol-text-bright",
  "border-lol-border text-lol-text-bright",
];

export function PlaceBadge({ index }: { index: number }) {
  return (
    <span
      className={`mx-auto grid size-8 place-items-center rounded-tile border text-caption font-bold tabular-nums ${PODIUM[index] ?? "border-transparent text-fg-subtle"}`}
    >
      {index + 1}
    </span>
  );
}
