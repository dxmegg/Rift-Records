import { useEffect, useMemo, useState } from "react";
import { NO_TARGETS, targetsFilter, type TargetsInput } from "../../../shared/data-download";
import { DatePicker } from "../../components/DatePicker";
import { Hint } from "../../components/Hint";
import { FilterSelect } from "../../components/FilterSelect";
import { queueLabel } from "../../components/QueueSelect";
import { Button, INPUT_CLASS } from "../../components/settings/parts";

const LABEL = "text-label font-semibold uppercase tracking-wider text-lol-text";

export function DownloadTargets({
  value,
  onChange,
  disabled,
  idsOnly,
}: {
  value: TargetsInput;
  onChange: (next: TargetsInput) => void;
  disabled: boolean;
  idsOnly: boolean;
}) {
  // Every stored queue, whatever the mode: the downloader is not limited to the active mode
  const [queues, setQueues] = useState<number[]>([]);
  const [queuesFailed, setQueuesFailed] = useState(false);
  useEffect(() => {
    void window.api
      .getStoredQueues()
      .then(setQueues)
      .catch((err: unknown) => {
        console.error("Failed to load stored queues:", err);
        setQueuesFailed(true);
      });
  }, []);
  const queueOptions = useMemo(
    () => queues.map((id) => ({ value: id, label: queueLabel(id) })),
    [queues],
  );
  const { filter, invalid, error } = targetsFilter(value, idsOnly);
  const idCount = filter?.gameIds?.length ?? 0;
  const set = (patch: Partial<TargetsInput>) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className={LABEL}>Targets</div>
        <Button
          variant="subtle"
          className="h-7"
          disabled={disabled}
          onClick={() => onChange(NO_TARGETS)}
        >
          Clear targets
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <label className="block min-w-0 space-y-1.5">
          <span className={LABEL}>Game IDs</span>
          <textarea
            value={value.ids}
            disabled={disabled}
            onChange={(event) => set({ ids: event.target.value })}
            placeholder="Paste ids: 1234567890 or EUN1_1234567890, any separator"
            rows={3}
            className={`${INPUT_CLASS} block h-auto w-full resize-y py-2 font-mono text-body`}
          />
          <span className="flex min-w-0 gap-2 text-caption">
            <span className="shrink-0 text-lol-text">
              {idCount} {idCount === 1 ? "id" : "ids"}
            </span>
            {invalid.length > 0 && (
              <Hint text={invalid.join(" ")}>
                <span className="min-w-0 truncate text-lol-loss-text">
                  Not an id: {invalid.join(", ")}
                </span>
              </Hint>
            )}
          </span>
        </label>
        <div className="flex flex-wrap content-start gap-3">
          <div className="space-y-1.5">
            <span className={`block ${LABEL}`}>From</span>
            <DatePicker
              value={value.from}
              disabled={disabled || idsOnly}
              onChange={(from) => set({ from })}
            />
          </div>
          <div className="space-y-1.5">
            <span className={`block ${LABEL}`}>To</span>
            <DatePicker
              value={value.to}
              disabled={disabled || idsOnly}
              onChange={(to) => set({ to })}
            />
          </div>
          <label className="space-y-1.5">
            <span className={`block ${LABEL}`}>Patch</span>
            <input
              value={value.patch}
              disabled={disabled || idsOnly}
              onChange={(event) => set({ patch: event.target.value })}
              placeholder="e.g. 26.23"
              className={`${INPUT_CLASS} w-24 placeholder:text-fg-subtle disabled:opacity-40`}
            />
          </label>
          <div className="space-y-1.5">
            <span className={`block ${LABEL}`}>Queue</span>
            <FilterSelect
              value={value.queueId}
              onChange={(queueId) => set({ queueId })}
              options={queueOptions}
              placeholder="All queues"
              disabled={disabled || idsOnly}
              allowClear
            />
          </div>
          {idsOnly && (
            <p className="basis-full text-caption text-lol-text">
              New games are known only by id: dates, patch and queue do not apply.
            </p>
          )}
        </div>
      </div>
      {queuesFailed && (
        <p className="text-body text-lol-loss-text">Could not load the queue list.</p>
      )}
      {error && <p className="text-body text-lol-loss-text">{error}</p>}
    </div>
  );
}
