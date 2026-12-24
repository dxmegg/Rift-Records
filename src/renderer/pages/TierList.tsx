import { useNavigate } from "react-router-dom";
import type { TierListRow } from "../../shared/api";
import { qualityMode, QUEUE_SCOPE_MAYHEM } from "../../shared/queues";
import { TIERS, TIER_MIN_GAMES, tierOf, tierPoints } from "../../shared/tiers";
import ChampionIcon from "../components/ChampionIcon";
import { EmptyState } from "../components/EmptyState";
import { Panel } from "../components/Panel";
import PatchSelect from "../components/PatchSelect";
import { QualityModeContext, useQualityMode } from "../components/QualityValue";
import { SearchInput } from "../components/SearchInput";
import { PageHeader } from "../components/SplashHero";
import { WinRate } from "../components/TrendRate";
import { Button } from "../components/ui/button";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useScopedIpc } from "../hooks/useIpc";
import { useViewState } from "../hooks/useViewState";
import { useSplashSrc } from "../hooks/useSplashSrc";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { formatNumber } from "../lib/format";
import { useHistoryScopeQueue } from "../lib/historyScope";

const gamesText = (games: number) => `${formatNumber(games)} ${games === 1 ? "game" : "games"}`;

function Champions({ rows }: { rows: TierListRow[] }) {
  const champData = useChampionData();
  const navigate = useNavigate();
  const mode = useQualityMode();
  return (
    <div data-surface="operate" className="flex min-w-0 flex-1 flex-wrap content-start gap-1">
      {rows.map((row) => {
        const name = getChampionName(champData, row.championId);
        const rate = (row.wins / row.games) * 100;
        return (
          <button
            key={row.championId}
            type="button"
            title={`${name} · ${rate.toFixed(1)}% win rate · ${gamesText(row.games)}`}
            onClick={() => navigate(`/champions/${row.championId}`)}
            className="flex w-16 flex-col items-center gap-0.5 rounded-tile py-1 tabular-nums hover:bg-white/[0.06]"
          >
            <ChampionIcon championId={row.championId} size={44} />
            <span className="text-caption font-semibold text-lol-text-bright">
              <WinRate rate={rate} games={row.games} mode={mode} />
            </span>
            <span className="text-label text-lol-text">{gamesText(row.games)}</span>
          </button>
        );
      })}
    </div>
  );
}

// The top tier, and then the next one, get more room than the rest
function SplashCard({ row }: { row: TierListRow }) {
  const champData = useChampionData();
  const navigate = useNavigate();
  const mode = useQualityMode();
  const key = champData[row.championId]?.key;
  const src = useSplashSrc(key, key && CHAMPION_SPLASH_URL(key));
  return (
    <button
      type="button"
      onClick={() => navigate(`/champions/${row.championId}`)}
      className="on-art relative flex h-36 flex-col justify-end overflow-hidden rounded-card border border-line bg-lol-card p-3 text-left hover:border-line-hover"
    >
      {src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover object-[50%_20%]"
        />
      )}
      <span className="absolute inset-0 bg-[linear-gradient(180deg,transparent_30%,color-mix(in_srgb,var(--theme-bg)_92%,transparent))]" />
      <span className="relative line-clamp-2 text-body leading-tight font-semibold text-lol-text-bright">
        {getChampionName(champData, row.championId)}
      </span>
      <span className="relative flex items-baseline justify-between gap-2 tabular-nums">
        <span className="text-title font-semibold">
          <WinRate rate={(row.wins / row.games) * 100} games={row.games} mode={mode} />
        </span>
        <span className="text-caption text-lol-text-bright/80">{gamesText(row.games)}</span>
      </span>
    </button>
  );
}

function Rows({ rows }: { rows: TierListRow[] }) {
  const champData = useChampionData();
  const navigate = useNavigate();
  const mode = useQualityMode();
  return (
    <div
      data-surface="operate"
      className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-2"
    >
      {rows.map((row) => (
        <button
          key={row.championId}
          type="button"
          onClick={() => navigate(`/champions/${row.championId}`)}
          className="flex min-w-0 items-center gap-2.5 rounded-tile border border-line bg-black/25 p-2 text-left tabular-nums hover:border-line-hover"
        >
          <ChampionIcon championId={row.championId} size={40} />
          <span className="min-w-0">
            <span className="line-clamp-2 text-caption leading-tight font-semibold text-lol-text-bright">
              {getChampionName(champData, row.championId)}
            </span>
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-caption font-semibold">
                <WinRate rate={(row.wins / row.games) * 100} games={row.games} mode={mode} />
              </span>
              <span className="text-label text-lol-text">{gamesText(row.games)}</span>
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

export default function TierList() {
  const [patch, setPatch] = useViewState<string | undefined>("tiers.patch", undefined);
  const [search, setSearch] = useViewState("tiers.search", "");
  const champData = useChampionData();
  // Modes are ranked separately; "All matches" has no single one, so it shows Mayhem
  const queue = useHistoryScopeQueue() ?? QUEUE_SCOPE_MAYHEM;
  const { data, loading, error, refetch } = useScopedIpc(
    () => window.api.getTierList(queue, patch),
    [queue, patch],
  );

  const query = search.trim().toLowerCase();
  const found = (data ?? []).filter((row) =>
    getChampionName(champData, row.championId).toLowerCase().includes(query),
  );
  const sorted = found.sort(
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
        <div data-surface="operate" className="flex flex-wrap items-center gap-2">
          <PatchSelect value={patch} onChange={setPatch} />
          <SearchInput
            className="ml-auto w-64"
            placeholder="Search champions"
            aria-label="Search champions"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {error && !data ? (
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
        ) : sorted.length === 0 ? (
          <EmptyState text="No champions match your search." variant="roomy" />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] xl:grid-cols-3">
              {TIERS.map((tier, index) => {
                const rows = sorted.filter((row) => tierOf(row.wins, row.games) === tier);
                return (
                  <Panel
                    key={tier}
                    variant="tile"
                    className={`flex min-w-0 flex-col gap-3 p-3 ${index < 2 ? "xl:col-span-3" : ""}`}
                  >
                    <h2 className="flex items-baseline gap-2 text-section font-semibold text-lol-text-bright">
                      {tier}
                      <span className="text-caption font-normal text-lol-text">
                        {rows.length} {rows.length === 1 ? "champion" : "champions"}
                      </span>
                    </h2>
                    {rows.length === 0 ? (
                      <span className="py-3 text-caption text-fg-subtle">No champions</span>
                    ) : index === 0 ? (
                      <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
                        {rows.map((row) => (
                          <SplashCard key={row.championId} row={row} />
                        ))}
                      </div>
                    ) : index === 1 ? (
                      <Rows rows={rows} />
                    ) : (
                      <Champions rows={rows} />
                    )}
                  </Panel>
                );
              })}
            </div>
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
