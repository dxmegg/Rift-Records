export function riotIdKey(value: string): string {
  const [name, tag, ...rest] = value.trim().toLowerCase().split("#");
  return name && tag && rest.length === 0 ? `${name}#${tag}` : "";
}

// Names one player of a running game, also in saved recordings.
// shortcut: two nameless players on the same champion share a key, add the team if that shows up
export function livePlayerKey(p: {
  riotId: string;
  summonerName: string;
  championName: string;
}): string {
  return p.riotId || `${p.summonerName}|${p.championName}`;
}

export function uniqueMatch<T>(rows: readonly T[], predicate: (row: T) => boolean): T | undefined {
  const matches = rows.filter(predicate);
  return matches.length === 1 ? matches[0] : undefined;
}
