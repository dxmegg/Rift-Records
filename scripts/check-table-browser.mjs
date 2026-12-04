// node --no-warnings scripts/check-table-browser.mjs
import assert from "node:assert/strict";
import { browseSql, maskPlayerIds, cellText } from "../src/shared/table-browser.ts";

const schema = {
  games: { columns: ["game_id", "puuid", "raw_gz"], indexed: ["game_id", "puuid"], rowid: true },
  match_timeline_events: {
    columns: ["game_id", "ts", "type"],
    indexed: ["game_id"],
    rowid: false,
  },
};

// Unknown table or column: refused, nothing from the window reaches the SQL text
assert.throws(() => browseSql(schema, { table: "sqlite_master; DROP TABLE games" }), /table/);
assert.throws(() => browseSql(schema, { table: "games", columns: ["nope"] }), /column/);

// Sort and filter only by rowid or an indexed column
assert.throws(
  () => browseSql(schema, { table: "match_timeline_events", sort: { column: "type" } }),
  /index/,
);
assert.throws(
  () =>
    browseSql(schema, {
      table: "match_timeline_events",
      filter: { column: "type", op: "contains", value: "x" },
    }),
  /index/,
);
assert.throws(() =>
  browseSql(schema, { table: "match_timeline_events", sort: { column: "rowid" } }),
);

// The filter value is a parameter; LIKE wildcards in it are literal
const q = browseSql(schema, {
  table: "games",
  columns: ["game_id"],
  filter: { column: "puuid", op: "contains", value: "a%b'" },
  sort: { column: "game_id", desc: true },
  page: 2,
  pageSize: 5000,
});
assert.equal(
  q.sql,
  String.raw`SELECT "game_id" FROM "games" WHERE "puuid" LIKE ? ESCAPE '\' ORDER BY "game_id" DESC LIMIT ? OFFSET ?`,
);
assert.deepEqual(q.params, [String.raw`%a\%b'%`, 200, 400]);

// Defaults: every column, rowid order where there is one, 50 a page
assert.deepEqual(browseSql(schema, { table: "games" }), {
  sql: `SELECT "game_id", "puuid", "raw_gz" FROM "games" ORDER BY rowid LIMIT ? OFFSET ?`,
  params: [50, 0],
  columns: ["game_id", "puuid", "raw_gz"],
});
assert.equal(
  browseSql(schema, {
    table: "match_timeline_events",
    filter: { column: "game_id", op: "equals", value: "7" },
  }).sql,
  `SELECT "game_id", "ts", "type" FROM "match_timeline_events" WHERE "game_id" = ? LIMIT ? OFFSET ?`,
);

// Masking: player id columns become Player N, the same value the same number
const rows = [
  { game_id: 1, puuid: "p-a", game_name: "Alice" },
  { game_id: 2, puuid: "p-b", game_name: null },
  { game_id: 3, puuid: "p-a", game_name: "Alice" },
];
assert.deepEqual(maskPlayerIds(rows, "match_participants"), [
  { game_id: 1, puuid: "Player 1", game_name: "Player 2" },
  { game_id: 2, puuid: "Player 3", game_name: null },
  { game_id: 3, puuid: "Player 1", game_name: "Player 2" },
]);

// Settings: ids in keys and in the values that hold accounts
const id = "0a1b2c3d-1111-2222-3333-444455556666";
assert.deepEqual(
  maskPlayerIds(
    [
      { key: `backfill_complete_${id}`, value: "1" },
      { key: "active_account", value: id },
      { key: "riot_accounts", value: '[{"gameName":"Someone"}]' },
      { key: "theme", value: "dark" },
    ],
    "settings",
  ),
  [
    { key: "backfill_complete_Player 1", value: "1" },
    { key: "active_account", value: "hidden" },
    { key: "riot_accounts", value: "hidden" },
    { key: "theme", value: "dark" },
  ],
);

// BLOBs as their size, never their content
assert.equal(cellText(new Uint8Array(12)), "12 bytes");
assert.equal(cellText(null), "NULL");
assert.equal(cellText(5), "5");

console.log("table browser checks passed");
