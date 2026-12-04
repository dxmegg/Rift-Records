// The table browser's query from the window, checked against the database's own names: only a
// table and columns that exist reach the SQL text, the filter value is a parameter, and sorting and
// filtering use rowid or an indexed column, so a page of a large table never reads all of it

export type TableSchema = Record<
  string,
  // indexed: columns that lead an index or the primary key; rowid: false for WITHOUT ROWID tables
  { columns: string[]; indexed: string[]; rowid: boolean }
>;

export type BrowseQuery = {
  table: string;
  columns?: string[];
  sort?: { column: string; desc?: boolean };
  filter?: { column: string; op: "equals" | "contains"; value: string };
  page?: number;
  pageSize?: number;
};

export const MAX_PAGE_SIZE = 200;
const DEFAULT_PAGE_SIZE = 50;

const quote = (name: string) => `"${name}"`;

export function browseSql(
  schema: TableSchema,
  query: BrowseQuery,
): { sql: string; params: Array<string | number>; columns: string[] } {
  const table = Object.hasOwn(schema, query.table) ? schema[query.table] : undefined;
  if (!table) throw new Error(`Unknown table: ${query.table}`);
  const columns = query.columns?.length ? query.columns : table.columns;
  for (const column of columns) {
    if (!table.columns.includes(column)) throw new Error(`Unknown column: ${column}`);
  }
  const usable = (column: string) =>
    (column === "rowid" && table.rowid) || table.indexed.includes(column);
  const params: Array<string | number> = [];
  let sql = `SELECT ${columns.map(quote).join(", ")} FROM ${quote(query.table)}`;
  if (query.filter) {
    const { column, op, value } = query.filter;
    if (!usable(column)) throw new Error(`Filter needs an index: ${column}`);
    const name = column === "rowid" ? "rowid" : quote(column);
    if (op === "contains") {
      sql += ` WHERE ${name} LIKE ? ESCAPE '\\'`;
      params.push(`%${value.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    } else {
      sql += ` WHERE ${name} = ?`;
      params.push(value);
    }
  }
  if (query.sort) {
    const { column, desc } = query.sort;
    if (!usable(column)) throw new Error(`Sorting needs an index: ${column}`);
    sql += ` ORDER BY ${column === "rowid" ? "rowid" : quote(column)}${desc ? " DESC" : ""}`;
  } else if (table.rowid) {
    sql += " ORDER BY rowid";
  }
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Math.floor(query.pageSize ?? DEFAULT_PAGE_SIZE)),
  );
  const page = Math.max(0, Math.floor(query.page ?? 0));
  sql += " LIMIT ? OFFSET ?";
  params.push(pageSize, page * pageSize);
  return { sql, params, columns };
}

// Columns that name a player (checked against the real database, 2026-12-04)
export const PLAYER_ID_COLUMNS = ["puuid", "game_name", "tag_line", "summoner_id", "account_id"];

// "Player N" in place of each id, the same value the same number on the page
export function maskPlayerIds(
  rows: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  const numbers = new Map<unknown, number>();
  return rows.map((row) => {
    const masked = { ...row };
    for (const column of PLAYER_ID_COLUMNS) {
      const value = row[column];
      if (value == null) continue;
      if (!numbers.has(value)) numbers.set(value, numbers.size + 1);
      masked[column] = `Player ${numbers.get(value)}`;
    }
    return masked;
  });
}

export function cellText(value: unknown): string {
  if (value == null) return "NULL";
  if (value instanceof Uint8Array) return `${value.length} bytes`;
  return String(value);
}
