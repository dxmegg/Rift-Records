import type { ReactNode } from "react";
import type {
  AccountListItem,
  ChampionData,
  HomeDashboardPayload,
  HomeTimePeriod,
} from "../../shared/api";
import { shortRegion } from "../../shared/regions";
import { useChampionData } from "../hooks/useChampions";
import { useScopedIpc } from "../hooks/useIpc";
import { formatTimeAgo } from "../lib/format";
import { useScopedQueue } from "../lib/historyScope";
import type { ProfileData, ProfileRankedEntry } from "../lib/types";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChampionMastery } from "./ChampionMastery";
import { Panel } from "./Panel";
import { RankCard } from "./RankCard";
import { DEFAULT_SPLASH, SplashPicker, splashUrl, useSplashPref } from "./ProfileSplash";
import SummonerIcon from "./SummonerIcon";
import { YourProfileSections } from "./YourProfileSections";

const LABEL = "font-display text-label font-bold uppercase tracking-widest text-lol-text";
const TIME_PERIODS: HomeTimePeriod[] = ["24h", "7d", "30d", "full"];

function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
      <h2 className="flex items-center gap-2 font-display text-caption font-bold uppercase tracking-widest text-lol-crimson-bright">
        {children}
      </h2>
      {aside}
    </div>
  );
}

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
}: {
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
}) {
  const queue = useScopedQueue(undefined);
  const champData = useChampionData();

  // Splash art of the most played champion for the current scope and mode, and the streak
  const { data: overview } = useScopedIpc<HomeDashboardPayload>(
    () => window.api.getHomeDashboard(activePuuid ?? "all", "full", queue),
    [activePuuid ?? "all", queue],
  );
  const topChampionId = overview?.topChampions[0]?.championId ?? null;
  const streak = overview?.summary.recentStreak ?? 0;

  const {
    pref: splashPref,
    update: updateSplash,
    reset: resetSplash,
  } = useSplashPref(activePuuid ?? "all");
  const splashChampionId = splashPref?.championId ?? topChampionId;
  const splashKey = splashChampionId != null ? champData[splashChampionId]?.key : undefined;
  const art = { ...DEFAULT_SPLASH, ...splashPref };
  const isLive = mode === "single" && activePuuid !== null && activePuuid === livePuuid;

  return (
    <div className="flex flex-col gap-3">
      <section
        className="relative flex min-h-[162px] flex-wrap items-center gap-6 rounded-card border border-lol-border bg-[radial-gradient(900px_500px_at_85%_-8%,var(--theme-crimson-glow),transparent_70%),linear-gradient(to_bottom,var(--theme-bg-deep),var(--theme-bg-base))] p-6"
        style={
          splashKey
            ? {
                backgroundImage: `linear-gradient(90deg, var(--theme-bg-deep) 4%, rgba(0,0,0,0.15) 55%, rgba(0,0,0,0.5) 100%), radial-gradient(720px 380px at 92% -12%, var(--theme-crimson-glow), transparent 70%), url(${splashUrl(splashKey, art.skin)})`,
                backgroundSize: `auto, auto, ${art.zoom}% auto`,
                backgroundPosition: `0 0, 0 0, ${art.x}% ${art.y}%`,
                backgroundRepeat: "no-repeat",
              }
            : undefined
        }
      >
        {mode === "single" ? (
          <div className="relative shrink-0">
            <SummonerIcon
              iconId={profileIconId}
              size={112}
              className="rounded-card border border-lol-crimson/40 bg-lol-dark object-cover"
            />
            <Badge
              variant="outline"
              className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full border-lol-border bg-lol-card px-2.5 font-display text-caption font-bold text-lol-text-bright"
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
                className="rounded-card border-2 border-lol-card bg-lol-dark object-cover"
              />
            ))}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className={LABEL}>
            {mode === "single" ? "Your profile" : "Your profile · combined"}
          </div>
          <h1 className="mt-1 font-display text-display font-bold leading-tight text-lol-text-bright">
            {mode === "single" ? gameName : "All accounts"}
            {mode === "single" && tagLine && (
              <small className="ml-1.5 font-display text-section font-medium text-lol-text">
                #{tagLine}
              </small>
            )}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-body text-lol-text">
            {mode === "single" ? (
              <>
                <span>Region {shortRegion(platform)}</span>
                {isLive ? (
                  <span className="inline-flex items-center gap-1.5 font-display font-semibold text-lol-win">
                    <span className="h-1.5 w-1.5 rounded-full bg-lol-win" />
                    Live
                  </span>
                ) : (
                  lastSeen && <span>Synced {formatTimeAgo(lastSeen)}</span>
                )}
              </>
            ) : (
              <span>{accounts.length} saved accounts</span>
            )}
            {streak !== 0 && (
              <Badge
                variant="outline"
                className={`rounded-full px-2 py-px font-display text-caption font-bold ${
                  streak > 0
                    ? "border-lol-win/50 bg-lol-win/10 text-lol-win"
                    : "border-lol-loss/50 bg-lol-loss/10 text-lol-loss-text"
                }`}
              >
                {streak > 0 ? "W" : "L"}
                {Math.abs(streak)} streak
              </Badge>
            )}
          </div>
        </div>

        {mode === "single" && (
          <div className="flex shrink-0 flex-wrap gap-3">
            <RankCard compact title="Ranked Solo" entry={rankedSolo} />
            <RankCard compact title="Ranked Flex" entry={rankedFlex} />
          </div>
        )}

        <div className="flex shrink-0 flex-col items-end gap-2.5">
          <SplashPicker
            championId={splashChampionId}
            pref={splashPref}
            champData={champData}
            onChange={updateSplash}
            onReset={resetSplash}
          />
          <Tabs
            value={timePeriod}
            onValueChange={(period) => onTimePeriodChange(period as HomeTimePeriod)}
          >
            <TabsList className="h-auto rounded-tile border border-lol-border bg-lol-card p-[3px]">
              {TIME_PERIODS.map((period) => (
                <TabsTrigger
                  key={period}
                  value={period}
                  className="rounded-tile px-3 py-1 font-display text-caption font-semibold text-lol-text data-[state=active]:bg-card-active data-[state=active]:text-lol-text-bright"
                >
                  {period === "full" ? "Full" : period}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      </section>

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
  header: ReactNode;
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

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      {header}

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
                        {profile.topMasteryChampions.length} champions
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
                {/* Rows spread over the panel's full height, each with its share of the top account */}
                <div className="flex flex-1 flex-col justify-between gap-2">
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
                          className="rounded-card bg-white/[0.04] px-3 py-2 transition-colors hover:bg-white/[0.08]"
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-4 text-center font-display text-caption font-bold text-lol-text">
                              {rank + 1}
                            </span>
                            <SummonerIcon
                              iconId={saved.profileIconId}
                              size={34}
                              className="rounded-tile bg-lol-dark object-cover ring-1 ring-lol-border"
                            />
                            <div className="min-w-0 flex-1">
                              <div
                                title={`${saved.gameName ?? "Unknown"}${saved.tagLine ? ` #${saved.tagLine}` : ""}`}
                                className="text-body font-semibold text-lol-text-bright [overflow-wrap:anywhere]"
                              >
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
                            <b
                              className={`font-display text-section tabular-nums ${wr >= 50 ? "text-lol-win" : "text-lol-loss-text"}`}
                            >
                              {wr.toFixed(1)}%
                            </b>
                          </div>
                          <Progress
                            value={(saved.gameCount / Math.max(1, top[0].gameCount)) * 100}
                            className="mt-2 h-1 bg-white/[0.06]"
                            indicatorClassName="rounded-full bg-lol-crimson"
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
