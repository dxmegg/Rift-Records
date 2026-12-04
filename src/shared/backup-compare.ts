// A backup against the current database: rows per table and games on one side only. No imports,
// so a script can test it.

export type CountRow = {
  table: string;
  backup: number | null;
  current: number | null;
  // current minus backup; null when the table is on one side only
  diff: number | null;
};

// Biggest change first; a table on one side only ranks by its rows
export function compareCounts(
  backup: Record<string, number>,
  current: Record<string, number>,
): CountRow[] {
  const tables = [...new Set([...Object.keys(backup), ...Object.keys(current)])];
  const rows = tables.map((table) => {
    const a = backup[table] ?? null;
    const b = current[table] ?? null;
    return { table, backup: a, current: b, diff: a === null || b === null ? null : b - a };
  });
  const size = (row: CountRow) =>
    row.diff === null ? (row.backup ?? row.current ?? 0) : Math.abs(row.diff);
  return rows.sort((x, y) => size(y) - size(x) || x.table.localeCompare(y.table));
}

export function gamesApart(
  backup: readonly number[],
  current: readonly number[],
): { onlyBackup: number[]; onlyCurrent: number[] } {
  const inBackup = new Set(backup);
  const inCurrent = new Set(current);
  return {
    onlyBackup: backup.filter((id) => !inCurrent.has(id)).sort((a, b) => a - b),
    onlyCurrent: current.filter((id) => !inBackup.has(id)).sort((a, b) => a - b),
  };
}
