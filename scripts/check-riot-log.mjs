// node --no-warnings scripts/check-riot-log.mjs
import assert from "node:assert/strict";
import { redactRiotPath } from "../src/shared/redact-riot-path.ts";

// redactRiotPath: no player id survives, the endpoint stays
const puuid = "AbC-123_xyz";
const cases = [
  `https://proxy.example/proxy/lol/summoner/v4/summoners/by-puuid/${puuid}?platform=eun1`,
  `https://europe.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent("Zażółć Gęś")}/${encodeURIComponent("EUNE")}`,
  `https://eun1.api.riotgames.com/lol/league/v4/entries/by-summoner/SUMM-ID-42`,
  `https://eun1.api.riotgames.com/lol/champion-mastery/v4/scores/by-puuid/${puuid}`,
];
const redacted = cases.map(redactRiotPath);
for (const text of redacted) {
  for (const secret of [puuid, "Za%C5%BC", "EUNE", "SUMM-ID-42"]) {
    assert.ok(!text.includes(secret), `${secret} left in ${text}`);
  }
}
assert.equal(
  redacted[0],
  "https://proxy.example/proxy/lol/summoner/v4/summoners/by-puuid/<puuid>?platform=eun1",
);
assert.equal(
  redacted[1],
  "https://europe.api.riotgames.com/riot/account/v1/accounts/by-riot-id/<riot-id>",
);
assert.equal(
  redacted[2],
  "https://eun1.api.riotgames.com/lol/league/v4/entries/by-summoner/<summoner>",
);
const plain = "https://europe.api.riotgames.com/lol/match/v5/matches/EUN1_123";
assert.equal(redactRiotPath(plain), plain);

console.log("riot log checks passed");
