import { Link, useParams } from "react-router-dom";
import { QualityModeContext } from "../components/QualityValue";
import { qualityClass, qualityTier } from "../lib/quality";
import { qualityMode } from "../../shared/queues";
import type { AugmentDetail, HomeTimePeriod } from "../../shared/api";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { getAugmentName, getItemName, useAugmentData, useItemData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";
import { useViewState } from "../hooks/useViewState";
import { useListPlace } from "../hooks/useListPlace";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { formatDuration, formatNumber, kdaRatio } from "../lib/format";
import { useScopedQueue } from "../lib/historyScope";
import AugmentIcon from "../components/AugmentIcon";
import { BackLink } from "../components/BackLink";
import { rarityOf } from "./Augments";
import { ChampionBreakdown } from "../components/ChampionBreakdown";
import { ItemInsights, SectionTitle } from "../components/ItemInsights";
import ItemIcon from "../components/ItemIcon";
import { Panel } from "../components/Panel";
import RiotText from "../components/RiotText";
import { Button } from "../components/ui/button";
import { SplashHero } from "../components/SplashHero";
import WinRateBar from "../components/WinRateBar";

const CARD =
  "flex min-h-[clamp(8rem,calc(var(--cw,1200px)*0.09),11rem)] min-w-0 flex-col justify-between rounded-card bg-black/30 p-3";

function PairCard({
  icon,
  name,
  games,
  wins,
}: {
  icon: React.ReactNode;
  name: string;
  games: number;
  wins: number;
}) {
  return (
    <>
      <div className="flex items-start gap-2.5">
        <span className="mt-1 shrink-0">{icon}</span>
        <div className="min-w-0">
          <div
            title={name}
            className="break-words text-body font-semibold leading-tight text-lol-text-bright"
          >
            {name}
          </div>
          <div className="mt-2 text-caption text-lol-text">
            {games} {games === 1 ? "game" : "games"}
          </div>
        </div>
      </div>
      <div className="mt-3">
        <WinRateBar wins={wins} total={games} />
      </div>
    </>
  );
}

export default function AugmentDetail() {
  const { augmentId } = useParams<{ augmentId: string }>();
  const id = Number(augmentId);
  // The filters chosen on the Augments list carry over
  const [patch] = useViewState<string | undefined>("augments.patch", undefined);
  const [queue] = useViewState<number | undefined>("augments.queue", undefined);
  const [timePeriod] = useViewState<HomeTimePeriod>("augments.timePeriod", "full");
  const scopedQueue = useScopedQueue(queue);
  const [accountRaw] = useActiveAccount();
  const account = accountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : accountRaw;
  const augments = useAugmentData(patch);
  const items = useItemData(patch);
  const { data, loading, error, refetch } = useIpc<AugmentDetail>(
    () => window.api.getAugmentDetail(id, patch, scopedQueue, account, timePeriod),
    [id, patch, scopedQueue, account, timePeriod],
  );

  // Back from a match returns to the same place on this page
  const place = useListPlace(`augment:${id}`, "", data != null);

  const back = <BackLink to="/augments" label="All augments" />;

  if (loading || !data || data.picks === 0) {
    return (
      <div className="flex w-full flex-col gap-[var(--theme-space-gap)]">
        {back}
        <p className="py-10 text-center text-body text-lol-text">
          {error
            ? "Could not load this augment."
            : loading || !data
              ? "Loading augment details…"
              : "No games with this augment for the selected filters."}
        </p>
        {error && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="self-center"
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        )}
      </div>
    );
  }

  const info = augments[id];
  const name = getAugmentName(augments, id);
  const rarity = rarityOf(info?.rarity);
  const games = data.champions.flatMap((row) => row.matches);
  const total = (pick: (g: (typeof games)[number]) => number) =>
    games.reduce((sum, g) => sum + pick(g), 0);
  const winRate = (data.wins / data.picks) * 100;

  return (
    <QualityModeContext.Provider value={qualityMode(scopedQueue)}>
      <div ref={place.ref} className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)]">
        <SplashHero championId={data.champions[0]?.champion_id}>
          <div className="flex min-w-0 flex-col gap-[clamp(25px,calc(var(--cw,1200px)*0.027),52px)] pt-7 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {back}
              <Button
                type="button"
                className="rounded-item bg-button px-4 text-on-button hover:bg-white/85"
                onClick={() =>
                  document.getElementById("recent-games")?.scrollIntoView({ behavior: "smooth" })
                }
              >
                See matches with this augment →
              </Button>
            </div>
            <div className="flex items-center gap-5">
              <div
                className="shrink-0 overflow-hidden rounded-inner border bg-black/40 p-1.5"
                style={{ borderColor: rarity?.color ?? "var(--theme-lavender)" }}
              >
                <AugmentIcon augmentId={id} size={84} patch={patch} />
              </div>
              <div className="min-w-0">
                <h1 className="text-[clamp(39px,calc(var(--cw,1200px)*0.0452),90px)] font-[640] leading-[1.04] tracking-[-0.046em] text-lol-text-bright [overflow-wrap:anywhere]">
                  {name}
                </h1>
                <p className="mt-2 text-[length:var(--rr-context)] font-semibold text-lol-text">
                  {rarity && (
                    <span className="mr-2" style={{ color: rarity.color }}>
                      {rarity.label}
                    </span>
                  )}
                  Taken in {formatNumber(data.picks)} {data.picks === 1 ? "game" : "games"} ·{" "}
                  <span className="text-positive">{data.wins}W</span>{" "}
                  <span className="text-negative">{data.picks - data.wins}L</span>
                  {timePeriod !== "full" && ` · Last ${timePeriod} only`}
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-2 divide-line rounded-panel border border-line bg-lol-card/85 backdrop-blur-md md:grid-cols-3 md:divide-x xl:grid-cols-6">
              {[
                {
                  label: "Win rate",
                  value: `${winRate.toFixed(1)}%`,
                  cls: qualityClass(
                    qualityTier("winRate", winRate, qualityMode(scopedQueue), data.picks),
                  ),
                },
                {
                  label: "Pick rate",
                  value: `${((data.picks / Math.max(data.totalGames, 1)) * 100).toFixed(1)}%`,
                  sub: `${formatNumber(data.picks)} of ${formatNumber(data.totalGames)} games`,
                },
                {
                  label: "Avg KDA",
                  value: kdaRatio(
                    total((g) => g.kills),
                    total((g) => g.deaths),
                    total((g) => g.assists),
                  ),
                },
                {
                  label: "Avg damage",
                  value: formatNumber(Math.round(total((g) => g.damage) / data.picks)),
                },
                {
                  label: "Avg duration",
                  value: formatDuration(Math.round(total((g) => g.game_duration) / data.picks)),
                },
                { label: "Champions", value: String(data.champions.length), sub: "tried with it" },
              ].map((t) => (
                <div
                  key={t.label}
                  className="min-w-0 px-[clamp(12px,calc(var(--cw,1200px)*0.0131),27px)] py-[18px]"
                >
                  <dt className="text-caption font-medium text-lol-text-bright">{t.label}</dt>
                  <dd
                    className={`mt-2 text-[clamp(22px,calc(var(--cw,1200px)*0.0192),40px)] [overflow-wrap:anywhere] font-semibold leading-none tracking-[-0.04em] tabular-nums ${t.cls ?? "text-lol-text-bright"}`}
                  >
                    {t.value}
                  </dd>
                  <dd className="mt-1.5 min-h-4 text-[13px] text-lol-text">{t.sub}</dd>
                </div>
              ))}
            </dl>
          </div>
        </SplashHero>

        <Panel variant="tile" className="relative -mt-8">
          <SectionTitle>Description</SectionTitle>
          <div className="text-body leading-relaxed text-lol-text">
            <RiotText markup={info?.desc || "No description available."} />
          </div>
        </Panel>

        <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] xl:grid-cols-2">
          <Panel variant="tile" className="flex flex-col">
            <SectionTitle>Taken together with</SectionTitle>
            <div className="grid flex-1 auto-rows-fr grid-cols-2 gap-2 sm:grid-cols-3">
              {data.pairings.slice(0, 9).map((pair) => (
                <Link
                  key={pair.id}
                  to={`/augments/${pair.id}`}
                  className={`${CARD} transition-colors hover:bg-white/[0.04]`}
                >
                  <PairCard
                    icon={<AugmentIcon augmentId={pair.id} size={44} patch={patch} />}
                    name={getAugmentName(augments, pair.id)}
                    games={pair.games}
                    wins={pair.wins}
                  />
                </Link>
              ))}
            </div>
          </Panel>
          <Panel variant="tile" className="flex flex-col">
            <SectionTitle>Items built with it</SectionTitle>
            <div className="grid flex-1 auto-rows-fr grid-cols-2 gap-2 sm:grid-cols-3">
              {data.topItems.slice(0, 12).map((item) => (
                <Link
                  key={item.id}
                  to={`/items/${item.id}`}
                  className={`${CARD} transition-colors hover:bg-white/[0.04]`}
                >
                  <PairCard
                    icon={<ItemIcon itemId={item.id} size={44} patch={patch} />}
                    name={getItemName(items, item.id)}
                    games={item.games}
                    wins={item.wins}
                  />
                </Link>
              ))}
            </div>
          </Panel>
        </div>

        <ItemInsights data={data} noun="augment" />
        <ChampionBreakdown data={data} noun="augment" />
      </div>
    </QualityModeContext.Provider>
  );
}
