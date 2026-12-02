import { useEffect } from "react";
import { TIME_RANGES, TrendsView, type TimeRange } from "../components/TrendsView";
import { TrendsInsights } from "../components/TrendsInsights";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useIpc } from "../hooks/useIpc";
import { useViewState } from "../hooks/useViewState";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { useHistoryScopeQueue } from "../lib/historyScope";
import type { TrendsData } from "../lib/types";

export default function Trends() {
  const [activeAccountRaw] = useActiveAccount();
  const account = activeAccountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccountRaw;
  const [storedRange, setTimeRange] = useViewState<TimeRange>("trends.timeRange", "90d");
  // A range remembered from an older version no longer exists
  const timeRange = TIME_RANGES.some((range) => range.value === storedRange) ? storedRange : "90d";
  const scopedQueue = useHistoryScopeQueue();
  const { data, error, refetch } = useIpc<TrendsData>(
    () => window.api.getTrends(scopedQueue, account, timeRange, undefined),
    [scopedQueue, account, timeRange],
  );

  useEffect(() => {
    const unsub = window.api.onGamesUpdated(() => refetch());
    return unsub;
  }, [refetch]);

  return (
    <div className="flex flex-col gap-3">
      <TrendsView
        data={data}
        error={error}
        onRetry={refetch}
        timeRange={timeRange}
        setTimeRange={setTimeRange}
        matchups={<TrendsInsights queue={scopedQueue} account={account} range={timeRange} />}
      />
    </div>
  );
}
