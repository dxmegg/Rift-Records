import type { ChampionSkin } from "./api";

// A path inside the game files, as CommunityDragon serves it
export const gameDataUrl = (iconPath: string): string =>
  `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/${iconPath
    .replace("/lol-game-data/assets/", "")
    .toLowerCase()}`;

// The skins of one CommunityDragon champion file; entries without splash art are left out
export function mapChampionSkins(data: any): ChampionSkin[] {
  const skins: ChampionSkin[] = [];
  for (const skin of data?.skins ?? []) {
    if (!Number.isSafeInteger(skin?.id) || !skin.splashPath || !skin.uncenteredSplashPath) continue;
    skins.push({
      num: skin.id % 1000,
      name: String(skin.name ?? ""),
      splash: gameDataUrl(skin.uncenteredSplashPath),
      centered: gameDataUrl(skin.splashPath),
    });
  }
  return skins;
}

// HD base splash (2560 px wide) from the League wiki, for page headers: Riot's own files stop at
// 1215x717. Not every champion has one, so callers keep the Data Dragon splash as the fallback.
export const HD_SPLASH_URL = (name: string): string => {
  const file = `${encodeURIComponent(name.replaceAll(" ", "_"))}_OriginalSkin_HD.jpg`;
  return `https://wiki.leagueoflegends.com/en-us/images/thumb/${file}/2560px-${file}`;
};
