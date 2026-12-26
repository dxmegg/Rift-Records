import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { RecapGame } from "../../shared/api";
import { qualityMode } from "../../shared/queues";
import { BentoStats } from "../components/BentoStats";
import ChampionIcon from "../components/ChampionIcon";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { FilterSelect } from "../components/FilterSelect";
import { Panel } from "../components/Panel";
import { ReadError } from "../components/ReadError";
import { scopeLabel } from "../components/QueueSelect";
import { ShareImage, ShareStats } from "../components/ShareImage";
import { SectionTitle } from "../components/SectionTitle";
import { PageHeader } from "../components/SplashHero";
import { WinRate } from "../components/TrendRate";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useScopedIpc } from "../hooks/useIpc";
import { useViewState } from "../hooks/useViewState";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { formatGames, formatNumber, formatPlaytime, kdaRatio } from "../lib/format";
import { useScopedQueue } from "../lib/historyScope";
import { scoreClass } from "../lib/quality";
import {
  buildRecap,
  MIN_DAY_GAMES,
  periodKey,
  previousKey,
  recapPeriods,
  type RecapTotals,
  type RecapUnit,
} from "../lib/recap";

const ROW =
  "flex min-w-0 items-center gap-3 rounded-card border border-line bg-black/25 px-3 py-2 transition-colors hover:border-line-hover";

