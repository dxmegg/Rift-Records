import type { SVGProps } from "react";
import { useActiveMode } from "../hooks/useActiveMode";
import { useShowAllMode } from "../hooks/useShowAllMode";
import type { DataMode } from "../lib/dataMode";
import { LayersIcon, SparklesIcon } from "./icons";

type ModeIcon = (props: SVGProps<SVGSVGElement>) => React.JSX.Element;

// Mayhem is the primary mode; "All" is the secondary, wider scope.
const MODES: Array<{ id: DataMode; label: string; title: string; Icon: ModeIcon }> = [
  { id: "mayhem", label: "MAYHEM", title: "ARAM Mayhem only", Icon: SparklesIcon },
  { id: "all", label: "ALL", title: "All matches: every saved queue", Icon: LayersIcon },
];

// Global data-scope switch: the whole app reads from whichever mode is lit here.
export function ModePicker() {
  const [mode, setMode] = useActiveMode();
  const [showAll] = useShowAllMode();

  return (
    <div className="flex flex-wrap gap-3">
      {MODES.filter((m) => showAll || m.id === "mayhem").map(({ id, label, title, Icon }) => {
        const active = mode === id;
        return (
          <button
            key={id}
            type="button"
            title={title}
            aria-pressed={active}
            onClick={() => setMode(id)}
            className={`group flex h-[74px] w-[74px] flex-col items-center justify-center gap-1.5 rounded-card border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson ${
              active
                ? "border-white/15 bg-gradient-to-br from-lol-crimson to-[color-mix(in_oklab,var(--theme-crimson)_70%,black)] text-on-accent"
                : "border-lol-border/60 bg-lol-card/50 text-lol-text hover:border-lol-crimson/50 hover:text-lol-text-bright"
            }`}
          >
            <Icon className="h-[22px] w-[22px]" />
            <span className="text-caption font-extrabold leading-none tracking-tight">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
