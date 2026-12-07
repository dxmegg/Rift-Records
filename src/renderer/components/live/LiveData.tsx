import { useMemo, useState } from "react";
import type { LiveFull } from "../../../shared/api";
import { FilterChip } from "../FilterChip";
import { Panel } from "../Panel";
import { Button } from "../ui/button";

const SECTIONS = [
  ["All", ""],
  ["Game", "gameData"],
  ["Active player", "activePlayer"],
  ["Players", "allPlayers"],
  ["Events", "events"],
  ["Other fields", "other"],
] as const;
const KNOWN_SECTIONS = new Set<string>(SECTIONS.slice(1, -1).map(([, key]) => key));

export function LiveData({
  snapshot,
  active,
  demo,
}: {
  snapshot: LiveFull;
  active: boolean;
  demo: boolean;
}) {
  const [held, setHeld] = useState<LiveFull | null>(null);
  const [section, setSection] = useState("");
  const [feedback, setFeedback] = useState("");
  const current = held ?? snapshot;
  const json = useMemo(() => {
    if (!active) return "";
    const raw = current.raw;
    if (!section) return JSON.stringify(raw, null, 2);
    if (!raw || typeof raw !== "object") return "";
    const fields = Object.fromEntries(Object.entries(raw));
    const value =
      section === "other"
        ? Object.fromEntries(Object.entries(fields).filter(([key]) => !KNOWN_SECTIONS.has(key)))
        : fields[section];
    return value === undefined ? "" : JSON.stringify(value, null, 2);
  }, [active, current, section]);

  const copy = async () => {
    try {
      await window.api.copyText(JSON.stringify(current.raw, null, 2));
      setFeedback("Sample copied.");
    } catch {
      setFeedback("Copy failed. You can still select the JSON or save it.");
    }
  };
  const save = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(current.raw, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `live-game-${new Date(current.fetchedAt).toISOString().replace(/[:.]/g, "-")}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Panel variant="tile" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-section font-semibold text-lol-text-bright">
            Raw API payload
          </h2>
          <p className="mt-1 text-body text-lol-text">
            {demo ? "Synthetic sample" : "Live Client Data API"} ·{" "}
            <code className="wrap-anywhere">/liveclientdata/allgamedata</code>
            {" · "}
            <time className="font-mono" dateTime={new Date(current.fetchedAt).toISOString()}>
              {new Date(current.fetchedAt).toLocaleTimeString()}
            </time>
            {held && " · Held sample"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            aria-pressed={held !== null}
            onClick={() => {
              setHeld(held ? null : snapshot);
              setFeedback("");
            }}
          >
            {held ? "Follow updates" : "Hold sample"}
          </Button>
          <Button size="sm" variant="outline" onClick={copy}>
            Copy full sample
          </Button>
          <Button size="sm" variant="outline" onClick={save}>
            Save .json
          </Button>
        </div>
      </div>
      <div
        className="flex flex-wrap gap-2 border-y border-lol-border py-3"
        role="group"
        aria-label="Payload sections"
      >
        {SECTIONS.map(([label, key]) => (
          <FilterChip
            key={key}
            active={section === key}
            onClick={() => setSection(key)}
            className="min-h-9 px-3"
          >
            {label}
          </FilterChip>
        ))}
      </div>
      {json ? (
        <pre
          tabIndex={0}
          aria-label="Sample JSON"
          className="scroll-themed max-h-[min(60vh,640px)] overflow-auto rounded-tile border border-lol-border bg-card-active p-4 font-mono text-body whitespace-pre-wrap wrap-anywhere text-lol-text-bright focus-visible:outline-2 focus-visible:outline-ring"
        >
          {json}
        </pre>
      ) : (
        <p className="text-body text-lol-text">This section was not reported.</p>
      )}
      {feedback && (
        <p className="text-body text-lol-text" role="status">
          {feedback}
        </p>
      )}
    </Panel>
  );
}
