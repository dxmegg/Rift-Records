import type { ReactNode } from "react";
import { useViewState } from "../hooks/useViewState";
import { FilterChip } from "./FilterChip";

export type StatColumn<R> = {
  key: string;
  label: string;
  // What the column sorts by; a missing value goes last either way
  value: (row: R) => number | string | null | undefined;
  render: (row: R) => ReactNode;
  left?: boolean;
};

// Sortable table with group filter buttons; the whole row opens its page
export function StatTable<R extends { id: number; group: string }>({
  storageKey,
  title,
  rows,
  groups,
  columns,
  onOpen,
}: {
  storageKey: string;
  title: string;
  rows: R[];
  groups: readonly string[];
  columns: StatColumn<R>[];
  onOpen: (id: number) => void;
}) {
  const [group, setGroup] = useViewState(`${storageKey}.tableGroup`, "All");
  const [sort, setSort] = useViewState(`${storageKey}.tableSort`, "games");
  const [desc, setDesc] = useViewState(`${storageKey}.tableDesc`, true);
  const column = columns.find((c) => c.key === sort) ?? columns[0];
  const sorted = rows
    .filter((row) => group === "All" || row.group === group)
    .sort((a, b) => {
      const x = column.value(a);
      const y = column.value(b);
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      const order = typeof x === "string" ? x.localeCompare(String(y)) : Number(x) - Number(y);
      return desc ? -order : order;
    });
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-section font-semibold tracking-[-0.044em] text-lol-text-bright">
          {title}
        </h2>
        {["All", ...groups].map((name) => (
          <FilterChip key={name} active={group === name} onClick={() => setGroup(name)}>
            {name}
          </FilterChip>
        ))}
      </div>
      <div className="overflow-x-auto rounded-panel border border-line bg-lol-card">
        <table className="w-full text-body tabular-nums">
          <thead>
            <tr className="border-b border-line text-caption text-lol-text">
              {columns.map((c) => (
                <th key={c.key} className={`p-0 ${c.left ? "text-left" : "text-right"}`}>
                  <button
                    type="button"
                    className="w-full whitespace-nowrap px-3 py-2 font-semibold [text-align:inherit] hover:text-lol-text-bright"
                    onClick={() => {
                      if (c.key === column.key) setDesc(!desc);
                      else {
                        setSort(c.key);
                        setDesc(!c.left);
                      }
                    }}
                  >
                    {c.label}
                    {c.key === column.key && (desc ? " ▼" : " ▲")}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr
                key={row.id}
                onClick={() => onOpen(row.id)}
                className="cursor-pointer border-b border-line text-lol-text last:border-b-0 hover:bg-card-active"
              >
                {columns.map((c) => (
                  <td key={c.key} className={`px-3 py-1.5 ${c.left ? "text-left" : "text-right"}`}>
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {sorted.length === 0 && (
          <p className="py-6 text-center text-caption text-lol-text">Nothing in this group.</p>
        )}
      </div>
    </section>
  );
}
