// File work behind the choosable folders. No Electron imports: scripts/check-storage.mjs runs it.
import fs from "fs";
import path from "path";

// Folders the user picked. A missing entry means the default.
export type Locations = { dbDir?: string; backupDir?: string };

export const DB_FILE = "matches.db";
// Groups: local time taken, reason, game count. A plain .db is a snapshot from before compression.
export const BACKUP_FILE_RE =
  /^matches-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})-([a-z0-9-]+?)(?:-(\d+)g\.db\.gz|\.db)$/;
// The database and what the program leaves next to it: -wal, -shm, .part, .incoming, .corrupt-*
const DB_FAMILY_RE = /^matches\.db($|[-.])/;

// Three slots, each replaced only by its own kind: "monthly", the weekly "auto", and "manual" for
// a backup the user takes and every one taken before a risky step (pre-delete, pre-import...).
export function backupSlot(reason: string): "monthly" | "auto" | "manual" {
  return reason === "monthly" || reason === "auto" ? reason : "manual";
}

// The newest snapshot of each slot is kept. Names carry the time, so they sort by age. `written`
// is the snapshot just taken: it keeps its slot even if the clock moved back. A slot also keeps its
// fullest snapshot while that holds over twice the games of the newest, so data lost by accident
// (or deleted on purpose) does not rotate out the only full copy: two files per slot at most.
// Plain .db files from older versions are never removed: they can be the only copy that far back.
export function staleBackups(names: string[], written: string): string[] {
  const backups = names.filter((name) => BACKUP_FILE_RE.test(name) && name.endsWith(".gz"));
  const part = (name: string, group: number) => BACKUP_FILE_RE.exec(name)?.[group] ?? "";
  const games = (name: string) => Number(part(name, 3));
  const kept = new Set([written]);
  for (const slot of ["monthly", "auto", "manual"]) {
    const own = backups.filter((name) => backupSlot(part(name, 2)) === slot).sort();
    const newest = own.includes(written) ? written : own.at(-1);
    if (!newest) continue;
    kept.add(newest);
    const fullest = own.reduce((best, name) => (games(name) >= games(best) ? name : best));
    if (games(fullest) > 2 * games(newest)) kept.add(fullest);
  }
  return backups.filter((name) => !kept.has(name));
}

// Only these mean the database itself is damaged and an older snapshot may take its place
export function isDamagedDatabase(err: unknown): boolean {
  return /^SQLITE_(CORRUPT|NOTADB)/.test((err as { code?: string }).code ?? "");
}

// The disk or the system failed, which says nothing about the snapshot being read
export function isStorageFailure(err: unknown): boolean {
  return /^(E(?!NOENT$)[A-Z]+$|SQLITE_(FULL|IOERR|BUSY|LOCKED|CANTOPEN|READONLY|PERM|NOMEM))/.test(
    (err as { code?: string }).code ?? "",
  );
}

// Moves a database out of the way together with its -wal and -shm: the -wal can hold the latest
// games, and SQLite finds it again by the matching name
export function setAside(dbPath: string, target: string): void {
  const moved: string[] = [];
  try {
    for (const suffix of ["", "-wal", "-shm"]) {
      if (suffix && !fs.existsSync(dbPath + suffix)) continue;
      fs.renameSync(dbPath + suffix, target + suffix);
      moved.push(suffix);
    }
  } catch (err) {
    // A locked -wal left behind would be deleted by the restore that follows on the next start
    for (const suffix of moved) fs.renameSync(target + suffix, dbPath + suffix);
    throw err;
  }
}

// Puts `incoming` in place of the closed database and opens it. The old file stays aside until that
// has worked, and comes back if it does not.
export async function swapAndOpen(
  dbPath: string,
  incoming: string,
  open: () => Promise<void>,
  close: () => void,
): Promise<void> {
  const previous = `${dbPath}.previous`;
  // The -wal and -shm belong to the file being moved: SQLite would replay them onto the next one
  const dropSidecars = () => {
    for (const suffix of ["-wal", "-shm"]) fs.rmSync(dbPath + suffix, { force: true });
  };
  let aside = false;
  try {
    dropSidecars();
    fs.renameSync(dbPath, previous);
    aside = true;
    fs.renameSync(incoming, dbPath);
    await open();
  } catch (err) {
    close();
    // Windows refuses the first rename while another handle is open; the database is then still in
    // place, and an older .previous must not replace it
    if (aside) {
      dropSidecars();
      fs.renameSync(previous, dbPath);
    }
    await open();
    throw err;
  }
  fs.rmSync(previous, { force: true });
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

// Which scheduled snapshot is due, given the compressed ones on disk
export function dueBackup(
  backups: { reason: string; created: number }[],
  now: number,
): "monthly" | "auto" | null {
  const age = (slot: "monthly" | "auto") =>
    now - Math.max(0, ...backups.filter((b) => b.reason === slot).map((b) => b.created));
  if (age("monthly") > MONTH_MS) return "monthly";
  return age("auto") > WEEK_MS ? "auto" : null;
}

export function readLocations(file: string): Locations {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err: any) {
    if (err.code === "ENOENT") return {};
    throw err;
  }
  // Damaged content throws: falling back to the default would silently open another database
  return JSON.parse(text) as Locations;
}

