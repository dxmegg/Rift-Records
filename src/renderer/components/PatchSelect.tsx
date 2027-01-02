import { useEffect } from "react";
import { formatPatch } from "../lib/format";
import { FilterSelect } from "./FilterSelect";
import { useIpc } from "../hooks/useIpc";

const NO_PATCHES: string[] = [];

// Patches with saved games, newest first
export function usePatches(): string[] {
  const { data } = useIpc(
    async () => {
      const { patches } = await window.api.getMatchFilterOptions();
      return [...patches]
        .sort((a, b) => {
          const [aMajor, aMinor] = a.split(".").map(Number);
          const [bMajor, bMinor] = b.split(".").map(Number);
          return bMajor - aMajor || bMinor - aMinor;
        })
        .slice(0, 15);
    },
    [],
    true,
    { resource: "patches" },
  );
  return data ?? NO_PATCHES;
}

export default function PatchSelect({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (patch: string | undefined) => void;
}) {
  const patches = usePatches();

  // Clear the selection if new data leaves it without any matching games
  useEffect(() => {
    if (value !== undefined && patches.length > 0 && !patches.includes(value)) {
      onChange(undefined);
    }
  }, [patches, value, onChange]);

  return (
    <div className="[&_button]:h-10 [&_button]:px-4 [&_button]:font-semibold">
      <FilterSelect
        value={value}
        onChange={(v) => onChange(v)}
        placeholder="All patches"
        title="Patch"
        allowClear
        options={patches.map((patch) => ({
          value: patch,
          label: `Patch ${formatPatch(patch)}`,
        }))}
      />
    </div>
  );
}
