import type { ReactNode } from "react";

// Heading row of a Your Profile panel
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
      <h2 className="flex items-center gap-2 text-section font-semibold tracking-[-0.03em] text-lol-text-bright">
        {children}
      </h2>
      {aside}
    </div>
  );
}
