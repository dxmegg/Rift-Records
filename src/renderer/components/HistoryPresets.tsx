import { useState, type FormEvent } from "react";
import {
  HISTORY_PRESET_LIMIT,
  HISTORY_PRESET_NAME_LIMIT,
  HISTORY_PRESETS_KEY,
  parseHistoryPresets,
  type HistoryPreset,
  type HistoryPresetFilters,
} from "../lib/historyPresets";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

export function HistoryPresets({
  current,
  onApply,
}: {
  current: HistoryPresetFilters;
  onApply: (filters: HistoryPresetFilters) => void;
}) {
  const [views, setViews] = useState(() => {
    try {
      return parseHistoryPresets(localStorage.getItem(HISTORY_PRESETS_KEY));
    } catch {
      return null;
    }
  });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<string>();
  const [deleting, setDeleting] = useState<string>();
  const [error, setError] = useState("");

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) setDeleting(undefined);
  };

  const store = (next: HistoryPreset[]) => {
    try {
      localStorage.setItem(HISTORY_PRESETS_KEY, JSON.stringify({ version: 1, views: next }));
      setViews(next);
      setError("");
      return true;
    } catch {
      setError("Could not save your history views.");
      return false;
    }
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    const title = name.trim();
    if (!title || !views) return;
    if (!renaming && views.length >= HISTORY_PRESET_LIMIT) {
      setError(`Remove a view before saving more than ${HISTORY_PRESET_LIMIT}.`);
      return;
    }
    if (
      views.some((view) => view.id !== renaming && view.name.toLowerCase() === title.toLowerCase())
    ) {
      setError("A view already uses that name.");
      return;
    }
    const next = renaming
      ? views.map((view) => (view.id === renaming ? { ...view, name: title } : view))
      : [...views, { id: crypto.randomUUID(), name: title, filters: current }];
    if (store(next)) {
      setName("");
      setRenaming(undefined);
    }
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          Saved views
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
        {views === null ? (
          <p role="status">Saved views are unavailable in this version or profile.</p>
        ) : (
          <form className="grid gap-2" onSubmit={submit}>
            <label className="grid gap-1">
              {renaming ? "Rename view" : "Save current view"}
              <input
                className="rounded-item border border-line bg-lol-card px-2 py-1"
                maxLength={HISTORY_PRESET_NAME_LIMIT}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <div className="flex justify-end gap-2">
              {renaming && (
                <Button
                  size="sm"
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setRenaming(undefined);
                    setName("");
                    setError("");
                  }}
                >
                  Cancel
                </Button>
              )}
              <Button size="sm" type="submit" disabled={!name.trim()}>
                {renaming ? "Rename" : "Save view"}
              </Button>
            </div>
          </form>
        )}
        {error && (
          <p role="alert" className="text-caption text-lol-loss-text">
            {error}
          </p>
        )}
        {!!views?.length && (
          <ul className="mt-3 max-h-[50dvh] space-y-1 overflow-y-auto border-t border-line pt-2">
            {views.map((view) => (
              <li key={view.id} className="flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-w-0 flex-1 justify-start"
                  onClick={() => {
                    onApply(view.filters);
                    changeOpen(false);
                  }}
                >
                  <span className="truncate" title={view.name}>
                    {view.name}
                  </span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={`Rename ${view.name}`}
                  onClick={() => {
                    setRenaming(view.id);
                    setName(view.name);
                    setDeleting(undefined);
                    setError("");
                  }}
                >
                  Rename
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={
                    deleting === view.id
                      ? `Confirm deletion of ${view.name}`
                      : `Delete ${view.name}`
                  }
                  onClick={() => {
                    if (deleting !== view.id) {
                      setDeleting(view.id);
                      return;
                    }
                    if (store(views.filter((entry) => entry.id !== view.id))) {
                      setDeleting(undefined);
                      if (renaming === view.id) {
                        setRenaming(undefined);
                        setName("");
                      }
                    }
                  }}
                >
                  {deleting === view.id ? "Confirm" : "Delete"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
