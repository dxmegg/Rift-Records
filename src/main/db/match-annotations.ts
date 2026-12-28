import { db } from "../db";
import {
  MAX_MATCH_TAGS,
  matchTagKey,
  parseMatchAnnotations,
  type MatchAnnotations,
} from "../../shared/match-annotations";

function checkGameId(gameId: number): void {
  if (!Number.isSafeInteger(gameId) || gameId <= 0) throw new Error("Invalid match ID.");
}

export function getMatchAnnotations(gameId: number): MatchAnnotations {
  checkGameId(gameId);
  const note = db.prepare("SELECT note FROM match_notes WHERE game_id = ? LIMIT 1").get(gameId) as
    | { note: string }
    | undefined;
  const tags = db
    .prepare("SELECT name FROM match_tags WHERE game_id = ? ORDER BY tag_key LIMIT ?")
    .all(gameId, MAX_MATCH_TAGS) as { name: string }[];
  return { note: note?.note ?? "", tags: tags.map(({ name }) => name) };
}

export function getMatchTags(): { key: string; name: string }[] {
  return db
    .prepare(
      "SELECT tag_key AS key, MIN(name) AS name FROM match_tags GROUP BY tag_key ORDER BY tag_key LIMIT 1000",
    )
    .all() as { key: string; name: string }[];
}

export function saveMatchAnnotations(gameId: number, input: unknown): MatchAnnotations {
  checkGameId(gameId);
  const annotations = parseMatchAnnotations(input);
  if (!annotations) throw new Error("Invalid match note or tags.");
  db.transaction(() => {
    if (!db.prepare("SELECT game_id FROM games WHERE game_id = ? LIMIT 1").get(gameId))
      throw new Error("This match is no longer in the database.");
    if (annotations.note) {
      db.prepare("INSERT OR REPLACE INTO match_notes (game_id, note) VALUES (?, ?)").run(
        gameId,
        annotations.note,
      );
    } else {
      db.prepare("DELETE FROM match_notes WHERE game_id = ?").run(gameId);
    }
    db.prepare("DELETE FROM match_tags WHERE game_id = ?").run(gameId);
    const insert = db.prepare("INSERT INTO match_tags (game_id, tag_key, name) VALUES (?, ?, ?)");
    for (const tag of annotations.tags) insert.run(gameId, matchTagKey(tag), tag);
  })();
  return annotations;
}
