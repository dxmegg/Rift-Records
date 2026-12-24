import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  deleteDataFiles,
  dueBackup,
  freezeWrites,
  staleBackups,
  isDamagedDatabase,
  isStorageFailure,
  setAside,
  swapAndOpen,
  moveBackupFiles,
  readLocations,
  resolveUserDataDir,
  writeLocations,
} from "../src/main/storage-files.ts";
import { backupFirst } from "../src/main/backup-choice.ts";
import { compareCounts, gamesApart } from "../src/shared/backup-compare.ts";

// Backup, restore and locations
// "Back up first?": closing the box stops everything, a failed backup goes to onFailure
const decide = async (answer, fails = false) => {
  let taken = 0;
  const go = await backupFirst(
    async () => answer,
    async () => {
      taken++;
      if (fails) throw new Error("disk full");
    },
    async (message) => message !== "disk full",
  );
  return [go, taken];
};
assert.deepEqual(await decide("backup"), [true, 1]);
assert.deepEqual(await decide("skip"), [true, 0]);
assert.deepEqual(await decide("cancel"), [false, 0]);
assert.deepEqual(await decide("backup", true), [false, 1]);

// Moving the database: writes stay blocked after the copy, and come back only if the move failed
for (const fails of [false, true]) {
  const seen = [];
  const moved = freezeWrites({ pragma: (sql) => seen.push(sql) }, async () => {
    seen.push("copy");
    if (fails) throw new Error("disk full");
  });
  if (fails) await assert.rejects(moved, /disk full/);
  else await moved;
  assert.deepEqual(seen, ["query_only = ON", "copy", ...(fails ? ["query_only = OFF"] : [])]);
}

// Three slots, each replaced only by its own kind: monthly, weekly ("auto") and manual, which also
// takes every "before ..." backup; plain .db files are never removed
const name = (day, reason, ext = "-5g.db.gz") => `matches-2026-01-0${day}T00-00-00-${reason}${ext}`;
const old = name(1, "manual", ".db");
const month = name(2, "monthly");
const week = name(3, "auto");
const manual = name(4, "pre-delete");
assert.deepEqual(staleBackups([old, month, week, manual, "notes.txt"], manual), []);
assert.deepEqual(staleBackups([month, week, manual, name(5, "auto")], name(5, "auto")), [week]);
assert.deepEqual(staleBackups([old, month], month), []);
assert.deepEqual(staleBackups([month, week, name(5, "monthly")], name(5, "monthly")), [month]);
assert.deepEqual(staleBackups([name(5, "manual"), manual], manual), [name(5, "manual")]); // clock moved back
const migration = name(1, "pre-migration-20");
assert.deepEqual(staleBackups([migration, manual], manual), [migration]);

// A slot's much fuller snapshot survives the near-empty ones written after data loss
const sized = (day, reason, games) => name(day, reason, `-${games}g.db.gz`);
for (const [files, written, stale] of [
  [[sized(1, "auto", 100), sized(2, "auto", 10)], 1, []],
  [[sized(1, "auto", 100), sized(2, "auto", 10), sized(3, "auto", 12)], 2, [1]],
  [[sized(1, "auto", 100), sized(2, "auto", 50)], 1, [0]], // exactly twice is not "much fuller"
  [[sized(1, "auto", 100), sized(2, "auto", 10), sized(3, "manual", 10)], 2, []], // other slot
  [[sized(1, "auto", 100), sized(2, "auto", 90), sized(3, "auto", 10)], 2, [1]], // bounded
]) {
  assert.deepEqual(
    staleBackups(files, files[written]),
    stale.map((i) => files[i]),
  );
}

for (const [code, damaged, storage] of [
  ["SQLITE_CORRUPT_VTAB", true, false],
  ["SQLITE_NOTADB", true, false],
  ["SQLITE_ERROR", false, false],
  ["SQLITE_IOERR_WRITE", false, true],
  ["ENOSPC", false, true],
  ["ENOENT", false, false],
  ["Z_DATA_ERROR", false, false],
  [undefined, false, false],
]) {
  assert.deepEqual([isDamagedDatabase({ code }), isStorageFailure({ code })], [damaged, storage]);
}

const DAY = 24 * 60 * 60 * 1000;
const at = (reason, daysAgo) => ({ reason, created: 100 * DAY - daysAgo * DAY });
assert.equal(dueBackup([], 100 * DAY), "monthly");
assert.equal(dueBackup([at("monthly", 1)], 100 * DAY), "auto");
assert.equal(dueBackup([at("monthly", 1), at("auto", 6)], 100 * DAY), null);
assert.equal(dueBackup([at("monthly", 1), at("manual", 1)], 100 * DAY), "auto"); // manual is its own slot
assert.equal(dueBackup([at("monthly", 29), at("auto", 8)], 100 * DAY), "auto");
assert.equal(dueBackup([at("monthly", 31), at("auto", 1)], 100 * DAY), "monthly");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "rr-storage-"));
const put = (...parts) => {
  const file = path.join(root, ...parts);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, parts.at(-1));
  return file;
};
const names = (dir) => fs.readdirSync(path.join(root, dir)).sort();

const config = path.join(root, "locations.json");
assert.deepEqual(readLocations(config), {});
writeLocations(config, { dbDir: "D:\\x" });
assert.deepEqual(readLocations(config), { dbDir: "D:\\x" });
fs.writeFileSync(config, "{broken");
assert.throws(() => readLocations(config));

