import { useEffect, useMemo, useState } from "react";
import {
  NO_TARGETS,
  parseGameIds,
  targetsFilter,
  type TargetsInput,
} from "../../../shared/data-download";
import { FilterSelect } from "../../components/FilterSelect";
import { queueLabel } from "../../components/QueueSelect";
import { Button, INPUT_CLASS } from "../../components/settings/parts";

const LABEL = "text-[11px] font-semibold uppercase tracking-wider text-lol-text";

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
  useEffect(() => {
    void window.api
      .getStoredQueues()
      .then(setQueues)
      .catch((err: unknown) => console.error("Failed to load stored queues:", err));
  }, []);
  const queueOptions = useMemo(
    () => queues.map((id) => ({ value: id, label: queueLabel(id) })),
    [queues],
  );
  const { ids, invalid } = parseGameIds(value.ids);
  const { error } = targetsFilter(value, idsOnly);
  const set = (patch: Partial<TargetsInput>) => onChange({ ...value, ...patch });
  const narrowHint = idsOnly ? "New games are known only by id" : undefined;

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
            placeholder="Paste ids: 4030158133 or EUN1_4030158133, any separator"
            rows={3}
            className={`${INPUT_CLASS} block h-auto w-full resize-y py-2 font-mono text-[12.5px]`}
          />
          <span className="flex min-w-0 gap-2 text-[11.5px]">
            <span className="shrink-0 text-lol-text">
              {ids.length} {ids.length === 1 ? "id" : "ids"}
            </span>
            {invalid.length > 0 && (
              <span className="min-w-0 truncate text-lol-loss" title={invalid.join(" ")}>
                Not an id: {invalid.join(", ")}
              </span>
            )}
          </span>
        </label>
        <div className="flex flex-wrap content-start gap-3" title={narrowHint}>
          <label className="space-y-1.5">
            <span className={`block ${LABEL}`}>From</span>
            <input
              type="date"
              value={value.from}
              disabled={disabled || idsOnly}
              onChange={(event) => set({ from: event.target.value })}
              className={`${INPUT_CLASS} [color-scheme:dark] disabled:opacity-40`}
            />
          </label>
          <label className="space-y-1.5">
            <span className={`block ${LABEL}`}>To</span>
            <input
              type="date"
              value={value.to}
              disabled={disabled || idsOnly}
              onChange={(event) => set({ to: event.target.value })}
              className={`${INPUT_CLASS} [color-scheme:dark] disabled:opacity-40`}
            />
          </label>
          <label className="space-y-1.5">
            <span className={`block ${LABEL}`}>Patch</span>
            <input
              value={value.patch}
              disabled={disabled || idsOnly}
              onChange={(event) => set({ patch: event.target.value })}
              placeholder="16.23"
              className={`${INPUT_CLASS} w-24 disabled:opacity-40`}
            />
          </label>
          <div className="space-y-1.5">
            <span className={`block ${LABEL}`}>Queue</span>
            <FilterSelect
              value={value.queueId}
              onChange={(queueId) => set({ queueId })}
              options={queueOptions}
              placeholder="All queues"
              title="Queue"
              disabled={disabled || idsOnly}
              allowClear
            />
          </div>
          {idsOnly && (
            <p className="basis-full text-[11.5px] text-lol-text">
              New games are known only by id: dates, patch and queue do not apply.
            </p>
          )}
        </div>
      </div>
      {error && <p className="text-[12.5px] text-lol-loss">{error}</p>}
    </div>
  );
}
