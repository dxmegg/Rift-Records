import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { app, shell } from "electron";
import * as db from "../db";
import { highlightGameId, readReplayMetadata, replayGameId } from "../game-files";
import { lcuRequest } from "./connection";

async function folder(url: string, fallback: string): Promise<string> {
  try {
    const path = await lcuRequest(url);
    if (typeof path === "string" && path) return path;
  } catch {
    // The client's default folder is tried instead
  }
  return join(app.getPath("documents"), "League of Legends", fallback);
}

const highlightsFolder = () => folder("/lol-highlights/v1/highlights-folder-path", "Highlights");

// The list can come from an imported file, so the name must also be a clip of this game: anything
// else could be a path to a program
export async function openClip(gameId: number, name: string): Promise<string> {
  const clips = db.getGameExtra(gameId, "highlights") as string[] | null;
  if (!clips?.includes(name) || highlightGameId(name) !== gameId)
    return "This clip is not listed for the game.";
  const error = await shell.openPath(join(await highlightsFolder(), name));
  return error && "Could not open the clip. Is the file still in the Highlights folder?";
}

// A missing folder just means there are no files
const names = (dir: string) => readdir(dir).catch(() => [] as string[]);

// Keeps what replay files say about stored games and which clips exist for them
export async function syncLocalGameFiles(): Promise<void> {
  const replays = await folder("/lol-replays/v1/rofls/path", "Replays");
  for (const name of await names(replays)) {
    const gameId = replayGameId(name);
    if (gameId === null || !db.gameExists(gameId) || db.hasGameExtra(gameId, "rofl")) continue;
    const meta = readReplayMetadata(join(replays, name));
    if (meta) db.saveGameExtra(gameId, "rofl", meta);
  }

  const highlights = await highlightsFolder();
  const clips = new Map<number, string[]>();
  for (const name of (await names(highlights)).sort()) {
    const gameId = highlightGameId(name);
    if (gameId !== null) clips.set(gameId, [...(clips.get(gameId) ?? []), name]);
  }
  for (const [gameId, files] of clips) {
    if (JSON.stringify(db.getGameExtra(gameId, "highlights")) !== JSON.stringify(files)) {
      db.saveGameExtra(gameId, "highlights", files);
    }
  }
}
