// What the start-up catch-up of full match data does with a game it could not get.
// No imports, so a script can test this.

const DAY = 24 * 60 * 60 * 1000;

// later: throttled or down, says nothing about the game, ask again on a later poll
// next-round: may just not be written yet, ask again in the next round
// session: old, leave it until the app starts again
// set-aside: old and not there, stop asking for good (Restore older games undoes it)
export type FullDataMiss = "later" | "next-round" | "session" | "set-aside";

// `status` is the match history service's answer, null for any other failure
export function fullDataMiss(status: number | null, ageMs: number): FullDataMiss {
  if (status !== null && (status === 429 || status >= 500)) return "later";
  // Three days, so a game played while the app was off still gets its chance after a later start
  if (status === 404 && ageMs > 3 * DAY) return "set-aside";
  return ageMs > DAY ? "session" : "next-round";
}
