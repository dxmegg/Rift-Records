import { useNavigate } from "react-router-dom";
import type { TierListRow } from "../../shared/api";
import { qualityMode, QUEUE_SCOPE_MAYHEM } from "../../shared/queues";
import { TIERS, TIER_MIN_GAMES, tierOf, tierPoints } from "../../shared/tiers";
import ChampionIcon from "../components/ChampionIcon";
import { EmptyState } from "../components/EmptyState";
import { Panel } from "../components/Panel";
import PatchSelect from "../components/PatchSelect";
import { QualityModeContext, useQualityMode } from "../components/QualityValue";
import { PageHeader } from "../components/SplashHero";
import { WinRate } from "../components/TrendRate";
import { Button } from "../components/ui/button";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useScopedIpc } from "../hooks/useIpc";
import { useViewState } from "../hooks/useViewState";
import { formatNumber } from "../lib/format";
import { useHistoryScopeQueue } from "../lib/historyScope";

function Champions({ rows }: { rows: TierListRow[] }) {
  const champData = useChampionData();
  const navigate = useNavigate();
  const mode = useQualityMode();
  return (
    <div className="flex min-w-0 flex-1 flex-wrap gap-1">
      {rows.map((row) => {
        const name = getChampionName(champData, row.championId);
        const rate = (row.wins / row.games) * 100;
        return (
          <button
            key={row.championId}
            type="button"
            title={`${name} · ${rate.toFixed(1)}% win rate · ${row.games} games`}
            onClick={() => navigate(`/champions/${row.championId}`)}
            className="flex w-16 flex-col items-center gap-0.5 rounded-tile py-1 tabular-nums hover:bg-white/[0.06]"
          >
            <ChampionIcon championId={row.championId} size={44} />
            <span className="text-[13px] font-semibold text-lol-text-bright">
              <WinRate rate={rate} games={row.games} mode={mode} />
            </span>
            <span className="text-[12px] text-lol-text">{formatNumber(row.games)}x</span>
          </button>
        );
      })}
    </div>
  );
}

export default function TierList() {
  const [patch, setPatch] = useViewState<string | undefined>("tiers.patch", undefined);
  // Modes are ranked separately; "All matches" has no single one, so it shows Mayhem
  const queue = useHistoryScopeQueue() ?? QUEUE_SCOPE_MAYHEM;
  const { data, loading, error, refetch } = useScopedIpc(
    () => window.api.getTierList(queue, patch),
    [queue, patch],
  );

  const sorted = [...(data ?? [])].sort(
    (a, b) => tierPoints(b.wins, b.games) - tierPoints(a.wins, a.games) || b.games - a.games,
  );
  const unranked = sorted
    .filter((row) => tierOf(row.wins, row.games) === null)
    .sort((a, b) => b.games - a.games);

  return (
    <QualityModeContext.Provider value={qualityMode(queue)}>
      <div className="flex w-full flex-col gap-[var(--theme-space-gap)]">
        <PageHeader
          title="Tier List"
          titleStyle="compact"
          subtitle="Every player in your saved games"
        />
        <div className="flex flex-wrap items-center gap-2">
          <PatchSelect value={patch} onChange={setPatch} />
        </div>

        {error ? (
          <div className="flex flex-wrap items-center justify-center gap-2 text-body text-lol-text">
            <p role="status">The tier list could not be loaded.</p>
            <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        ) : loading || !data ? (
          <EmptyState text="Loading…" variant="roomy" />
        ) : data.length === 0 ? (
          <EmptyState text="No saved games for the selected filters." variant="roomy" />
        ) : (
          <>
            {TIERS.map((tier) => {
              const rows = sorted.filter((row) => tierOf(row.wins, row.games) === tier);
              return (
                <Panel key={tier} variant="tile" className="flex items-center gap-3 p-2">
                  <span className="w-10 shrink-0 text-center text-section font-semibold text-lol-text-bright">
                    {tier}
                  </span>
                  {rows.length > 0 ? (
                    <Champions rows={rows} />
                  ) : (
                    <span className="py-3 text-caption text-fg-subtle">No champions</span>
                  )}
                </Panel>
              );
            })}
            {unranked.length > 0 && (
              <Panel variant="tile" className="p-3">
                <h2 className="mb-2 text-body font-semibold text-lol-text-bright">
                  Not enough games{" "}
                  <span className="text-caption font-normal text-lol-text">
                    fewer than {TIER_MIN_GAMES}
                  </span>
                </h2>
                <Champions rows={unranked} />
              </Panel>
            )}
          </>
        )}
      </div>
    </QualityModeContext.Provider>
  );
}
