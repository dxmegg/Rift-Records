export const MAX_MATCH_NOTE = 4000;
export const MAX_MATCH_TAG_LENGTH = 32;
export const MAX_MATCH_TAGS = 8;

export interface MatchAnnotations {
  note: string;
  tags: string[];
}

export function matchTagKey(tag: string): string {
  return tag.trim().normalize("NFC").toLowerCase();
}

export function parseMatchAnnotations(value: unknown): MatchAnnotations | null {
  if (!value || typeof value !== "object" || !("note" in value) || !("tags" in value)) return null;
  const { note, tags } = value;
  if (typeof note !== "string" || note.length > MAX_MATCH_NOTE || !Array.isArray(tags)) return null;
  if (tags.length > MAX_MATCH_TAGS) return null;
  const unique = new Map<string, string>();
  for (const tag of tags) {
    if (typeof tag !== "string" || tag.length > MAX_MATCH_TAG_LENGTH || /[\r\n,]/.test(tag))
      return null;
    const key = matchTagKey(tag);
    if (key && !unique.has(key)) unique.set(key, tag.trim());
  }
  return { note: note.trim() ? note : "", tags: [...unique.values()] };
}
