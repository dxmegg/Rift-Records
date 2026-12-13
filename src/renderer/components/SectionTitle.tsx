import type { ReactNode } from "react";

// Heading row of a Your Profile panel
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
      <h2 className="flex items-center gap-2 font-display text-caption font-bold uppercase tracking-widest text-lol-crimson-bright">
        {children}
      </h2>
      {aside}
    </div>
  );
}
