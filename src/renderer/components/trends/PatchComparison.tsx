import { useEffect } from "react";
import { isStoredPatch } from "../../../shared/version";
import { getChampionDataVersion } from "../../hooks/useChampions";
import { useScopedIpc } from "../../hooks/useIpc";
import { useViewState } from "../../hooks/useViewState";
import { formatPatch } from "../../lib/format";
import { ChampionCombobox } from "../ChampionCombobox";
import { FilterSelect } from "../MatchFilters";
import { Button } from "../ui/button";
import { TrendsState } from "./shared";
import { ComparisonStats, ComparisonWinRateChange } from "./ComparisonStats";

const newestFirst = (a: string, b: string) => b.localeCompare(a, undefined, { numeric: true });

export function PatchComparison({
  account,
  queue,
}: {
  account: string;
  queue: number | undefined;
}) {
  const [savedBefore, setBefore] = useViewState<string | undefined>("trends.patchA", undefined);
  const [savedAfter, setAfter] = useViewState<string | undefined>("trends.patchB", undefined);
  const [championId, setChampion] = useViewState<number | undefined>(
    "trends.patchChampion",
    undefined,
  );
  const options = useScopedIpc(
    () => window.api.getPatchComparisonPatches(account, queue),
    [account, queue],
    true,
    { resource: "trends-patch-options", keepPreviousData: false },
  );
  const { data: championVersion } = useScopedIpc(getChampionDataVersion, [], false, {
    resource: "trends-patch-champion-version",
  });
  const appPatch = championVersion?.split(".").slice(0, 2).join(".");
  const currentPatch = isStoredPatch(appPatch) ? appPatch : undefined;
  const patches = options.data ?? [];
  const defaults =
    options.data && patches.length < 2 && currentPatch && !patches.includes(currentPatch)
      ? [...patches, currentPatch].sort(newestFirst)
      : patches;
  const after = isStoredPatch(savedAfter)
    ? savedAfter
    : defaults.find((patch) => patch !== savedBefore);
  const before =
    isStoredPatch(savedBefore) && savedBefore !== after
      ? savedBefore
      : defaults.find((patch) => patch !== after);
  useEffect(() => {
    // Keep the same pair when one side becomes empty in a different mode or account.
    if (!before || !after) return;
    if (savedBefore !== before) setBefore(before);
    if (savedAfter !== after) setAfter(after);
  }, [before, after, savedBefore, savedAfter, setBefore, setAfter]);
  const comparison = useScopedIpc(
    () =>
      before && after
        ? window.api.getPatchComparison({ patches: [before, after], queue, account, championId })
        : Promise.resolve(null),
    [before, after, queue, account, championId],
    !!before && !!after,
    { resource: "trends-patch-comparison", keepPreviousData: false },
  );
  const patchOptions = [...new Set([...patches, before, after, currentPatch].filter(isStoredPatch))]
    .sort(newestFirst)
    .map((value) => ({ value, label: `Patch ${formatPatch(value)}` }));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3 rounded-panel bg-lol-card p-3">
        <div className="grid gap-1" role="group" aria-label="Patch A">
          <span className="text-caption text-lol-text">Patch A</span>
          <FilterSelect
            title="Patch A"
            placeholder="Choose patch A"
            value={before}
            options={patchOptions}
            onChange={(value) => {
              if (value && value === after) setAfter(before);
              setBefore(value);
            }}
          />
        </div>
        <div className="grid gap-1" role="group" aria-label="Patch B">
          <span className="text-caption text-lol-text">Patch B</span>
          <FilterSelect
            title="Patch B"
            placeholder="Choose patch B"
            value={after}
            options={patchOptions}
            onChange={(value) => {
              if (value && value === before) setBefore(after);
              setAfter(value);
            }}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={!before || !after}
          onClick={() => {
            setBefore(after);
            setAfter(before);
          }}
        >
          Swap patches
        </Button>
        <div className="grid gap-1">
          <span className="text-caption text-lol-text">Champion</span>
          <ChampionCombobox
            value={championId ?? null}
            onChange={(value) => setChampion(value ?? undefined)}
            placeholder="All champions"
            showControls
          />
        </div>
      </div>
      {before && after && options.error && (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => void options.refetch()}
        >
          Retry loading patch choices
        </Button>
      )}
      {!before || !after ? (
        <TrendsState
          text={
            options.error
              ? "Could not load patch options."
              : options.loading
                ? "Loading available patches…"
                : "Two patches are needed to compare."
          }
          error={options.error}
          onRetry={options.refetch}
        />
      ) : comparison.error ? (
        <TrendsState
          text="Could not compare patches."
          error={comparison.error}
          onRetry={comparison.refetch}
        />
      ) : comparison.data ? (
        <>
          <ComparisonWinRateChange rows={comparison.data} />
          <div className="grid gap-3 md:grid-cols-2">
            {comparison.data.map((row, i) => (
              <ComparisonStats
                key={row.patch}
                row={row}
                title={`Patch ${i === 0 ? "A" : "B"} · ${formatPatch(row.patch)}`}
                note={row.patch === currentPatch ? "Current in app data" : undefined}
                empty="No games match these filters on this patch."
              />
            ))}
          </div>
        </>
      ) : (
        <TrendsState text="Comparing patches…" />
      )}
    </div>
  );
}
