// Logs keep the endpoint and drop the player: the path segments after by-puuid, by-riot-id (name
// and tag) and by-summoner become placeholders
export function redactRiotPath(url: string): string {
  return url
    .replace(/\/by-puuid\/[^/?#]+/g, "/by-puuid/<puuid>")
    .replace(/\/by-riot-id\/[^/?#]+\/[^/?#]+/g, "/by-riot-id/<riot-id>")
    .replace(/\/by-summoner\/[^/?#]+/g, "/by-summoner/<summoner>");
}
