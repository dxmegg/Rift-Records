import { TIME_RANGES, TrendsView, type TimeRange, type TrendsTab } from "../components/TrendsView";
import { PatchComparison } from "../components/trends/PatchComparison";
import { AccountComparison } from "../components/trends/AccountComparison";
import { Augments } from "../components/trends/Augments";
import { DeathSummaryView } from "../components/DeathSummaryView";
import { KillMap } from "../components/KillMap";
import { TrendsInsights } from "../components/TrendsInsights";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useScopedIpc } from "../hooks/useIpc";
import { useViewState } from "../hooks/useViewState";
import { TRENDS_RANGE_DAYS } from "../../shared/trendsRange";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { modeHasAugments } from "../lib/dataMode";
import { useActiveMode } from "../hooks/useActiveMode";
import { useHistoryScopeQueue } from "../lib/historyScope";
import type { TrendsData } from "../lib/types";
import { QualityModeContext } from "../components/QualityValue";
import { qualityMode } from "../../shared/queues";
import { StatsScope } from "../components/StatsScope";

export default function Trends() {
  const [activeAccountRaw] = useActiveAccount();
  const account = activeAccountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccountRaw;
  const [tab, setTab] = useViewState<TrendsTab>("trends.tab", "overview");
  const comparing = tab === "patches" || tab === "accounts";
  const [storedRange, setTimeRange] = useViewState<TimeRange>("trends.timeRange", "90d");
  // A range remembered from an older version no longer exists
  const timeRange = TIME_RANGES.some((range) => range.value === storedRange) ? storedRange : "90d";
  const [mode] = useActiveMode();
  const scopedQueue = useHistoryScopeQueue();
  // undefined is "all": a remembered choice comes back that way
  const [deathChampion, setDeathChampion] = useViewState<number | undefined>(
    "trends.deathChampion",
    undefined,
  );
  const { data, error, refetch, isFetching, isPlaceholderData } = useScopedIpc<TrendsData | null>(
    () =>
      comparing
        ? Promise.resolve(null)
        : window.api.getTrends(scopedQueue, account, timeRange, undefined),
    comparing ? [tab] : [scopedQueue, account, timeRange],
    !comparing,
    { resource: "trends", keepPreviousData: true },
  );

  const deathFilter = {
    queue: scopedQueue,
    account,
    days: TRENDS_RANGE_DAYS[timeRange],
    championId: deathChampion ?? null,
  };

  return (
    <div className="flex flex-col gap-3">
      {tab !== "accounts" && (
        <StatsScope
          account={account}
          queue={scopedQueue}
          period={
            comparing
              ? "Full patches"
              : (TIME_RANGES.find((range) => range.value === timeRange)?.label ?? timeRange)
          }
        />
      )}
      <QualityModeContext.Provider value={qualityMode(scopedQueue)}>
        <TrendsView
          data={data}
          error={error}
          onRetry={refetch}
          refreshing={isFetching && isPlaceholderData}
          timeRange={timeRange}
          setTimeRange={setTimeRange}
          storedTab={tab}
          setTab={setTab}
          patches={<PatchComparison account={account} queue={scopedQueue} />}
          accounts={<AccountComparison range={timeRange} />}
          augments={
            modeHasAugments(mode) ? (
              <Augments queue={scopedQueue} account={account} range={timeRange} />
            ) : null
          }
          deaths={
            <>
              <DeathSummaryView
                filter={deathFilter}
                onChampion={(id) => setDeathChampion(id ?? undefined)}
              />
              <KillMap filter={deathFilter} />
            </>
          }
          matchups={<TrendsInsights queue={scopedQueue} account={account} range={timeRange} />}
          queue={scopedQueue}
        />
      </QualityModeContext.Provider>
    </div>
  );
}
