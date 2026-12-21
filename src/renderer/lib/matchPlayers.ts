import type { ParsedParticipant } from "../../shared/api";
import { readRating } from "../../shared/opScore";

export { heroSentence, sidesOf, sum, teamOf } from "../../shared/match-insights";

export const scoreOf = (p: ParsedParticipant): number | null =>
  readRating(p.score_breakdown_json)?.score ?? p.score ?? null;

// The player the page was opened for: the account's own row, else any tracked account
export function homeOf(players: ParsedParticipant[], viewer: string | null | undefined) {
  return players.find((p) => p.puuid && p.puuid === viewer) ?? players.find((p) => p.isSelf);
}
