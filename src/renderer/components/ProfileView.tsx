import type { ReactNode } from "react";

import { WinRate } from "./TrendRate";
import { qualityMode } from "../../shared/queues";
import type {
  AccountListItem,
  ChampionData,
  HomeDashboardPayload,
  HomeTimePeriod,
} from "../../shared/api";
import { shortRegion } from "../../shared/regions";
import { useChampionData } from "../hooks/useChampions";
import { useScopedIpc } from "../hooks/useIpc";
import { formatNumber, formatPlaytimeExact, formatTimeAgo } from "../lib/format";
import type { DashboardData, ProfileData, ProfileRankedEntry } from "../lib/types";
import { useScopedQueue } from "../lib/historyScope";
import { qualityClass, qualityTier } from "../lib/quality";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ChampionMastery } from "./ChampionMastery";
import { Panel } from "./Panel";
import { RankCard } from "./RankCard";
import { SegmentedControl } from "./SegmentedControl";
import { StatHeader, type HeaderStat } from "./StatHeader";
import { SectionTitle } from "./SectionTitle";
import { SplashPicker, useSplashArt, useSplashPref } from "./ProfileSplash";
import SummonerIcon from "./SummonerIcon";
import { YourProfileSections } from "./YourProfileSections";
import { styleLabels } from "../lib/achievements";

const TIME_PERIODS: HomeTimePeriod[] = ["24h", "7d", "30d", "full"];

