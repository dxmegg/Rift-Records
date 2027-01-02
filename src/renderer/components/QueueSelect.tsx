import { useState, useEffect } from "react";
import {
  HIDDEN_QUEUE_IDS,
  isArenaQueue,
  QUEUE_GROUP_ARENA,
  QUEUE_LABELS,
  QUEUE_SCOPE_NORMAL,
} from "../../shared/queues";
import { FilterSelect } from "./FilterSelect";
import { ReadError } from "./ReadError";
import { useActiveMode } from "../hooks/useActiveMode";
import { MODE_IDS, MODES } from "../lib/dataMode";
import { useHistoryScopeQueue } from "../lib/historyScope";

export function queueLabel(queueId: number): string {
  if (isArenaQueue(queueId)) return "Arena";
  return QUEUE_LABELS[queueId] ?? `Queue ${queueId}`;
}

// A queue id, or the QUEUE_SCOPE_* of a mode for all its queues together
export function scopeLabel(queue: number): string {
  if (queue === QUEUE_SCOPE_NORMAL) return "Normal";
  const mode = MODE_IDS.find((id) => MODES[id].queue === queue);
  return mode ? MODES[mode].label : queueLabel(queue);
}

export default function QueueSelect({
  value,
  onChange,
  filter,
  className,
  variant,
  showSelected = false,
}: {
  value: number | undefined;
  onChange: (queue: number | undefined) => void;
  filter?: (queueId: number) => boolean;
  className?: string;
  variant?: "default" | "segmented";
  showSelected?: boolean;
}) {
  const [queues, setQueues] = useState<number[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const scopedQueue = useHistoryScopeQueue();
  const [mode] = useActiveMode();
  const visibleQueues = queues.filter(
    (queueId) => !HIDDEN_QUEUE_IDS.includes(queueId) && (!filter || filter(queueId)),
  );

  useEffect(() => {
    const fetchQueues = () =>
      window.api
        .getMatchFilterOptions({ queue: scopedQueue })
        .then((o) => {
          setQueues(o.queues);
          setFailed(false);
        })
        .catch((err: unknown) => {
          console.error("Could not load the queue filter:", err);
          setFailed(true);
        });
    fetchQueues();
    const unsub = window.api.onGamesUpdated(fetchQueues);
    return unsub;
  }, [scopedQueue, attempt]);

  // Clear the selection if new data leaves it without any matching games
  useEffect(() => {
    if (
      !showSelected &&
      value !== undefined &&
      visibleQueues.length > 0 &&
      !visibleQueues.includes(value)
    ) {
      onChange(undefined);
    }
  }, [visibleQueues, value, onChange, showSelected]);

  // Every mode but All pins the queue globally, so a queue picker would only mislead.
  const options =
    showSelected && value !== undefined && !visibleQueues.includes(value)
      ? [value, ...visibleQueues]
      : visibleQueues;
  if (mode === "all" && failed) {
    return (
      <ReadError text="Could not load the queue filter." onRetry={() => setAttempt(attempt + 1)} />
    );
  }
  if (mode !== "all" || (options.length < 2 && !(showSelected && value !== undefined))) return null;

  return (
    <FilterSelect
      value={value}
      onChange={(v) => onChange(v)}
      placeholder="All queues"
      title="Queue"
      className={className}
      variant={variant}
      options={options.map((q) => ({
        value: q,
        label: q === QUEUE_GROUP_ARENA ? "Arena" : queueLabel(q),
      }))}
    />
  );
}
