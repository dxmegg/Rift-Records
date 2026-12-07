export function riotIdKey(value: string): string {
  const [name, tag, ...rest] = value.trim().toLowerCase().split("#");
  return name && tag && rest.length === 0 ? `${name}#${tag}` : "";
}

export function uniqueMatch<T>(rows: readonly T[], predicate: (row: T) => boolean): T | undefined {
  const matches = rows.filter(predicate);
  return matches.length === 1 ? matches[0] : undefined;
}
