import { useState } from "react";
import {
  MAX_STEPS,
  MODE_LABELS,
  SOURCE_LABELS,
  type DownloadStep,
} from "../../../shared/data-download";
import { Button } from "../../components/settings/parts";

// Why the step picked above cannot join the list, or null when it can
function addStepError(steps: DownloadStep[], next: DownloadStep): string | null {
  if (steps.length >= MAX_STEPS) return `At most ${MAX_STEPS} steps.`;
  if (next.mode === "new" && steps.length > 0) return "New games can only be the first step.";
  return null;
}

// The steps a Start runs one after another. Smart fill shows its own list, read only.
export function DownloadSteps({
  steps,
  smartSteps,
  next,
  disabled,
  onChange,
}: {
  steps: DownloadStep[];
  // Smart fill's ready list, or null when a source is picked
  smartSteps: DownloadStep[] | null;
  next: DownloadStep;
  disabled: boolean;
  onChange: (steps: DownloadStep[]) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const shown = smartSteps ?? steps;
  const add = () => {
    const problem = addStepError(steps, next);
    setError(problem);
    if (!problem) onChange([...steps, next]);
  };
  return (
    <div className="space-y-2">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-lol-text">Steps</div>
      {shown.length === 0 ? (
        <p className="text-[12.5px] text-lol-text">
          No steps: Start runs the source and mode above.
        </p>
      ) : (
        <ol className="space-y-1 text-[12.5px] text-lol-text-bright">
          {shown.map((step, index) => (
            <li key={index} className="flex min-w-0 items-center gap-3">
              <span className="min-w-0 truncate">
                {index + 1}. {SOURCE_LABELS[step.source]} · {MODE_LABELS[step.mode]}
              </span>
              {!smartSteps && (
                <button
                  type="button"
                  disabled={disabled}
                  className="shrink-0 text-[11.5px] text-lol-text hover:text-lol-loss disabled:opacity-40"
                  title="Take this step off the list"
                  onClick={() => {
                    setError(null);
                    onChange(steps.filter((_, i) => i !== index));
                  }}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
      {smartSteps ? (
        <p className="text-[11.5px] text-lol-text">
          Smart fill runs these steps; pick a source to make your own list.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="subtle"
            className="h-7"
            disabled={disabled || steps.length >= MAX_STEPS}
            title={`Add ${SOURCE_LABELS[next.source]} · ${MODE_LABELS[next.mode]} as the next step`}
            onClick={add}
          >
            Add step
          </Button>
          <Button
            variant="subtle"
            className="h-7"
            disabled={disabled || steps.length === 0}
            title="Empty the list"
            onClick={() => {
              setError(null);
              onChange([]);
            }}
          >
            Clear
          </Button>
          {steps.length >= MAX_STEPS && (
            <span className="text-[11.5px] text-lol-text">At most {MAX_STEPS} steps.</span>
          )}
          {error && steps.length < MAX_STEPS && (
            <span className="text-[11.5px] text-lol-loss">{error}</span>
          )}
        </div>
      )}
    </div>
  );
}
