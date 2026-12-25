import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  type BrowseQuery,
  CONTAINS_MAX_ROWS,
  MAX_PAGE_SIZE,
  type TableSchema,
} from "../../../shared/table-browser";
import { EmptyState } from "../../components/EmptyState";
import { FilterChip } from "../../components/FilterChip";
import { FilterSelect } from "../../components/FilterSelect";
import { Panel } from "../../components/Panel";
import { ReadError } from "../../components/ReadError";
import { TransferProgress } from "../../components/TransferProgress";
import { Checkbox } from "../../components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";
import { Button } from "../../components/settings/parts";
import { formatNumber } from "../../lib/format";
import { ManagerHeader } from "./Header";

// Database Manager: read-only pages of any table. Sorting and filtering only by rowid or a column
// that leads an index, so a page of a large table never reads all of it. Player ids are masked
// unless Show player IDs is on.

export const tableBrowserPath = (table: string, gameId?: number) =>
  `/tools/tables?table=${encodeURIComponent(table)}${gameId === undefined ? "" : `&game=${gameId}`}`;

const PAGE_SIZES = [50, 100, MAX_PAGE_SIZE];
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

type Page = { columns: string[]; rows: string[][] };

export default function TableBrowser() {
  const [params, setParams] = useSearchParams();
  const [schema, setSchema] = useState<TableSchema | null>(null);
  const [rowCounts, setRowCounts] = useState<Record<string, number | null>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [table, setTable] = useState<string | null>(null);
  const [columns, setColumns] = useState<string[] | null>(null);
  const [sort, setSort] = useState<BrowseQuery["sort"]>(undefined);
  const [filterColumn, setFilterColumn] = useState<string | undefined>(undefined);
  const [filterOp, setFilterOp] = useState<"equals" | "contains">("equals");
  const [filterValue, setFilterValue] = useState("");
  // The filter the page shows, applied with Apply
  const [filter, setFilter] = useState<BrowseQuery["filter"]>(undefined);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [showIds, setShowIds] = useState(false);
  const [result, setResult] = useState<Page | null>(null);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [copied, setCopied] = useState(false);
  // Bumped by Retry after a failed read
  const [schemaReload, setSchemaReload] = useState(0);
  const [pageReload, setPageReload] = useState(0);

  useEffect(() => {
    let mounted = true;
    window.api
      .getTableSchema()
      .then((next) => {
        if (!mounted) return;
        setSchema(next.schema);
        setRowCounts(next.rows);
      })
      .catch((err: unknown) => mounted && setLoadError(errorText(err)));
    return () => {
      mounted = false;
    };
  }, [schemaReload]);

  const pick = (name: string, gameId?: number) => {
    setTable(name);
    setColumns(null);
    setSort(undefined);
    setPage(0);
    const gameFilter =
      gameId === undefined
        ? undefined
        : { column: "game_id", op: "equals" as const, value: String(gameId) };
    setFilter(gameFilter);
    setFilterColumn(gameFilter?.column);
    setFilterOp("equals");
    setFilterValue(gameFilter?.value ?? "");
    if (rowCounts[name] == null) {
      window.api
        .countTableRows(name)
        .then((n) => setRowCounts((counts) => ({ ...counts, [name]: n })))
        // Only the count is lost; the page itself still loads
        .catch(() => undefined);
    }
  };

  // A link from the Game Inspector: one table, filtered to one game
  const linkedTable = params.get("table");
  useEffect(() => {
    if (!schema || !linkedTable || !Object.hasOwn(schema, linkedTable)) return;
    const game = params.get("game");
    setParams({}, { replace: true });
    pick(linkedTable, game && /^\d+$/.test(game) ? Number(game) : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs for a new link only
  }, [schema, linkedTable]);

  useEffect(() => {
    if (!table) return;
    let mounted = true;
    setLoading(true);
    setResult(null);
    setSelected(new Set());
    setCopied(false);
    setBrowseError(null);
    window.api
      .browseTable({ table, columns: columns ?? undefined, sort, filter, page, pageSize }, showIds)
      .then((next) => {
        if (!mounted) return;
        if (next.ok) setResult({ columns: next.columns, rows: next.rows });
        else {
          setResult(null);
          setBrowseError(next.message);
        }
      })
      .catch((err: unknown) => mounted && setBrowseError(errorText(err)))
      .finally(() => mounted && setLoading(false));
    return () => {
      mounted = false;
    };
  }, [table, columns, sort, filter, page, pageSize, showIds, pageReload]);

  const info = table && schema ? schema[table] : null;
  const usable = info ? [...(info.rowid ? ["rowid"] : []), ...info.indexed] : [];
  const rows = table ? rowCounts[table] : null;
  const containsAllowed = rows != null && rows <= CONTAINS_MAX_ROWS;

  const copy = async () => {
    if (!result) return;
    const lines = [result.columns, ...result.rows.filter((_, i) => selected.has(i))];
    await window.api.copyText(lines.map((cells) => cells.join("\t")).join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <ManagerHeader title="Table Browser" />
      {loadError ? (
        <ReadError
          text={`Could not read the tables: ${loadError}`}
          onRetry={() => {
            setLoadError(null);
            setSchemaReload((n) => n + 1);
          }}
        />
      ) : !schema ? (
        <TransferProgress label="Loading" percent={null} />
      ) : (
        <div data-surface="operate" className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
          <Panel className="max-h-[75vh] space-y-0.5 overflow-y-auto p-2">
            {Object.keys(schema).map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => pick(name)}
                className={`flex w-full justify-between gap-2 rounded-tile px-2 py-1 text-left text-caption ${
                  name === table
                    ? "bg-card-active text-lavender"
                    : "text-lol-text hover:bg-surface-hover"
                }`}
                title={name}
              >
                <span className="line-clamp-2 min-w-0 break-all font-mono">{name}</span>
                <span className="shrink-0 font-mono tabular-nums">
                  {rowCounts[name] == null ? "–" : formatNumber(rowCounts[name])}
                </span>
              </button>
            ))}
          </Panel>

          {!table || !info ? (
            <EmptyState
              variant="roomy"
              text="Pick a table on the left. Rows come from the last Maintenance measure, or are counted when you pick a table."
            />
          ) : (
            <div className="min-w-0 space-y-3">
              <Panel className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-body font-semibold text-lol-text-bright">
                    {table}
                  </span>
                  <span className="text-caption text-lol-text">
                    {rows == null
                      ? "counting rows…"
                      : `${formatNumber(rows)} ${rows === 1 ? "row" : "rows"}`}
                  </span>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="subtle">
                        Columns ({columns?.length ?? info.columns.length} of {info.columns.length})
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="max-h-[360px] w-64 overflow-y-auto">
                      {info.columns.map((column) => {
                        const shown = columns ?? info.columns;
                        return (
                          <label
                            key={column}
                            className="flex items-center gap-2 py-0.5 font-mono text-caption text-lol-text-bright"
                          >
                            <Checkbox
                              checked={shown.includes(column)}
                              onCheckedChange={(on) => {
                                const next =
                                  on === true
                                    ? info.columns.filter((c) => c === column || shown.includes(c))
                                    : shown.filter((c) => c !== column);
                                if (next.length) setColumns(next);
                              }}
                            />
                            {column}
                          </label>
                        );
                      })}
                    </PopoverContent>
                  </Popover>
                  <label className="flex items-center gap-2 text-caption text-lol-text">
                    <Checkbox checked={showIds} onCheckedChange={(on) => setShowIds(on === true)} />
                    Show player IDs
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-caption text-lol-text">Sort</span>
                  <FilterSelect
                    value={sort?.column}
                    onChange={(column) => {
                      setSort(column ? { column, desc: sort?.desc } : undefined);
                      setPage(0);
                    }}
                    options={usable.map((column) => ({ value: column, label: column }))}
                    placeholder={info.rowid ? "rowid (default)" : "none"}
                    title="Only rowid and columns that lead an index"
                    allowClear
                  />
                  {sort && (
                    <FilterChip
                      active={sort.desc === true}
                      onClick={() => setSort({ ...sort, desc: !sort.desc })}
                    >
                      {sort.desc ? "Descending" : "Ascending"}
                    </FilterChip>
                  )}
                  <span className="ml-2 text-caption text-lol-text">Filter</span>
                  <FilterSelect
                    value={filterColumn}
                    onChange={setFilterColumn}
                    options={usable.map((column) => ({ value: column, label: column }))}
                    placeholder="column"
                    title="Only rowid and columns that lead an index"
                    allowClear
                  />
                  <FilterChip active={filterOp === "equals"} onClick={() => setFilterOp("equals")}>
                    equals
                  </FilterChip>
                  <FilterChip
                    active={filterOp === "contains"}
                    disabled={!containsAllowed}
                    title={
                      containsAllowed
                        ? undefined
                        : `Only for tables up to ${formatNumber(CONTAINS_MAX_ROWS)} rows: it reads every row`
                    }
                    onClick={() => setFilterOp("contains")}
                  >
                    contains
                  </FilterChip>
                  <input
                    value={filterValue}
                    onChange={(e) => setFilterValue(e.target.value)}
                    className="h-8 w-40 rounded-tile border border-line bg-surface px-2 text-body text-lol-text-bright"
                    placeholder="value"
                  />
                  <Button
                    variant="subtle"
                    disabled={!filterColumn}
                    onClick={() => {
                      setFilter(
                        filterColumn
                          ? {
                              column: filterColumn,
                              op: containsAllowed ? filterOp : "equals",
                              value: filterValue,
                            }
                          : undefined,
                      );
                      setPage(0);
                    }}
                  >
                    Apply
                  </Button>
                  {filter && (
                    <Button
                      variant="subtle"
                      onClick={() => {
                        setFilter(undefined);
                        setFilterColumn(undefined);
                        setFilterValue("");
                        setPage(0);
                      }}
                    >
                      Clear filter
                    </Button>
                  )}
                </div>
              </Panel>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="subtle"
                  disabled={page === 0 || loading}
                  onClick={() => setPage(page - 1)}
                >
                  ‹ Prev
                </Button>
                <span className="text-caption font-mono tabular-nums text-lol-text">
                  Rows{" "}
                  {result?.rows.length
                    ? `${formatNumber(page * pageSize + 1)}–${formatNumber(page * pageSize + result.rows.length)}`
                    : "–"}
                </span>
                <Button
                  variant="subtle"
                  disabled={loading || (result?.rows.length ?? 0) < pageSize}
                  onClick={() => setPage(page + 1)}
                >
                  Next ›
                </Button>
                <FilterSelect
                  value={pageSize}
                  onChange={(size) => {
                    setPageSize(size ?? 50);
                    setPage(0);
                  }}
                  options={PAGE_SIZES.map((size) => ({ value: size, label: `${size} per page` }))}
                  placeholder="50 per page"
                />
                <Button
                  variant="subtle"
                  disabled={loading || selected.size === 0}
                  title={selected.size === 0 ? "Pick rows with the boxes first" : undefined}
                  onClick={() => void copy()}
                >
                  {copied ? "Copied" : `Copy as TSV (${selected.size})`}
                </Button>
              </div>

              {browseError ? (
                <ReadError text={browseError} onRetry={() => setPageReload((n) => n + 1)} />
              ) : !result ? (
                <TransferProgress label="Loading" percent={null} />
              ) : result.rows.length === 0 ? (
                <EmptyState variant="roomy" text="No rows on this page." />
              ) : (
                <Panel className="max-h-[70vh] overflow-auto p-0">
                  <table className="text-left text-caption">
                    <thead className="sticky top-0 bg-surface text-label uppercase tracking-wider text-lol-text">
                      <tr>
                        <th className="w-8 px-2 py-2">
                          <Checkbox
                            checked={selected.size > 0 && selected.size === result.rows.length}
                            onCheckedChange={(on) =>
                              setSelected(
                                on === true ? new Set(result.rows.map((_, i) => i)) : new Set(),
                              )
                            }
                            aria-label="Pick every row on the page"
                          />
                        </th>
                        {result.columns.map((column) => (
                          <th key={column} className="whitespace-nowrap px-2 py-2 font-mono">
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className={`font-mono tabular-nums ${loading ? "opacity-60" : ""}`}>
                      {result.rows.map((cells, i) => (
                        <tr key={i} className="border-t border-line/40">
                          <td className="px-2 py-1">
                            <Checkbox
                              checked={selected.has(i)}
                              onCheckedChange={(on) =>
                                setSelected((current) => {
                                  const next = new Set(current);
                                  if (on === true) next.add(i);
                                  else next.delete(i);
                                  return next;
                                })
                              }
                              aria-label={`Pick row ${i + 1}`}
                            />
                          </td>
                          {cells.map((cell, j) => (
                            <td
                              key={j}
                              className={`max-w-[260px] truncate whitespace-nowrap px-2 py-1 ${
                                cell === "NULL" ? "text-fg-subtle" : "text-lol-text-bright"
                              }`}
                              title={cell}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Panel>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