export function writeLocations(file: string, locations: Locations): void {
  fs.writeFileSync(`${file}.part`, JSON.stringify(locations, null, 2));
  fs.renameSync(`${file}.part`, file);
}

export function samePath(a: string, b: string): boolean {
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

// The profile folder, renaming the pre-1.4 "league-tracker" one on the first start. While it
// cannot be renamed (a file in it is open) the old folder stays in use, so nothing looks lost.
export function resolveUserDataDir(appData: string): string {
  const dir = path.join(appData, "rift-records");
  const old = path.join(appData, "league-tracker");
  if (fs.existsSync(path.join(dir, "data")) || !fs.existsSync(old)) return dir;
  try {
    fs.renameSync(old, dir);
  } catch {
    return old;
  }
  try {
    // Folders the user picked inside the old one moved along with it
    const file = path.join(dir, "locations.json");
    const locations = readLocations(file);
    const prefix = `${old}${path.sep}`.toLowerCase();
    let changed = false;
    for (const key of ["dbDir", "backupDir"] as const) {
      const value = locations[key];
      if (!value?.toLowerCase().startsWith(prefix)) continue;
      locations[key] = path.join(dir, value.slice(prefix.length));
      changed = true;
    }
    if (changed) writeLocations(file, locations);
  } catch (err) {
    // A damaged file is reported by the normal start, which can show a dialog
    console.error("[storage] could not update locations.json:", err);
  }
  return dir;
}

function listMatching(dir: string, pattern: RegExp): string[] {
  try {
    return fs.readdirSync(dir).filter((name) => pattern.test(name));
  } catch (err: any) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

// A source file is only removed once its copy is complete. A name already taken at the
// destination is left where it was, never overwritten.
export async function moveBackupFiles(from: string, to: string): Promise<number> {
  if (samePath(from, to)) return 0;
  const names = listMatching(from, BACKUP_FILE_RE);
  if (names.length) fs.mkdirSync(to, { recursive: true });
  let moved = 0;
  for (const name of names) {
    const source = path.join(from, name);
    const target = path.join(to, name);
    if (fs.existsSync(target)) continue;
    try {
      fs.renameSync(source, target);
    } catch (err: any) {
      if (err.code !== "EXDEV") throw err;
      const partial = `${target}.part`;
      await fs.promises.copyFile(source, partial);
      if (fs.statSync(partial).size !== fs.statSync(source).size) {
        fs.rmSync(partial, { force: true });
        throw new Error(`Copy of ${name} is incomplete`);
      }
      fs.renameSync(partial, target);
      fs.rmSync(source);
    }
    moved++;
  }
  return moved;
}

// Used by the uninstaller. Removes the program's own files by name and never a folder with
// anything else in it, since the user may have picked a folder they share with other things.
export function deleteDataFiles(dbDir: string, backupDir: string): void {
  const remove = (dir: string, pattern: RegExp) => {
    for (const name of listMatching(dir, pattern)) {
      fs.rmSync(path.join(dir, name), { force: true });
    }
  };
  remove(backupDir, /^matches-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-[a-z0-9-]+\.db($|[-.])/);
  remove(dbDir, DB_FAMILY_RE);
  try {
    if (!samePath(backupDir, dbDir)) fs.rmdirSync(backupDir);
  } catch {
    // Not empty or already gone: leave it
  }
}

// What is written after the database was copied would be left in the old file, so writes on this
// connection throw from here on. They work again only if the move fails; after it, the app restarts.
export async function freezeWrites(
  db: { pragma(source: string): unknown },
  move: () => Promise<void>,
): Promise<void> {
  db.pragma("query_only = ON");
  try {
    await move();
  } catch (err) {
    db.pragma("query_only = OFF");
    throw err;
  }
}