const backup = "matches-2026-01-01T00-00-00-auto.db";
const taken = "matches-2026-01-02T00-00-00-manual.db";
put("old", backup);
put("old", taken);
put("old", "holiday.jpg");
fs.mkdirSync(path.join(root, "new"));
fs.writeFileSync(path.join(root, "new", taken), "already here");
assert.equal(await moveBackupFiles(path.join(root, "old"), path.join(root, "new")), 1);
assert.deepEqual(names("old"), ["holiday.jpg", taken]);
assert.equal(fs.readFileSync(path.join(root, "new", taken), "utf8"), "already here");
assert.equal(await moveBackupFiles(path.join(root, "new"), path.join(root, "NEW")), 0);
assert.equal(await moveBackupFiles(path.join(root, "nothing"), path.join(root, "else")), 0);

put("shared", "matches.db");
put("shared", "matches.db-wal");
put("shared", "matches.db.corrupt-2026");
put("shared", "my-matches.db");
put("shared", "notes.txt");
put("shared", "backups", backup);
deleteDataFiles(path.join(root, "shared"), path.join(root, "shared", "backups"));
assert.deepEqual(names("shared"), ["my-matches.db", "notes.txt"]);

for (const file of ["matches.db", "matches.db-wal", "matches.db-shm"]) put("aside", file);
setAside(path.join(root, "aside", "matches.db"), path.join(root, "aside", "matches.db.corrupt-1"));
assert.deepEqual(names("aside"), [
  "matches.db.corrupt-1",
  "matches.db.corrupt-1-shm",
  "matches.db.corrupt-1-wal",
]);

// Profile folder rename
const appData = path.join(root, "appdata");
const oldDir = path.join(appData, "league-tracker");
const newDir = path.join(appData, "rift-records");
assert.equal(resolveUserDataDir(appData), newDir); // new user: nothing to move
put("appdata", "league-tracker", "data", "matches.db");
writeLocations(path.join(oldDir, "locations.json"), {
  dbDir: path.join(oldDir, "mine"),
  backupDir: "D:\\backups",
});
put("appdata", "rift-records", "stray.txt"); // blocks the rename
assert.equal(resolveUserDataDir(appData), oldDir);
fs.rmSync(newDir, { recursive: true });
assert.equal(resolveUserDataDir(appData), newDir);
assert.equal(fs.existsSync(oldDir), false);
assert.deepEqual(names("appdata/rift-records/data"), ["matches.db"]);
assert.deepEqual(readLocations(path.join(newDir, "locations.json")), {
  dbDir: path.join(newDir, "mine"),
  backupDir: "D:\\backups",
});
assert.equal(resolveUserDataDir(appData), newDir);

// Restoring: a database that cannot be opened gives way to the one it replaced
for (const broken of [false, true]) {
  const live = put(`swap-${broken}`, "matches.db");
  fs.writeFileSync(live, "old");
  const incoming = put(`swap-${broken}`, "matches.db.incoming");
  fs.writeFileSync(incoming, "new");
  const opened = [];
  const open = async () => {
    opened.push(fs.readFileSync(live, "utf8"));
    if (broken && opened.length === 1) throw new Error("upgrade failed");
  };
  const done = swapAndOpen(live, incoming, open, () => {});
  if (broken) await assert.rejects(done, /upgrade failed/);
  else await done;
  assert.deepEqual(opened, broken ? ["new", "old"] : ["new"]);
  assert.equal(fs.readFileSync(live, "utf8"), broken ? "old" : "new");
  assert.deepEqual(names(`swap-${broken}`), ["matches.db"]);
}

// The old file cannot be moved (another handle holds it): it stays in place and opens again, and
// a .previous left by an earlier crash does not replace it
{
  const live = put("swap-locked", "matches.db");
  fs.writeFileSync(live, "old");
  fs.writeFileSync(put("swap-locked", "matches.db.previous"), "stale");
  const incoming = put("swap-locked", "matches.db.incoming");
  const rename = fs.renameSync;
  fs.renameSync = () => {
    throw Object.assign(new Error("locked"), { code: "EBUSY" });
  };
  const opened = [];
  const open = async () => void opened.push(fs.readFileSync(live, "utf8"));
  try {
    await assert.rejects(
      swapAndOpen(live, incoming, open, () => {}),
      /locked/,
    );
  } finally {
    fs.renameSync = rename;
  }
  assert.deepEqual(opened, ["old"]);
}

fs.rmSync(root, { recursive: true, force: true });

// Backup comparison
{
  const rows = compareCounts(
    { games: 100, match_teams: 200, old_table: 5, settings: 10 },
    { games: 103, match_teams: 180, new_table: 7, settings: 10 },
  );

  // Biggest difference first, signed as current minus backup; a table on one side only is null there
  assert.deepEqual(rows, [
    { table: "match_teams", backup: 200, current: 180, diff: -20 },
    { table: "new_table", backup: null, current: 7, diff: null },
    { table: "old_table", backup: 5, current: null, diff: null },
    { table: "games", backup: 100, current: 103, diff: 3 },
    { table: "settings", backup: 10, current: 10, diff: 0 },
  ]);

  // Games on one side only, sorted
  assert.deepEqual(gamesApart([5, 1, 2, 3], [3, 4, 2, 6]), {
    onlyBackup: [1, 5],
    onlyCurrent: [4, 6],
  });
}
