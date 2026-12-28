import { useState } from "react";
import type { BuildCore, OwnedBuildComparisonFilter } from "../../shared/api";
import { useScopedIpc } from "../hooks/useIpc";
import { formatNumber, formatPatch } from "../lib/format";
import { FilterSelect } from "./FilterSelect";
import { scopeLabel } from "./QueueSelect";
import { Button } from "./ui/button";

type Scope = Omit<OwnedBuildComparisonFilter, "patch" | "cores">;
type ItemOption = { value: number; label: string };
type Selection = [ItemOption | undefined, ItemOption | undefined];

export default function OwnedBuildComparison({ patch, ...scope }: Scope & { patch?: string }) {
  const [pickedPatch, setPickedPatch] = useState<string>();
  const patches = useScopedIpc(
    () =>
      patch
        ? Promise.resolve([])
        : window.api.getPatchComparisonPatches(scope.account, scope.queue),
    [patch, scope.account, scope.queue],
  );
  const selectedPatch = patch ?? pickedPatch;
  const patchOptions = [...(patches.data ?? [])];
  if (pickedPatch && !patchOptions.includes(pickedPatch)) patchOptions.unshift(pickedPatch);

  return (
    <div className="space-y-3 text-body text-lol-text">
      <div className="flex flex-wrap items-center gap-2">
        <span>
          {scopeLabel(scope.queue)}
          {scope.account === "all" ? " · All accounts" : " · Selected account"}
        </span>
        {patch ? (
          <span>· Patch {formatPatch(patch)}</span>
        ) : (
          <FilterSelect
            value={pickedPatch}
            onChange={setPickedPatch}
            placeholder={patches.loading ? "Loading patches…" : "Choose a patch"}
            title="Build comparison patch"
            options={patchOptions.map((value) => ({ value, label: `Patch ${formatPatch(value)}` }))}
            disabled={!patchOptions.length}
          />
        )}
      </div>
      {patches.error ? (
        <Retry message="Patches could not be loaded." onRetry={patches.refetch} />
      ) : !selectedPatch && !patches.loading && !patchOptions.length ? (
        <p>No saved patches for this account and queue.</p>
      ) : null}
      {selectedPatch && (
        <CorePicker
          key={JSON.stringify([scope.championId, selectedPatch])}
          filter={{ ...scope, patch: selectedPatch }}
        />
      )}
    </div>
  );
}

function CorePicker({ filter }: { filter: OwnedBuildComparisonFilter }) {
  const [a, setA] = useState<Selection>([undefined, undefined]);
  const [b, setB] = useState<Selection>([undefined, undefined]);
  const { championId, patch, queue, account, timePeriod, role } = filter;
  const sample = useScopedIpc(
    () => window.api.getOwnedBuildComparison(filter),
    [championId, patch, queue, account, timePeriod, role],
  );
  if (sample.error)
    return <Retry message="Build items could not be loaded." onRetry={sample.refetch} />;
  if (!sample.data) return <p role="status">Loading build items…</p>;

  const { items, scopedGames, eligibleGames } = sample.data;
  const options = new Map(items.map(({ id, name }) => [id, { value: id, label: name }]));
  for (const item of [...a, ...b]) {
    if (item && !options.has(item.value)) options.set(item.value, item);
  }
  const aCore: BuildCore | undefined = a[0] && a[1] ? [a[0].value, a[1].value] : undefined;
  const bCore: BuildCore | undefined = b[0] && b[1] ? [b[0].value, b[1].value] : undefined;
  const same = aCore && bCore && aCore.every((id) => bCore.includes(id));

  return (
    <>
      <p>
        {formatNumber(eligibleGames)} of {formatNumber(scopedGames)}{" "}
        {scopedGames === 1 ? "game" : "games"} with a usable final inventory
      </p>
      {options.size < 3 ? (
        <p>Too few completed items to compare builds in these games.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {(
            [
              ["Build A", a, setA],
              ["Build B", b, setB],
            ] as const
          ).map(([label, pair, setPair]) => (
            <fieldset key={label} className="min-w-0">
              <legend className="mb-1 font-semibold text-lol-text-bright">{label}</legend>
              <div className="flex flex-wrap gap-2">
                {([0, 1] as const).map((slot) => (
                  <FilterSelect
                    key={slot}
                    value={pair[slot]?.value}
                    placeholder={`Item ${slot + 1}`}
                    options={[...options.values()].filter(
                      (item) => item.value !== pair[1 - slot]?.value,
                    )}
                    onChange={(value) => {
                      const item = value === undefined ? undefined : options.get(value);
                      setPair(slot === 0 ? [item, pair[1]] : [pair[0], item]);
                    }}
                    allowClear
                  />
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}
      {same ? <p role="status">Choose two different pairs of completed items.</p> : null}
      {!same && aCore && bCore && <BuildResults filter={filter} cores={[aCore, bCore]} />}
      <p className="text-caption">
        Final inventories reflect game length and item choices. Win rates describe these games.
      </p>
    </>
  );
}

function BuildResults({
  filter,
  cores,
}: {
  filter: OwnedBuildComparisonFilter;
  cores: [BuildCore, BuildCore];
}) {
  const { championId, patch, queue, account, timePeriod, role } = filter;
  const result = useScopedIpc(
    () => window.api.getOwnedBuildComparison({ ...filter, cores }),
    [championId, patch, queue, account, timePeriod, role, ...cores.flat()],
  );
  if (result.error)
    return <Retry message="Build comparison could not be loaded." onRetry={result.refetch} />;
  if (!result.data) return <p role="status">Comparing builds…</p>;
  const { onlyA, onlyB, both } = result.data.groups;

  return (
    <dl className="grid gap-2 sm:grid-cols-3">
      {(
        [
          ["Build A only", onlyA],
          ["Build B only", onlyB],
          ["Both builds", both],
        ] as const
      ).map(([label, { games, wins }]) => (
        <div key={label} className="rounded-item border border-lol-border p-3">
          <dt className="font-semibold text-lol-text-bright">{label}</dt>
          <dd>
            {formatNumber(games)} {games === 1 ? "game" : "games"}
            {label !== "Both builds" && ` · ${formatNumber(wins)} ${wins === 1 ? "win" : "wins"}`}
          </dd>
          {label !== "Both builds" && (
            <dd>{games ? `${((wins / games) * 100).toFixed(1)}% win rate` : "—"}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}

function Retry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="status">{message}</p>
      <Button type="button" size="sm" variant="outline" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
