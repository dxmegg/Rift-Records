// Opening the downloader with games to fetch again, from the scanner or the game inspector. The
// list rides in the router's navigation state (the window uses a HashRouter), not the address,
// where thousands of ids would not fit.

export const DOWNLOADER_PATH = "/wip/database-manager/downloader";

// from: the page that sent the games, named in the note on the downloader
export type DownloaderLink = { gameIds: number[]; from: string };

export function downloaderLink(
  gameIds: readonly number[],
  from: string,
): { state: DownloaderLink } {
  return { state: { gameIds: [...gameIds], from } };
}

// One account to check for missing games: the downloader opens with it picked
export function accountDownloaderLink(
  puuid: string,
  from: string,
): { state: { puuid: string; from: string } } {
  return { state: { puuid, from } };
}

export function readAccountLink(state: unknown): { puuid: string; from: string | null } | null {
  if (typeof state !== "object" || state === null || !("puuid" in state)) return null;
  if (typeof state.puuid !== "string" || state.puuid === "") return null;
  const from = "from" in state && typeof state.from === "string" ? state.from : null;
  return { puuid: state.puuid, from };
}

// The ids a link brought and who sent them, or null when the page was opened some other way
export function readDownloaderLink(state: unknown): { ids: number[]; from: string | null } | null {
  if (typeof state !== "object" || state === null || !("gameIds" in state)) return null;
  const ids = state.gameIds;
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    !ids.every((id) => Number.isSafeInteger(id) && id > 0)
  )
    return null;
  const from = "from" in state && typeof state.from === "string" ? state.from : null;
  return { ids: ids as number[], from };
}
