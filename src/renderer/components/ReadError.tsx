import { FilterChip } from "./FilterChip";

// A read that failed, with a way to try it again
export function ReadError({ text, onRetry }: { text: string; onRetry?: () => unknown }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 text-body text-lol-loss-text wrap-anywhere"
    >
      {text}
      {onRetry && <FilterChip onClick={() => void onRetry()}>Retry</FilterChip>}
    </div>
  );
}
