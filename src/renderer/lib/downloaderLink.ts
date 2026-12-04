// Opening the downloader with games to fetch again, from the scanner or the game inspector. The
// list rides in the router's navigation state (the window uses a HashRouter), not the address,
// where thousands of ids would not fit.

export const DOWNLOADER_PATH = "/wip/database-manager/downloader";

export type DownloaderLink = { gameIds: number[] };

export function downloaderLink(gameIds: readonly number[]): { state: DownloaderLink } {
  return { state: { gameIds: [...gameIds] } };
}

// The ids a link brought, or null when the page was opened some other way
export function readDownloaderLink(state: unknown): number[] | null {
  if (typeof state !== "object" || state === null || !("gameIds" in state)) return null;
  const ids = state.gameIds;
  return Array.isArray(ids) &&
    ids.length > 0 &&
    ids.every((id) => Number.isSafeInteger(id) && id > 0)
    ? (ids as number[])
    : null;
}
