// A legacy Riot match can name an account absent from this library. A Riot ID
// alone cannot establish that its owner is a particular saved account.
export const UNRESOLVED_RIOT_GAME = `g.source = 'riot-sync' AND g.puuid != ''
  AND NOT EXISTS (SELECT 1 FROM summoner s WHERE s.puuid = g.puuid)`;
