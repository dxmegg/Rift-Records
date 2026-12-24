import { memo, useState } from "react";
import type { LogLevel } from "../../../shared/data-download";
import { filterLogs, type JobLogEntry } from "../../../shared/jobs";
import { redact } from "../../../shared/log-format";
import { EmptyState } from "../EmptyState";
import { FilterChip } from "../FilterChip";
import { Panel } from "../Panel";
import { Button, INPUT_CLASS } from "../settings/parts";

const LEVELS: Array<{ id: LogLevel | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "info", label: "Info" },
  { id: "warn", label: "Warn" },
  { id: "error", label: "Error" },
];

const LEVEL_CLASS: Record<LogLevel, string> = {
  info: "text-lol-text",
  warn: "text-warning",
  error: "text-lol-loss-text",
};

const clock = (at: number) => new Date(at).toLocaleTimeString();

// The jobs' log, newest first; with jobId only that job's lines. Up to 1,000 of them, so the clock
// ticking on the page must not draw them again.
export const JobLogView = memo(function JobLogView({
  logs,
  jobId,
}: {
  logs: JobLogEntry[];
  jobId?: string;
}) {
  const [level, setLevel] = useState<LogLevel | "all">("all");
  const [text, setText] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const own = jobId === undefined ? logs : logs.filter((line) => line.jobId === jobId);
  const shown = filterLogs(own, { level, text });

  const copy = async () => {
    // Stripped of tokens and player ids as in the log files, since a copy is for sharing
    const lines = shown.map(
      (line) =>
        `${new Date(line.at).toISOString()} ${line.level.toUpperCase()} ${redact(line.text)}`,
    );
    try {
      await window.api.copyText(lines.join("\n"));
      setCopied("Copied.");
    } catch (err: unknown) {
      setCopied(`Could not copy: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <Panel className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-title font-bold text-lol-text-bright">Log</h2>
        <div className="flex items-center gap-2">
          {copied && <span className="text-caption text-lol-text">{copied}</span>}
          <Button variant="subtle" disabled={shown.length === 0} onClick={() => void copy()}>
            Copy
          </Button>
          <Button variant="subtle" onClick={() => void window.api.openLogsFolder()}>
            Open logs folder
          </Button>
        </div>
      </div>
      <div data-surface="operate" className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5">
          {LEVELS.map(({ id, label }) => (
            <FilterChip key={id} active={level === id} onClick={() => setLevel(id)}>
              {label}
            </FilterChip>
          ))}
        </div>
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Search the log"
          aria-label="Search the log"
          className={`${INPUT_CLASS} min-w-0 flex-1`}
        />
      </div>
      {own.length === 0 ? (
        <EmptyState text="Nothing logged yet in this session." />
      ) : shown.length === 0 ? (
        <EmptyState text="No line matches the filter." />
      ) : (
        <div className="max-h-[300px] overflow-auto font-mono text-caption">
          {[...shown].reverse().map((line) => (
            <div key={line.seq} className="flex gap-3 py-0.5">
              <span className="shrink-0 text-lol-text">{clock(line.at)}</span>
              <span className={`w-12 shrink-0 uppercase ${LEVEL_CLASS[line.level]}`}>
                {line.level}
              </span>
              <span className="min-w-0 break-words text-lol-text-bright">{line.text}</span>
            </div>
          ))}
        </div>
      )}
      <p className="text-caption text-lol-text">
        Also written to the logs folder, without tokens or player ids.
      </p>
    </Panel>
  );
});
