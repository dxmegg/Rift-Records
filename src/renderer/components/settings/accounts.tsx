import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { useActiveAccount } from "../../hooks/useActiveAccount";
import { getAccountsWithData, invalidateAccountsCache } from "../../hooks/useChampions";
import { ALL_ACCOUNTS_SENTINEL } from "../../lib/accountsEvent";
import { AccountCard, Button, RemoveButton, Section, Switch } from "./parts";
import { SearchInput } from "../SearchInput";

// From this many accounts the list gets a search field
export const ACCOUNT_SEARCH_FROM = 12;

export function useAccountSettings() {
  const [savedSummoners, setSavedSummoners] = useState<
    Array<{
      puuid: string;
      game_name: string | null;
      tag_line: string | null;
      profile_icon: number | null;
      updated_at: number;
      games: number;
    }>
  >([]);
  const [confirmDeleteSummoner, setConfirmDeleteSummoner] = useState<string | null>(null);
  const [hiddenAccounts, setHiddenAccounts] = useState<Set<string>>(new Set());
  const [activeAccount, setActiveAccount] = useActiveAccount();
  const [summonerStatus, setSummonerStatus] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [regions, setRegions] = useState<Record<string, string>>({});

  useEffect(() => {
    window.api
      .getSetting("hidden_accounts")
      .then((off) => {
        setHiddenAccounts(new Set(off ? (JSON.parse(off) as string[]) : []));
        setLoaded(true);
      })
      .catch((err: unknown) => {
        console.error("Could not load the settings:", err);
        setFailed(true);
      });
  }, []);

  const refreshSavedSummoners = useCallback(async () => {
    if (typeof window.api.getSavedSummoners !== "function") {
      console.warn(
        "[settings] getSavedSummoners is not available yet — restart the app so the new preload loads",
      );
      setSummonerStatus(
        "Saved accounts is a new feature — restart the application for it to become available.",
      );
      return [];
    }
    const list = await window.api.getSavedSummoners();
    setSavedSummoners(list);
    // The saved list has no region; a failure here only leaves the region out
    void getAccountsWithData()
      .then((accounts) =>
        setRegions(
          Object.fromEntries(
            accounts.flatMap((a) => (a.platform ? [[a.puuid, a.platform.toUpperCase()]] : [])),
          ),
        ),
      )
      .catch((err: unknown) => console.warn("Failed to load account regions:", err));
    return list;
  }, []);

  useEffect(() => {
    void refreshSavedSummoners().catch((err: unknown) => {
      console.error("Failed to load saved accounts:", err);
      setSummonerStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    });
  }, [refreshSavedSummoners]);

  const handleDeleteSummoner = useCallback(
    async (puuid: string) => {
      setConfirmDeleteSummoner(null);
      setSummonerStatus(null);
      if (typeof window.api.deleteSummoner !== "function") {
        setSummonerStatus("Delete account is not available yet — restart the application.");
        return;
      }
      try {
        // A backup taken first can run for half a minute
        setSummonerStatus("Working...");
        const result = await window.api.deleteSummoner(puuid);
        if ("cancelled" in result) {
          setSummonerStatus(result.error ?? null);
          return;
        }
        if (puuid === activeAccount) setActiveAccount(ALL_ACCOUNTS_SENTINEL);
        setSummonerStatus(
          `Deleted account: ${result.deletedGames} ${result.deletedGames === 1 ? "game" : "games"} removed, ${result.deletedTrackedRows} tracked ${result.deletedTrackedRows === 1 ? "row" : "rows"} removed`,
        );
        await refreshSavedSummoners();
      } catch (err) {
        console.error("[delete] error", err);
        setSummonerStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [refreshSavedSummoners, activeAccount, setActiveAccount],
  );

  const handleAccountToggle = useCallback(
    async (puuid: string) => {
      const next = new Set(hiddenAccounts);
      if (!next.delete(puuid)) next.add(puuid);
      setHiddenAccounts(next);
      await window.api.setSetting("hidden_accounts", JSON.stringify([...next]));
      invalidateAccountsCache();
      // A hidden account can't stay the one being looked at
      if (next.has(activeAccount)) setActiveAccount(ALL_ACCOUNTS_SENTINEL);
    },
    [hiddenAccounts, activeAccount, setActiveAccount],
  );

  return {
    loaded,
    failed,
    savedSummoners,
    regions,
    confirmDeleteSummoner,
    setConfirmDeleteSummoner,
    hiddenAccounts,
    summonerStatus,
    handleDeleteSummoner,
    handleAccountToggle,
  };
}

export function AccountsSections({
  settings,
}: {
  settings: ReturnType<typeof useAccountSettings>;
}) {
  const {
    savedSummoners,
    regions,
    confirmDeleteSummoner,
    setConfirmDeleteSummoner,
    hiddenAccounts,
    summonerStatus,
    handleDeleteSummoner,
    handleAccountToggle,
  } = settings;
  const [accountSearch, setAccountSearch] = useState("");

  return (
    <>
      <Section
        title="Saved accounts"
        action={
          <Link to="/tools/repair" className="text-body text-lol-crimson-bright hover:underline">
            Merge duplicates in Repair Center ›
          </Link>
        }
        className="lg:col-span-2"
      >
        <p className="text-body text-lol-text mb-4">
          The switch shows or hides an account's games everywhere; nothing is removed. Deleting one
          removes its summoner row and every game stored for it; games still owned by another saved
          account are kept.
        </p>
        {savedSummoners.length === 0 ? (
          <p className="text-body text-lol-text">No saved accounts yet.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {savedSummoners.length >= ACCOUNT_SEARCH_FROM && (
              <SearchInput
                className="col-span-full w-64"
                placeholder="Search accounts"
                value={accountSearch}
                onChange={(event) => setAccountSearch(event.target.value)}
              />
            )}
            {savedSummoners.map((summoner, index) => {
              const name =
                summoner.game_name && summoner.tag_line
                  ? `${summoner.game_name}#${summoner.tag_line}`
                  : (summoner.game_name ?? summoner.puuid);
              if (!name.toLowerCase().includes(accountSearch.trim().toLowerCase())) return null;
              const confirming = confirmDeleteSummoner === summoner.puuid;
              const shown = !hiddenAccounts.has(summoner.puuid);
              const shownCount = savedSummoners.filter(
                (other) => !hiddenAccounts.has(other.puuid),
              ).length;
              return (
                <AccountCard
                  artKey={["Ashe", "Thresh", "Katarina"][index % 3]}
                  key={summoner.puuid}
                  icon={summoner.profile_icon}
                  name={name}
                  dimmed={!shown}
                  detail={
                    confirming
                      ? "Delete all its data?"
                      : `${regions[summoner.puuid] ? `${regions[summoner.puuid]} · ` : ""}${summoner.games} game${summoner.games === 1 ? "" : "s"}${shown ? "" : " · hidden"}`
                  }
                >
                  {confirming ? (
                    <>
                      <Button
                        variant="destructive"
                        className="!h-7 !px-2"
                        onClick={() => void handleDeleteSummoner(summoner.puuid)}
                      >
                        Delete
                      </Button>
                      <Button
                        variant="neutral"
                        className="!h-7 !px-2"
                        onClick={() => setConfirmDeleteSummoner(null)}
                      >
                        Cancel
                      </Button>
                    </>
                  ) : (
                    // Wide gap, so a slip off the switch does not land on delete
                    <span className="flex w-full items-center gap-6">
                      <span className="mr-auto text-caption text-lol-text-bright">Show games</span>
                      {/* Hiding the last one would empty every page */}
                      <Switch
                        label={`Show data from ${name}`}
                        checked={shown}
                        disabled={shown && shownCount === 1}
                        onChange={() => void handleAccountToggle(summoner.puuid)}
                      />
                      <RemoveButton
                        label={`Delete ${name} and its games`}
                        onClick={() => setConfirmDeleteSummoner(summoner.puuid)}
                      />
                    </span>
                  )}
                </AccountCard>
              );
            })}
          </div>
        )}
        {summonerStatus && <p className="mt-3 text-body text-lol-text">{summonerStatus}</p>}
      </Section>
    </>
  );
}
