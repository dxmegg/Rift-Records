import { useState, useEffect } from "react";
import { formatPatch } from "../lib/format";
import { FilterSelect } from "./FilterSelect";

// Patches with saved games, newest first
export function usePatches(): string[] {
  const [patches, setPatches] = useState<string[]>([]);

  useEffect(() => {
    const fetchPatches = () =>
      window.api.getMatchFilterOptions().then((o) => {
        const latest = [...o.patches].sort((a, b) => {
          const [aMajor, aMinor] = a.split(".").map(Number);
          const [bMajor, bMinor] = b.split(".").map(Number);
          return bMajor - aMajor || bMinor - aMinor;
        });
        setPatches(latest.slice(0, 15));
      });
    fetchPatches();
    const unsub = window.api.onGamesUpdated(fetchPatches);
    return unsub;
  }, []);
  return patches;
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