function periodName(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return month === undefined
    ? String(year)
    : new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

const dayOf = (time: number) =>
  new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const rateOf = (totals: { games: number; wins: number }) => (totals.wins / totals.games) * 100;

function stats(now: RecapTotals, before: RecapTotals | null, beforeName: string) {
  const was = (show: (totals: RecapTotals) => string) =>
    before ? `${beforeName}: ${show(before)}` : undefined;
  const kda = (t: RecapTotals) => kdaRatio(t.kills, t.deaths, t.assists);
  const rating = (t: RecapTotals) => t.rating?.toFixed(1) ?? "—";
  const winRate = (t: RecapTotals) => `${rateOf(t).toFixed(1)}%`;
  return [
    { label: "Games", value: formatNumber(now.games), sub: was((t) => formatNumber(t.games)) },
    { label: "Win rate", value: winRate(now), sub: was(winRate) },
    { label: "KDA", value: kda(now), sub: was(kda) },
    { label: "Average rating", value: rating(now), sub: was(rating) },
    {
      label: "Time played",
      value: formatPlaytime(now.seconds),
      sub: was((t) => formatPlaytime(t.seconds)),
    },
    {
      label: "Pentakills",
      value: formatNumber(now.pentakills),
      sub: was((t) => formatNumber(t.pentakills)),
    },
  ];
}

// A win streak and the best day; one win is no streak
function highlights(recap: ReturnType<typeof buildRecap>) {
  const { winStreak, bestDay } = recap;
  const from = winStreak.length > 1 ? dayOf(winStreak[0].game_creation) : "";
  const to = winStreak.length > 1 ? dayOf(winStreak[winStreak.length - 1].game_creation) : "";
  return [
    {
      label: "Longest win streak",
      value: winStreak.length > 1 ? `${winStreak.length} wins` : "—",
      sub: winStreak.length > 1 ? (from === to ? from : `${from} – ${to}`) : "No two wins in a row",
    },
    {
      label: "Best day",
      value: bestDay ? `${bestDay.wins}W ${bestDay.games - bestDay.wins}L` : "—",
      sub: bestDay ? dayOf(bestDay.time) : `No winning day with ${MIN_DAY_GAMES} or more games`,
    },
  ];
}

// The card "Copy as image" copies
function RecapCard({
  recap,
  title,
  scope,
  bars,
}: {
  recap: ReturnType<typeof buildRecap>;
  title: string;
  scope: string;
  bars: ReactNode;
}) {
  const champions = useChampionData();
  const { totals } = recap;
  const [streak, day] = highlights(recap);
  return (
    <>
      <div className="flex items-baseline justify-between gap-4">
        <div className="text-headline font-bold text-lol-text-bright">{title}</div>
        <div className="text-body">{scope}</div>
      </div>
      <ShareStats
        stats={[
          { label: "Games", value: formatNumber(totals.games) },
          { label: "Win rate", value: `${rateOf(totals).toFixed(1)}%` },
          { label: "KDA", value: kdaRatio(totals.kills, totals.deaths, totals.assists) },
          { label: "Average rating", value: totals.rating?.toFixed(1) ?? "—" },
          { label: "Time played", value: formatPlaytime(totals.seconds) },
        ]}
      />
      <ShareStats
        stats={[
          { label: streak.label, value: streak.value },
          { label: `${day.label}${recap.bestDay ? ` · ${day.sub}` : ""}`, value: day.value },
          { label: "Pentakills", value: formatNumber(totals.pentakills) },
        ]}
      />
      <div className="mt-4">{bars}</div>
      <div className="mt-3 flex gap-2">
        {recap.champions.map((row) => (
          <div
            key={row.championId}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-tile bg-lol-card p-2"
          >
            <ChampionIcon championId={row.championId} size={36} className="rounded-tile" />
            <div className="min-w-0">
              <div className="truncate text-caption font-semibold text-lol-text-bright">
                {getChampionName(champions, row.championId)}
              </div>
              <div className="text-caption tabular-nums">
                {formatGames(row.games)} · {rateOf(row).toFixed(0)}%
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function Bars({
  bars,
  unit,
  periodKey: key,
}: {
  bars: ReturnType<typeof buildRecap>["bars"];
  unit: RecapUnit;
  periodKey: string;
}) {
  const most = Math.max(1, ...bars.map((bar) => bar.wins + bar.losses));
  const nameOf = (label: number) =>
    unit === "year"
      ? periodName(`${key}-${String(label).padStart(2, "0")}`)
      : `${label} ${periodName(key)}`;
  return (
    <div className="flex h-44 gap-1">
      {bars.map((bar) => {
        const games = bar.wins + bar.losses;
        return (
          <div
            key={bar.label}
            title={
              games
                ? `${nameOf(bar.label)}: ${formatGames(games)}, ${bar.wins}W ${bar.losses}L`
                : `${nameOf(bar.label)}: no games`
            }
            className="group flex min-w-0 flex-1 flex-col gap-1"
          >
            <div className="flex min-h-0 flex-1 flex-col justify-end">
              <i
                className="block rounded-t-[3px] bg-lol-loss/70 group-hover:brightness-125"
                style={{ height: `${(bar.losses / most) * 100}%` }}
              />
              <i
                className="block bg-lol-win group-hover:brightness-125"
                style={{ height: `${(bar.wins / most) * 100}%` }}
              />
            </div>
            <span className="h-4 text-center text-label tabular-nums text-lol-text">
              {unit === "year"
                ? new Date(2000, bar.label - 1, 1).toLocaleDateString("en-US", { month: "short" })
                : bar.label === 1 || bar.label % 5 === 0
                  ? bar.label
                  : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function GameLine({ game }: { game: RecapGame }) {
  return (
    <span className="block truncate text-caption tabular-nums text-lol-text">
      <span className={game.win ? "text-lol-win" : "text-lol-loss-text"}>
        {game.win ? "Win" : "Loss"}
      </span>{" "}
      · {game.kills} / {game.deaths} / {game.assists} · {dayOf(game.game_creation)}
    </span>
  );
}

export default function SeasonRecap() {
  const [unit, setUnit] = useViewState<RecapUnit>("recap.unit", "month");
  const [picked, setPicked] = useViewState<string | undefined>("recap.period", undefined);
  const [accountRaw] = useActiveAccount();
  const account = accountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : accountRaw;
  const queue = useScopedQueue(undefined);
  const champions = useChampionData();
  const { data, loading, error, refetch } = useScopedIpc(
    () => window.api.getRecapGames(queue, account),
    [queue, account],
  );
  const periods = useMemo(() => recapPeriods(data ?? [], unit), [data, unit]);
  // Another account, mode or unit may not have the picked period
  const key = picked !== undefined && periods.includes(picked) ? picked : periods[0];
  const recap = useMemo(
    () => (data && key ? buildRecap(data, key, unit) : null),
    [data, key, unit],
  );
  const running = key === periodKey(Date.now(), unit);

  return (
    <div className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)]">
      <PageHeader
        artKey="Ashe"
        title="Season Recap"
        subtitle={key ? `${periodName(key)}${running ? " so far" : ""}` : undefined}
      >
        {(["month", "year"] as const).map((value) => (
          <FilterChip key={value} active={unit === value} onClick={() => setUnit(value)}>
            {value === "month" ? "Month" : "Year"}
          </FilterChip>
        ))}
        {key && (
          <FilterSelect
            value={key}
            onChange={setPicked}
            options={periods.map((value) => ({ value, label: periodName(value) }))}
            placeholder="Period"
            allowClear={false}
          />
        )}
        {recap && key && (
          <ShareImage>
            {() => (
              <RecapCard
                recap={recap}
                title={`${periodName(key)}${running ? " so far" : ""}`}
                scope={queue === undefined ? "All modes" : scopeLabel(queue)}
                bars={<Bars bars={recap.bars} unit={unit} periodKey={key} />}
              />
            )}
          </ShareImage>
        )}
      </PageHeader>
      {error && !data ? (
        <ReadError text="The recap could not be loaded." onRetry={refetch} />
      ) : loading || !data ? (
        <EmptyState text="Loading…" variant="roomy" />
      ) : !recap || !key ? (
        <EmptyState text="No saved games for this account and mode yet." variant="roomy" />
      ) : (
        <>
          {recap.firstSaved != null && (
            <p className="text-body text-lol-text">
              Your saved games in this mode start on {dayOf(recap.firstSaved)}, so earlier games of
              this {unit} may be missing.
            </p>
          )}
          <BentoStats
            stats={[
              ...stats(recap.totals, recap.previous, periodName(previousKey(key))),
              ...highlights(recap),
            ]}
          />

          <Panel variant="tile">
            <SectionTitle
              aside={
                <span className="text-caption text-lol-text">
                  <span className="text-lol-win">{recap.totals.wins} wins</span> ·{" "}
                  <span className="text-lol-loss-text">
                    {recap.totals.games - recap.totals.wins} losses
                  </span>
                </span>
              }
            >
              {unit === "year" ? "Games by month" : "Games by day"}
            </SectionTitle>
            <Bars bars={recap.bars} unit={unit} periodKey={key} />
          </Panel>

          <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] xl:grid-cols-2">
            <Panel variant="tile">
              <SectionTitle
                aside={
                  <span className="text-caption text-lol-text">
                    {recap.championCount} {recap.championCount === 1 ? "champion" : "champions"}{" "}
                    played
                  </span>
                }
              >
                Most played
              </SectionTitle>
              <div className="flex flex-col gap-1.5">
                {recap.champions.map((row) => (
                  <Link key={row.championId} to={`/champions/${row.championId}`} className={ROW}>
                    <ChampionIcon championId={row.championId} size={42} className="rounded-tile" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body font-semibold text-lol-text-bright">
                        {getChampionName(champions, row.championId)}
                      </span>
                      <span className="block text-caption tabular-nums text-lol-text">
                        {formatGames(row.games)} · {kdaRatio(row.kills, row.deaths, row.assists)}{" "}
                        KDA
                      </span>
                    </span>
                    <span className="text-title font-semibold tabular-nums">
                      <WinRate rate={rateOf(row)} games={row.games} mode={qualityMode(queue)} />
                    </span>
                  </Link>
                ))}
              </div>
            </Panel>

            <div className="flex min-w-0 flex-col gap-[var(--theme-space-gap)]">
              {recap.bestGame && (
                <Panel variant="tile">
                  <SectionTitle>Best game</SectionTitle>
                  <Link to={`/match/${recap.bestGame.game_id}`} className={ROW}>
                    <ChampionIcon
                      championId={recap.bestGame.champion_id}
                      size={56}
                      className="rounded-tile"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-title font-semibold text-lol-text-bright">
                        {getChampionName(champions, recap.bestGame.champion_id)}
                      </span>
                      <GameLine game={recap.bestGame} />
                      <span className="block text-caption tabular-nums text-lol-text">
                        {formatNumber(recap.bestGame.damage)} damage
                      </span>
                    </span>
                    <span
                      className={`text-section font-bold tabular-nums ${scoreClass(recap.bestGame.score ?? 0)}`}
                    >
                      {recap.bestGame.score?.toFixed(0)}
                    </span>
                  </Link>
                </Panel>
              )}
              <Panel variant="tile" className="flex-1">
                <SectionTitle
                  aside={
                    <span className="text-caption text-lol-text">against all earlier games</span>
                  }
                >
                  Personal bests set
                </SectionTitle>
                {recap.records.length === 0 ? (
                  <p className="py-4 text-center text-caption text-fg-subtle">
                    {recap.firstSaved != null
                      ? "No earlier games to beat"
                      : `No personal best was beaten this ${unit}`}
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {recap.records.map((record) => (
                      <Link key={record.key} to={`/match/${record.game.game_id}`} className={ROW}>
                        <ChampionIcon
                          championId={record.game.champion_id}
                          size={36}
                          className="rounded-tile"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-body font-semibold text-lol-text-bright">
                            {record.label}
                          </span>
                          <GameLine game={record.game} />
                        </span>
                        <span className="text-right tabular-nums">
                          <span className="block text-body font-semibold text-lol-text-bright">
                            {formatNumber(Math.round(record.value))}
                          </span>
                          <span className="block text-caption text-lol-text">
                            was {formatNumber(Math.round(record.before))}
                          </span>
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </Panel>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
