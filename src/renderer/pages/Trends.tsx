import { TIME_RANGES, TrendsView, type TimeRange } from "../components/TrendsView";
import { Augments } from "../components/trends/Augments";
import { TrendsInsights } from "../components/TrendsInsights";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useIpc } from "../hooks/useIpc";
import { useViewState } from "../hooks/useViewState";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { useHistoryScopeQueue } from "../lib/historyScope";
import type { TrendsData } from "../lib/types";
import { QualityModeContext } from "../components/QualityValue";
import {
  isAugmentQueue,
  qualityMode,
  QUEUE_SCOPE_ARENA,
  QUEUE_SCOPE_MAYHEM,
} from "../../shared/queues";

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

  // Every scope with augments: all games, Mayhem, Arena or one of their queues
  const hasAugments =
    scopedQueue == null ||
    scopedQueue === QUEUE_SCOPE_MAYHEM ||
    scopedQueue === QUEUE_SCOPE_ARENA ||
    isAugmentQueue(scopedQueue);

  return (
    <div className="flex flex-col gap-3">
      <QualityModeContext.Provider value={qualityMode(scopedQueue)}>
        <TrendsView
          data={data}
          error={error}
          onRetry={refetch}
          timeRange={timeRange}
          setTimeRange={setTimeRange}
          augments={
            hasAugments ? (
              <Augments queue={scopedQueue} account={account} range={timeRange} />
            ) : null
          }
          matchups={<TrendsInsights queue={scopedQueue} account={account} range={timeRange} />}
          queue={scopedQueue}
        />
      </QualityModeContext.Provider>
    </div>
  );
}
