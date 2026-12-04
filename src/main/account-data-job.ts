import * as db from "./db";
import { jobs } from "./jobs";
import type { JobContext } from "./jobs/engine";
import { getCurrentSummoner, isClientConnected } from "./lcu/connection";
import { readClientAccountData } from "./lcu/profile";
import { getProfileDataByRiotId, RiotApiError } from "./riot-api";
import {
  mergeAccountData,
  type AccountFromClient,
  type AccountFromRiot,
} from "../shared/account-data";
import type { AccountRefreshResult, ProfileRankedEntry, RankEntry } from "../shared/api";

// Account data for saved accounts, one after another: the Riot API for each (found by Riot ID,
// since its puuid differs from the client's) and the client for the account signed in to it.
// The log names accounts by number only.

const rank = (entry: ProfileRankedEntry | null): RankEntry | null =>
  entry
    ? {
        tier: entry.tier,
        division: entry.rank,
        leaguePoints: entry.leaguePoints,
        wins: entry.wins,
        losses: entry.losses,
      }
    : null;

async function fromRiot(account: db.SavedAccountData): Promise<AccountFromRiot | null> {
  if (!account.gameName || !account.tagLine || !account.platform) return null;
  const profile = await getProfileDataByRiotId(
    account.gameName,
    account.tagLine,
    account.platform,
    true,
  );
  if (!profile || "error" in profile) return null;
  return {
    summonerLevel: profile.summonerLevel,
    profileIconId: profile.profileIconId,
    rankedSolo: profile.leagueRead ? rank(profile.rankedSolo) : undefined,
    rankedFlex: profile.leagueRead ? rank(profile.rankedFlex) : undefined,
    mastery: profile.allMasteryChampions ?? null,
  };
}

const errorKind = (err: unknown) =>
  err instanceof RiotApiError
    ? `Riot API ${err.status}`
    : err instanceof Error
      ? err.name
      : "error";

export function refreshAccountData(puuids: string[] | null): Promise<AccountRefreshResult> {
  const accounts = db
    .listAccountData()
    .filter((account) => puuids === null || puuids.includes(account.puuid));
  return new Promise((resolve) => {
    const started = jobs.start({
      kind: "accounts",
      title: "Refresh account data",
      phases: [{ id: "accounts", label: "Accounts" }],
      writes: true,
      logFile: "database-manager",
      run: async (ctx) => {
        try {
          resolve(await refreshAll(ctx));
        } catch (err) {
          resolve({
            ok: false,
            reason: ctx.signal.aborted ? "stopped" : "failed",
            message: err instanceof Error ? err.message : String(err),
          });
          throw err;
        }
      },
    });
    if (!started.started) resolve({ ok: false, reason: "busy", message: started.by });
  });

  async function refreshAll(ctx: JobContext): Promise<AccountRefreshResult> {
    let signedIn: string | null = null;
    if (isClientConnected()) {
      try {
        signedIn = (await getCurrentSummoner()).puuid || null;
      } catch (err) {
        // Without the signed-in account the client part is skipped, as when it is closed
        console.warn("[accounts] current summoner unavailable:", err);
      }
    }
    if (!signedIn) ctx.log("info", "Client not running: challenges and honor skipped");
    let refreshed = 0;
    for (const [index, account] of accounts.entries()) {
      await ctx.checkpoint();
      const label = `Account ${index + 1} of ${accounts.length}`;
      ctx.step(label);
      ctx.progress({ done: index, total: accounts.length });
      let riot: AccountFromRiot | null = null;
      let riotNote = "no Riot ID";
      try {
        riot = await fromRiot(account);
        if (account.gameName) riotNote = riot ? "Riot API ok" : "Riot API has no such account";
      } catch (err) {
        // One account the API cannot answer does not stop the others; the log says why
        riotNote = errorKind(err);
      }
      const client: AccountFromClient | null =
        account.puuid === signedIn ? await readClientAccountData() : null;
      if (riot || client) {
        db.saveAccountData(
          account.puuid,
          mergeAccountData(db.getAccountData(account.puuid), riot, client, Date.now()),
        );
        refreshed++;
      }
      ctx.log(
        riot || client ? "info" : "warn",
        `${label}: ${riotNote}${client ? ", client ok" : ""}`,
      );
      ctx.counter("refreshed", "Refreshed", refreshed);
    }
    ctx.progress({ done: accounts.length, total: accounts.length });
    return { ok: true, refreshed, total: accounts.length };
  }
}
