import { useState } from "react";
import { LADDER_SITE_URL, riotIdKey } from "../../shared/ladder";
import type { LadderPeriod } from "../../shared/ladder";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { LadderFilters, useLadderMode } from "../components/ladder/Filters";
import { Records, recordSummary } from "../components/ladder/Records";
import { StatHeader } from "../components/StatHeader";
import { getAccountsWithData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";

// Records of every player in the online ranking; Personal Best (/records) is the local page
export default function OnlineRecords() {
  const [mode, setMode] = useLadderMode();
  const [period, setPeriod] = useState<LadderPeriod>("all");
  // Scoped to the filters, so one selection's numbers never show under another's label
  const { data, loading, error, refetch } = useIpc(
    () => window.api.getLadderRecords(period, mode),
    [period, mode],
    false,
    `${mode}:${period}`,
  );
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };
  // Only marks rows: the records stay readable if the accounts cannot be listed
  const { data: accounts } = useIpc(getAccountsWithData, [], false);
  const own = new Set(
    (accounts ?? []).flatMap((a) =>
      a.gameName && a.tagLine ? [riotIdKey(a.gameName, a.tagLine)] : [],
    ),
  );

  let body;
  if (loading) body = <EmptyState text="Loading records..." variant="roomy" />;
  else if (error && !data) {
    body = (
      <div className="flex flex-col items-center gap-3">
        <EmptyState text="Could not load the records." variant="roomy" className="w-full" />
        <FilterChip onClick={refetch}>Retry</FilterChip>
      </div>
    );
  } else if (!data) {
    body = <EmptyState text="Records are not available in this build." variant="roomy" />;
  } else
    body = <Records key={`${mode}:${period}`} data={data} own={own} mode={mode} period={period} />;

  return (
    <div className="space-y-4">
      <StatHeader
        large
        variant="inline"
        titleSpacing="normal"
        compactSubtitle
        stats={recordSummary(data)}
        championId={data?.records.points?.[0]?.championId}
        title="Records"
        subtitle={`Online ${mode === "aram" ? "ARAM" : "ARAM Mayhem"} records`}
        artKey="Jinx"
        chips={<LadderFilters mode={mode} onMode={setMode} period={period} onPeriod={setPeriod} />}
        actions={
          <div className="flex items-center gap-2">
            <FilterChip onClick={refresh}>{refreshing ? "Refreshing..." : "Refresh"}</FilterChip>
            <a
              href={`${LADDER_SITE_URL}/#records?period=${period}&mode=${mode}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-item border border-line bg-lol-card px-3 py-1 text-caption font-medium text-lol-text hover:bg-card-active hover:text-lol-text-bright"
            >
              Open website
            </a>
          </div>
        }
      />
      {error && data && (
        <p role="alert" className="text-caption text-fg-subtle">
          Could not refresh the records. Showing the last loaded ones.
        </p>
      )}
      {body}
    </div>
  );
}
