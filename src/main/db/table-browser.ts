import {
  type BrowseQuery,
  browseSql,
  CONTAINS_MAX_ROWS,
  cellText,
  maskPlayerIds,
  type TableSchema,
} from "../../shared/table-browser";
import { db } from "../db";

// The table browser's reads: the database's own names, one page of one table, read-only

export function tableSchema(): TableSchema {
  const tables = db
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all() as { name: string; sql: string | null }[];
  const schema: TableSchema = {};
  for (const { name, sql } of tables) {
    const info = db.pragma(`table_info("${name}")`) as { name: string; pk: number }[];
    const indexed = new Set(info.filter((column) => column.pk === 1).map((column) => column.name));
    for (const index of db.pragma(`index_list("${name}")`) as { name: string }[]) {
      const lead = (
        db.pragma(`index_info("${index.name}")`) as { seqno: number; name: string }[]
      ).find((column) => column.seqno === 0);
      if (lead?.name) indexed.add(lead.name);
    }
    schema[name] = {
      columns: info.map((column) => column.name),
      indexed: [...indexed],
      rowid: !/WITHOUT\s+ROWID/i.test(sql ?? ""),
    };
  }
  return schema;
}

export function countTableRows(table: string): number {
  if (!Object.hasOwn(tableSchema(), table)) throw new Error(`Unknown table: ${table}`);
  return (db.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get() as { n: number }).n;
}

export function browseTable(
  query: BrowseQuery,
  showIds: boolean,
): { columns: string[]; rows: string[][] } {
  const schema = tableSchema();
  // The settings mask finds account ids by the row's key, so the key is read even when not shown
  const needsKey =
    !showIds &&
    query.table === "settings" &&
    query.columns?.length &&
    !query.columns.includes("key");
  const {
    sql,
    params,
    columns: read,
  } = browseSql(
    schema,
    needsKey ? { ...query, columns: [...(query.columns ?? []), "key"] } : query,
  );
  const columns = needsKey ? read.filter((column) => column !== "key") : read;
  if (query.filter?.op === "contains") {
    const capped = (
      db
        .prepare(`SELECT COUNT(*) AS n FROM (SELECT 1 FROM "${query.table}" LIMIT ?)`)
        .get(CONTAINS_MAX_ROWS + 1) as { n: number }
    ).n;
    if (capped > CONTAINS_MAX_ROWS) {
      throw new Error(`"contains" reads every row: use "equals" on a table this large`);
    }
  }
  const raw = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  const shown = showIds ? raw : maskPlayerIds(raw, query.table);
  return { columns, rows: shown.map((row) => columns.map((column) => cellText(row[column]))) };
}
