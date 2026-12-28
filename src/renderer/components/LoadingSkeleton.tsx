export function LoadingSkeleton({
  layout = "rows",
  rows = 6,
}: {
  layout?: "rows" | "cards" | "chart";
  rows?: number;
}) {
  const grid = layout === "cards" ? "grid-cols-2 md:grid-cols-3" : "grid-cols-1";
  const height = layout === "cards" ? "h-36" : layout === "chart" ? "h-56" : "h-11";
  const count = layout === "chart" ? 2 : rows;

  return (
    <div role="status" aria-label="Loading data" className={`grid gap-2 ${grid}`}>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          aria-hidden
          className={`${height} rounded-card border border-line bg-lol-card`}
        />
      ))}
    </div>
  );
}
