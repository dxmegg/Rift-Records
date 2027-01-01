import { useEffect, useState } from "react";
import type { AccountListItem, HomeAccountFilter, HomeTimePeriod } from "../../shared/api";
import { HomeDashboard } from "../components/HomeDashboard";
import { HomeDownloadStatus } from "../components/HomeDownloadStatus";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useScopedIpc } from "../hooks/useIpc";
import { getAccountsWithData } from "../hooks/useChampions";
import { useViewState } from "../hooks/useViewState";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { useScopedQueue } from "../lib/historyScope";

export default function Home() {
  const [activeAccountRaw] = useActiveAccount();
  const account: HomeAccountFilter =
    activeAccountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccountRaw;
  const [timePeriod, setTimePeriod] = useViewState<HomeTimePeriod>("home.timePeriod", "30d");
  const [localQueue, setQueue] = useViewState<number | undefined>("home.queue", undefined);
  const queue = useScopedQueue(localQueue);
  const period = useScopedIpc(
    () => window.api.getHomeDashboard(account, timePeriod, queue),
    [account, queue, timePeriod],
    true,
    { resource: "home", keepPreviousData: true, enabled: timePeriod !== "full" },
  );
  const full = useScopedIpc(
    () => window.api.getHomeDashboard(account, "full", queue),
    [account, queue, "full"],
    true,
    { resource: "home", keepPreviousData: false },
  );
  const {
    data: dashboard,
    loading,
    isFetching,
    isPlaceholderData,
    error,
    refetch,
  } = timePeriod === "full" ? full : period;
  const [savedAccounts, setSavedAccounts] = useState<AccountListItem[]>([]);

  useEffect(() => {
    getAccountsWithData()
      .then(setSavedAccounts)
      .catch(() => setSavedAccounts([]));
  }, []);

  return (
    <>
      <HomeDownloadStatus />
      <HomeDashboard
        account={account}
        queue={queue}
        onQueueChange={setQueue}
        timePeriod={timePeriod}
        onTimePeriodChange={setTimePeriod}
        dashboard={dashboard}
        loading={loading}
        refreshing={isFetching && isPlaceholderData}
        failed={error !== null && !loading}
        onRetry={() => void refetch()}
        full={full.data}
        fullError={full.error}
        refetchFull={full.refetch}
        savedAccounts={savedAccounts}
      />
    </>
  );
}
