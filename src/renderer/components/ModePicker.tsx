import { useActiveMode } from "../hooks/useActiveMode";
import { useShowAllMode } from "../hooks/useShowAllMode";
import { MODE_IDS, MODES } from "../lib/dataMode";
import { LayersIcon, SparklesIcon } from "./icons";

// Global data-scope switch: the whole app reads from whichever mode is lit here.
export function ModePicker() {
  const [mode, setMode] = useActiveMode();
  const [showAll] = useShowAllMode();

  return (
    <div className="flex flex-wrap gap-3">
      {MODE_IDS.filter((id) => showAll || id !== "all").map((id) => {
        const active = mode === id;
        const Icon = id === "all" ? LayersIcon : SparklesIcon;
        return (
          <button
            key={id}
            type="button"
            title={MODES[id].description}
            aria-pressed={active}
            onClick={() => setMode(id)}
            className={`group flex h-9 px-4 items-center justify-center gap-1.5 rounded-item border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson ${
              active
                ? "border-transparent bg-button text-on-button"
                : "border-lol-border/60 bg-lol-card/50 text-lol-text hover:border-lol-crimson/50 hover:text-lol-text-bright"
            }`}
          >
            <Icon className="size-4" />
            <span className="text-caption font-extrabold leading-none tracking-tight">
              {MODES[id].label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
