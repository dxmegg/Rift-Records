import type { ReactNode } from "react";

export type BentoStat = { label: string; value: ReactNode; sub?: string; cls?: string };

// The numbers of a detail page: the first one large, the rest wrap to fill the row without holes.
// `stacked` puts the large one on top, for a narrow column.
export function BentoStats({ stats, stacked = false }: { stats: BentoStat[]; stacked?: boolean }) {
  const [lead, ...rest] = stats;
  if (!lead) return null;
  const tile =
    "flex min-w-0 flex-col justify-center rounded-panel border border-line bg-lol-card/85 px-5 py-4 backdrop-blur-md";
  const body = (s: BentoStat, size: string) => (
    <>
      <dt className="text-caption font-medium text-lol-text-bright">{s.label}</dt>
      <dd
        className={`mt-1.5 font-semibold leading-none tracking-[-0.04em] tabular-nums [overflow-wrap:anywhere] ${size} ${s.cls ?? "text-lol-text-bright"}`}
      >
        {s.value}
      </dd>
      {s.sub && <dd className="mt-1.5 text-[13px] text-lol-text">{s.sub}</dd>}
    </>
  );
  return (
    <dl
      className={`grid min-w-0 gap-3 ${stacked ? "grid-rows-[1fr_auto]" : "lg:grid-cols-[minmax(220px,1fr)_3fr]"}`}
    >
      <div className={tile}>
        {body(lead, "text-[clamp(44px,calc(var(--cw,1200px)*0.045),86px)]")}
      </div>
      <div className="flex flex-wrap gap-3">
        {rest.map((s) => (
          <div
            key={s.label}
            className={`${tile} flex-1 ${stacked ? "basis-[40%]" : "min-w-[150px] basis-[28%]"}`}
          >
            {body(s, "text-[clamp(22px,calc(var(--cw,1200px)*0.0192),38px)]")}
          </div>
        ))}
      </div>
    </dl>
  );
}
