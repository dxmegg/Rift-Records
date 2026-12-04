import type { MasteryChampion, RankEntry } from "./api";

// What the app keeps about each saved account (summoner table, schema v36): the Riot API part for
// every account, the client part only for the account signed in to the League client

export interface AccountChallenges {
  level: string;
  points: number;
  percentile: number | null;
}

export interface AccountHonor {
  level: number;
  checkpoint: number;
}

export interface AccountData {
  summonerLevel: number | null;
  profileIconId: number | null;
  rankedSolo: RankEntry | null;
  rankedFlex: RankEntry | null;
  masteryTop: MasteryChampion[] | null;
  masteryFull: MasteryChampion[] | null;
  challenges: AccountChallenges | null;
  honor: AccountHonor | null;
  riotDataAt: number | null;
  clientDataAt: number | null;
}

export type SavedAccountData = AccountData & {
  puuid: string;
  gameName: string | null;
  tagLine: string | null;
  platform: string | null;
  // Same count as the account pickers: imports from search do not count
  games: number;
  lastSyncAt: number | null;
};

export const EMPTY_ACCOUNT_DATA: AccountData = {
  summonerLevel: null,
  profileIconId: null,
  rankedSolo: null,
  rankedFlex: null,
  masteryTop: null,
  masteryFull: null,
  challenges: null,
  honor: null,
  riotDataAt: null,
  clientDataAt: null,
};

// The Riot API's shape; the client's list arrives already as MasteryChampion
export interface RiotMastery {
  championId: number;
  championLevel: number;
  championPoints: number;
}

export interface AccountFromRiot {
  summonerLevel: number | null;
  profileIconId: number | null;
  // null: the league list came back without this queue (unranked); undefined: it was not read
  rankedSolo: RankEntry | null | undefined;
  rankedFlex: RankEntry | null | undefined;
  mastery: RiotMastery[] | null;
}

export interface AccountFromClient {
  challenges: AccountChallenges | null;
  honor: AccountHonor | null;
  mastery: MasteryChampion[] | null;
}

const TOP_MASTERY = 5;

const byPoints = (list: MasteryChampion[]) => [...list].sort((a, b) => b.points - a.points);

// A source that did not answer (null) or lacks a value keeps the stored one; each source's date
// moves only when that source answered
export function mergeAccountData(
  stored: AccountData,
  fromRiot: AccountFromRiot | null,
  fromClient: AccountFromClient | null,
  now: number,
): AccountData {
  const riotMastery =
    fromRiot?.mastery?.map((m) => ({
      championId: m.championId,
      level: m.championLevel,
      points: m.championPoints,
    })) ?? null;
  const newMastery = riotMastery ?? fromClient?.mastery ?? null;
  const masteryFull = newMastery ? byPoints(newMastery) : stored.masteryFull;
  return {
    summonerLevel: fromRiot?.summonerLevel ?? stored.summonerLevel,
    profileIconId: fromRiot?.profileIconId ?? stored.profileIconId,
    rankedSolo: fromRiot?.rankedSolo === undefined ? stored.rankedSolo : fromRiot.rankedSolo,
    rankedFlex: fromRiot?.rankedFlex === undefined ? stored.rankedFlex : fromRiot.rankedFlex,
    masteryFull,
    masteryTop: newMastery ? (masteryFull?.slice(0, TOP_MASTERY) ?? null) : stored.masteryTop,
    challenges: fromClient?.challenges ?? stored.challenges,
    honor: fromClient?.honor ?? stored.honor,
    riotDataAt: fromRiot ? now : stored.riotDataAt,
    clientDataAt: fromClient ? now : stored.clientDataAt,
  };
}
