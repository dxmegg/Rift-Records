// Files the League client leaves on disk. No app imports, so a script can test this.
import { closeSync, fstatSync, openSync, readSync } from "node:fs";

// EUN1-3812345678.rofl
export const replayGameId = (name: string): number | null => {
  const id = /^[A-Z0-9]+-(\d+)\.rofl$/i.exec(name)?.[1];
  return id ? Number(id) : null;
};

// 16-16_EUN1-3812345678_01.webm
export const highlightGameId = (name: string): number | null => {
  const id = /_[A-Z0-9]+-(\d+)_\d+\.webm$/i.exec(name)?.[1];
  return id ? Number(id) : null;
};

// A replay ends with its metadata as JSON, followed by the length of that JSON; the rest of the
// file is the game itself, which only the client can play
export function readReplayMetadata(path: string): Record<string, unknown> | null {
  let file: number | undefined;
  try {
    file = openSync(path, "r");
    const { size } = fstatSync(file);
    const tail = Buffer.alloc(4);
    if (size < 4) return null;
    readSync(file, tail, 0, 4, size - 4);
    const length = tail.readUInt32LE(0);
    if (length === 0 || length > size - 4) return null;
    const body = Buffer.alloc(length);
    readSync(file, body, 0, length, size - 4 - length);
    const meta = JSON.parse(body.toString("utf8"));
    const stats = JSON.parse(meta.statsJson);
    return Array.isArray(stats) && stats.length > 0 ? { ...meta, statsJson: stats } : null;
  } catch {
    // An older replay format, a half-written or a locked file: nothing to keep for now
    return null;
  } finally {
    if (file !== undefined) closeSync(file);
  }
}
