import { useEffect, useMemo, useRef, useState } from "react";
import ChampionIcon from "./ChampionIcon";
import { XIcon } from "./icons";
import { useHoverTips } from "./HoverTips";
import { MODE_CHAMPION_OFFSET } from "../../shared/static-data";
import { getChampionName, useChampionData } from "../hooks/useChampions";

interface ChampionComboboxProps {
  value: number | null;
  onChange: (championId: number | null) => void;
  onQueryChange?: (query: string) => void;
  // A remembered search text to start from
  initialQuery?: string;
  placeholder?: string;
  // A clear button and a chevron, so the field reads as a dropdown that can also be typed into
  showControls?: boolean;
}

// Every champion by name, one entry each: the mode copies share the champion's name
export function useAllChampions() {
  const champData = useChampionData();
  return useMemo(
    () =>
      Object.entries(champData)
        .map(([id, c]) => ({ id: Number(id), name: c.name }))
        .filter((c) => c.id < MODE_CHAMPION_OFFSET)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [champData],
  );
}

export function ChampionCombobox({
  value,
  onChange,
  onQueryChange,
  initialQuery = "",
  placeholder = "Search champion",
  showControls = false,
}: ChampionComboboxProps) {
  const tips = useHoverTips();
  const champData = useChampionData();
  const [query, setQuery] = useState(initialQuery);
  const previousValue = useRef(value);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const allChampions = useAllChampions();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allChampions;
    return allChampions.filter((c) => c.name.toLowerCase().includes(q));
  }, [allChampions, query]);

  useEffect(() => {
    if (value != null) setQuery(getChampionName(champData, value));
    else if (previousValue.current != null) {
      setQuery("");
      onQueryChange?.("");
    }
    previousValue.current = value;
  }, [value, champData, onQueryChange]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const commit = (id: number | null) => {
    onChange(id);
    setOpen(false);
    inputRef.current?.blur();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setHighlight((h) => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const pick = filtered[highlight];
      if (pick) commit(pick.id);
    } else if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    } else if (e.key === "Backspace" && query.length === 0 && value != null) {
      commit(null);
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          onQueryChange?.(e.target.value);
          setOpen(true);
          setHighlight(0);
          if (e.target.value === "") onChange(null);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className={`w-56 rounded-tile border border-lol-border bg-lol-card py-2 pl-3 text-body text-lol-text-bright outline-none transition-colors placeholder:text-fg-subtle focus:border-lol-crimson/60 ${showControls ? "pr-14" : "pr-3"}`}
      />
      {showControls && (
        <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
          {(value != null || query !== "") && (
            <button
              type="button"
              aria-label="Clear champion"
              title={tips ? "Clear champion" : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setQuery("");
                onQueryChange?.("");
                onChange(null);
              }}
              className="grid size-6 place-items-center rounded-tile text-lol-text hover:bg-white/[0.06] hover:text-lol-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson"
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Show champions"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => (open ? setOpen(false) : (inputRef.current?.focus(), setOpen(true)))}
            className="grid size-6 place-items-center rounded-tile text-lol-text hover:text-lol-text-bright"
          >
            <svg
              viewBox="0 0 24 24"
              className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        </div>
      )}
      {open && filtered.length > 0 && (
        <ul
          role="listbox"
          className="rr-menu rr-menu-in scroll-themed absolute left-0 top-full z-40 mt-2 flex max-h-80 w-72 flex-col gap-0.5 overflow-y-auto p-1.5"
        >
          {filtered.map((c, i) => (
            <li
              key={c.id}
              role="option"
              aria-selected={i === highlight}
              onMouseEnter={() => setHighlight(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                commit(c.id);
              }}
              className={`flex shrink-0 cursor-pointer items-center gap-3 px-2 py-1.5 text-body ${
                i === highlight ? "font-medium" : "text-lol-text"
              }`}
            >
              <ChampionIcon championId={c.id} size={30} className="rounded-tile" />
              <span className="truncate">{c.name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