export function ProfileHeader({
  mode,
  gameName,
  tagLine,
  profileIconId,
  level,
  platform,
  lastSeen,
  rankedSolo,
  rankedFlex,
  accounts,
  activePuuid,
  livePuuid,
  syncError,
  onDismissError,
  timePeriod,
  onTimePeriodChange,
  stats,
  styles = [],
}: {
  styles?: ReturnType<typeof styleLabels>;
  mode: "single" | "all";
  gameName: string;
  tagLine: string | null;
  profileIconId: number | null;
  level: number | null;
  platform: string | null;
  lastSeen: number | null;
  rankedSolo: ProfileRankedEntry | null;
  rankedFlex: ProfileRankedEntry | null;
  accounts: AccountListItem[];
  // null means the "All accounts" view
  activePuuid: string | null;
  livePuuid: string | null;
  syncError: string | null;
  onDismissError: () => void;
  // One period drives every section of the page
  timePeriod: HomeTimePeriod;
  onTimePeriodChange: (period: HomeTimePeriod) => void;
  stats: HeaderStat[];
}) {
  const queue = useScopedQueue(undefined);
  const champData = useChampionData();

  // Splash art of the most played champion for the current scope and mode
  const { data: overview } = useScopedIpc<HomeDashboardPayload>(
    () => window.api.getHomeDashboard(activePuuid ?? "all", "full", queue),
    [activePuuid ?? "all", queue],
  );
  const topChampionId = overview?.topChampions[0]?.championId ?? null;

  const {
    pref: splashPref,
    update: updateSplash,
    reset: resetSplash,
  } = useSplashPref(activePuuid ?? "all");
  const splashChampionId = splashPref?.championId ?? topChampionId;
  const splashKey = splashChampionId != null ? champData[splashChampionId]?.key : undefined;
  const splash = useSplashArt(splashPref, splashKey);
  const isLive = mode === "single" && activePuuid !== null && activePuuid === livePuuid;

  return (
    <div className="flex flex-col gap-3">
      <StatHeader
        large
        variant="inline"
        title="Profile"
        artPicker={
          <SplashPicker
            championId={splashChampionId}
            pref={splashPref}
            onChange={updateSplash}
            onReset={resetSplash}
          />
        }
        titleSpacing="compact"
        championId={splashChampionId}
        artKey={splashChampionId == null ? "Jinx" : undefined}
        art={splash ?? undefined}
        stats={stats}
        aboveStats={
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {mode === "single" ? (
              <div className="relative shrink-0">
                <SummonerIcon
                  iconId={profileIconId}
                  size={104}
                  className="rounded-panel border border-line bg-lol-dark object-cover"
                />
                <Badge
                  variant="outline"
                  className="absolute -bottom-1 whitespace-nowrap left-1/2 -translate-x-1/2 rounded-item border-lol-border bg-lol-card px-2 text-caption font-semibold text-lol-text-bright"
                >
                  Lv {level ?? "—"}
                </Badge>
              </div>
            ) : (
              <div className="flex shrink-0 -space-x-3">
                {accounts.slice(0, 5).map((account) => (
                  <SummonerIcon
                    key={account.puuid}
                    iconId={account.profileIconId}
                    size={56}
                    className="rounded-full border-2 border-line bg-lol-dark object-cover"
                  />
                ))}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-caption text-lol-text">
                {mode === "single" ? "Your profile" : "Your profile · combined"}
              </div>
              <div className="text-[clamp(26px,2.3vw,44px)] font-[615] leading-tight tracking-[-0.04em] text-lol-text-bright">
                {mode === "single" ? gameName : "All accounts"}
                {mode === "single" && tagLine && (
                  <small className="ml-1.5 text-body font-medium tracking-normal text-lol-text">
                    #{tagLine}
                  </small>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-lol-text">
                {mode === "single" ? (
                  <>
                    <span>Region {shortRegion(platform)}</span>
                    {isLive ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-lol-win">
                        <span className="h-1.5 w-1.5 rounded-full bg-lol-win" />
                        Live
                      </span>
                    ) : (
                      lastSeen && <span>Synced {formatTimeAgo(lastSeen)}</span>
                    )}
                  </>
                ) : (
                  <span>
                    {accounts.length} saved {accounts.length === 1 ? "account" : "accounts"}
                  </span>
                )}
              </div>
              {styles.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {styles.map((style) => (
                    <Badge
                      key={style.name}
                      variant="outline"
                      title={style.hint}
                      className="rounded-item border-lol-border bg-lol-card px-2 text-caption font-semibold text-lol-text-bright"
                    >
                      {style.name}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            {mode === "single" && (
              <div className="ml-auto flex shrink-0 flex-wrap gap-2">
                <RankCard title="Ranked Solo" entry={rankedSolo} />
                <RankCard title="Ranked Flex" entry={rankedFlex} />
              </div>
            )}
            <div
              className={`flex min-w-0 flex-wrap items-center gap-2 ${mode === "single" ? "" : "ml-auto"}`}
            >
              <SegmentedControl
                label="Period"
                size="lg"
                value={timePeriod}
                onChange={(period) => period && onTimePeriodChange(period)}
                options={TIME_PERIODS.map((period) => ({
                  value: period,
                  label: period === "full" ? "Full" : period,
                }))}
              />
            </div>
          </div>
        }
      />

      {syncError && (
        <div className="flex items-start gap-3 rounded-tile border border-lol-crimson/40 bg-lol-crimson/10 px-4 py-3">
          <span className="text-body font-bold text-lol-crimson-bright">!</span>
          <p className="flex-1 text-caption text-lol-crimson-bright">{syncError}</p>
          <button
            type="button"
            onClick={onDismissError}
            className="shrink-0 text-caption font-bold uppercase tracking-wider text-lol-crimson-bright transition-colors hover:text-lol-text-bright"
            aria-label="Dismiss sync error"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

export function ProfileView({
  header,
  profile,
  error,
  account,
  timePeriod,
  champData,
  accounts,
}: {
  header: (stats: HeaderStat[], styles: ReturnType<typeof styleLabels>) => ReactNode;
  accounts: AccountListItem[];
  profile: ProfileData | null;
  error: string | null;
  // "all" aggregates every tracked account; null means no account is available yet
  account: string | null;
  timePeriod: HomeTimePeriod;
  champData: ChampionData;
}) {
  const single = account !== null && account !== "all";
  // The accounts panel follows the page's mode and period, like every other number here
  const queue = useScopedQueue(undefined);
  const { data: played, error: playedError } = useScopedIpc<AccountListItem[]>(
    () => window.api.listAccountsWithData({ queue, timePeriod }),
    [queue, timePeriod],
  );

  const { data: dashboard, error: dashboardError } = useScopedIpc<DashboardData>(
    () =>
      account === null
        ? Promise.reject(new Error("No account"))
        : window.api.getDashboard({ queue, account, timePeriod }),
    [queue, account ?? "none", timePeriod],
  );
  const decided = dashboard?.totalGames ?? 0;
  const winRate =
    dashboard && decided > 0 ? ((dashboard.wins / decided) * 100).toFixed(1) + "%" : "—";
  const stats: HeaderStat[] =
    dashboard && decided > 0
      ? [
          { label: "Games", value: formatNumber(decided) },
          {
            label: "Win rate",
            value: winRate,
            display: (
              <span
                className={qualityClass(
                  qualityTier(
                    "winRate",
                    (dashboard.wins / decided) * 100,
                    qualityMode(queue),
                    decided,
                  ),
                )}
              >
                {winRate}
              </span>
            ),
          },
          {
            label: "Avg rating",
            value: dashboard.avgScore == null ? "—" : dashboard.avgScore.toFixed(1),
          },
          {
            label: "KDA",
            value: (
              (dashboard.totalKills + dashboard.totalAssists) /
              Math.max(dashboard.totalDeaths, 1)
            ).toFixed(2),
          },
          {
            label: "Avg damage",
            value: dashboard.statsEligibleGames
              ? formatNumber(Math.round(dashboard.avgDamageDealt))
              : "—",
          },
          {
            label: "Time played",
            value: formatPlaytimeExact(dashboard.totalDuration),
          },
        ]
      : [];

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      {header(
        stats,
        // The labels' bars are for five-player teams, so Arena and mixed queues get none
        dashboard && !["arena", null].includes(qualityMode(queue)) ? styleLabels(dashboard) : [],
      )}

      {single && !profile && error && (
        <p className="rounded-tile border border-lol-crimson/40 bg-lol-crimson/10 p-3 text-body text-lol-crimson-bright">
          {error}
        </p>
      )}

      {account !== null ? (
        <YourProfileSections
          account={account}
          timePeriod={timePeriod}
          champData={champData}
          dashboard={dashboard}
          dashboardError={dashboardError}
          // Always a panel, so the row keeps its height across accounts and while loading
          leading={
            single ? (
              <Panel
                variant="tile"
                className={profile && !profile.topMasteryChampions?.length ? "self-start" : ""}
              >
                <SectionTitle
                  aside={
                    profile?.topMasteryChampions?.length ? (
                      <span className="text-body text-lol-text">
                        {profile.topMasteryChampions.length}{" "}
                        {profile.topMasteryChampions.length === 1 ? "champion" : "champions"}
                      </span>
                    ) : undefined
                  }
                >
                  Champion mastery
                </SectionTitle>
                {profile?.topMasteryChampions?.length ? (
                  <ChampionMastery rows={profile.topMasteryChampions} champData={champData} />
                ) : (
                  <p className="py-6 text-center text-body text-lol-text">
                    {profile
                      ? "No mastery data is saved for this account. Log in to it in the League client to fetch it."
                      : error
                        ? "Mastery is not available because the profile did not load."
                        : "Loading…"}
                  </p>
                )}
              </Panel>
            ) : (
              <Panel variant="tile" className="flex flex-col">
                <SectionTitle
                  aside={<span className="text-body text-lol-text">{accounts.length} saved</span>}
                >
                  Most played accounts
                </SectionTitle>
                {/* Each row shows this account's share of the most played account. */}
                <div className="flex flex-col gap-2">
                  {played === null && playedError && (
                    <p className="py-6 text-center text-body text-lol-loss-text">
                      Unable to load accounts: {playedError}
                    </p>
                  )}
                  {played?.length === 0 && (
                    <p className="py-6 text-center text-body text-lol-text">
                      No games in this selection.
                    </p>
                  )}
                  {[...(played ?? [])]
                    .sort((a, b) => b.gameCount - a.gameCount)
                    .slice(0, 6)
                    .map((saved, rank, top) => {
                      const losses = saved.decidedGames - saved.wins;
                      const wr =
                        saved.decidedGames > 0 ? (saved.wins / saved.decidedGames) * 100 : 0;
                      return (
                        <div
                          key={saved.puuid}
                          className="rounded-card bg-white/[0.04] px-3 py-3.5 transition-colors hover:bg-white/[0.08]"
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-4 text-center font-display text-caption font-bold text-lol-text">
                              {rank + 1}
                            </span>
                            <SummonerIcon
                              iconId={saved.profileIconId}
                              size={50}
                              className="rounded-tile bg-lol-dark object-cover ring-1 ring-lol-border"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-body font-semibold text-lol-text-bright [overflow-wrap:anywhere]">
                                {saved.gameName ?? "Unknown"}
                                {saved.tagLine && (
                                  <span className="ml-1 font-medium text-lol-text">
                                    #{saved.tagLine}
                                  </span>
                                )}
                              </div>
                              <div className="whitespace-nowrap font-mono text-caption tabular-nums">
                                <span className="text-lol-win">{saved.wins}W</span>{" "}
                                <span className="text-lol-loss-text">{losses}L</span>
                                <span className="ml-2 text-lol-text">{saved.gameCount}g</span>
                              </div>
                            </div>
                            <b className="font-display text-section tabular-nums">
                              <WinRate
                                rate={wr}
                                games={saved.decidedGames}
                                mode={qualityMode(queue)}
                              />
                            </b>
                          </div>
                          <Progress
                            value={(saved.gameCount / Math.max(1, top[0].gameCount)) * 100}
                            className="mt-2 h-1 bg-white/[0.06]"
                            indicatorClassName="rounded-item bg-lavender"
                          />
                        </div>
                      );
                    })}{" "}
                </div>
              </Panel>
            )
          }
        />
      ) : (
        <p className="py-8 text-center text-body text-lol-text">No account data yet.</p>
      )}
    </div>
  );
}
