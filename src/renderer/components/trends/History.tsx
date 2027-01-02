import { useEffect, useMemo, useRef, useState } from "react";
import type { TrendsData } from "../../../shared/api";
import { isArenaQueue, qualityMode } from "../../../shared/queues";
import { getChampionName, useChampionData } from "../../hooks/useChampions";
import { formatDuration, formatNumber, formatPatch, formatPlaytime } from "../../lib/format";
import { qualityColor, qualityTier, type QualityMode } from "../../lib/quality";
import { MIN_GAMES, sittingSummary } from "../../lib/trendStats";
import ChampionIcon from "../ChampionIcon";
import { FilterChip } from "../FilterChip";
import { queueLabel } from "../QueueSelect";
import { TipBody } from "../TimeSeriesChart";
import { useQualityMode } from "../QualityValue";
import { rateColor, RateTrack } from "../TrendRate";
import { Figure } from "../TrendsView";
import { Delta, Empty, Hover, kdaOf, rate, Ring, ROW, Tile, WinLoss } from "./shared";

// "Oct 3", with the year only when it is not this one
const shortDay = (time: number) =>
  new Date(time).toLocaleDateString("en-GB", {
    month: "short",
    day: "numeric",
    year: new Date(time).getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
const dayOf = (time: number) =>
  new Date(time).toLocaleDateString("en-GB", { weekday: "short", month: "short", day: "numeric" });
const clockOf = (time: number) =>
  new Date(time).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });

function Summary({ data }: { data: TrendsData }) {
  const quality = useQualityMode();
  const { count, gamesPerSitting, best, longest } = useMemo(
    () => sittingSummary(data.timeline),
    [data.timeline],
  );
  const streak = data.streaks.currentStreak;
  const bestRate = best ? rate(best.wins, best.games) : 0;
  return (
    // An even grid, so a narrower window drops to fewer columns instead of ragged rows
    <div className="@container">
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 @2xl:grid-cols-3 @5xl:grid-cols-5">
        <Figure label="sessions" value={formatNumber(count)} />
        <Figure label="games per session" value={gamesPerSitting.toFixed(1)} />
        <Figure
          label="best session"
          value={best ? `${bestRate.toFixed(0)}%` : "—"}
          note={
            best
              ? `${best.wins}W–${best.games - best.wins}L · ${shortDay(best.start)}`
              : `needs ${MIN_GAMES}+ games`
          }
          style={best ? { color: rateColor(bestRate, best.games, quality) } : undefined}
        />
        <Figure
          label="longest session"
          value={longest ? `${longest.games} games` : "—"}
          note={
            longest
              ? `${formatPlaytime(Math.round((longest.end - longest.start) / 1000))} · ${shortDay(longest.start)}`
              : undefined
          }
        />
        <Figure
          label="current streak"
          value={
            streak.type
              ? `${streak.count} ${streak.type === "W" ? (streak.count === 1 ? "win" : "wins") : streak.count === 1 ? "loss" : "losses"}`
              : "—"
          }
          className={
            streak.type === "W"
              ? "text-lol-win"
              : streak.type === "L"
                ? "text-lol-loss-text"
                : "text-lol-text-bright"
          }
          note={`best ${data.streaks.maxWinStreak}W · worst ${data.streaks.maxLossStreak}L`}
        />
      </div>
    </div>
  );
}

const SESSION_VIEWS = {
  recent: {
    label: "Recent",
    about: "Your last 10 sessions in this range, newest first.",
  },
  best: {
    label: "Best",
    about: `The 10 sessions in this range with the best win rate, from ${MIN_GAMES}+ games.`,
  },
  mostGames: {
    label: "Most games",
    about: "The 10 sessions in this range with the most games.",
  },
  longest: {
    label: "Longest",
    about: "The 10 sessions in this range that lasted longest, from first game to last.",
  },
} as const;
type SessionView = keyof typeof SESSION_VIEWS;

function Sessions({ data }: { data: TrendsData }) {
  const quality = useQualityMode();
  const champions = useChampionData();
  const [view, setView] = useState<SessionView>("recent");
  const sessions = view === "recent" ? data.recentSessions : data.sessionRanks[view];
  return (
    <Tile
      title="Sessions"
      note={
        <span className="flex flex-wrap gap-1.5">
          {(Object.keys(SESSION_VIEWS) as SessionView[]).map((key) => (
            <FilterChip key={key} active={view === key} onClick={() => setView(key)}>
              {SESSION_VIEWS[key].label}
            </FilterChip>
          ))}
        </span>
      }
      info={`${SESSION_VIEWS[view].about} A break of 2 hours starts a new session. Each icon is one game, oldest on the left, framed green for a win and red for a loss.`}
    >
      {sessions.length === 0 ? (
        <Empty />
      ) : (
        <div className="@container flex flex-col gap-1.5">
          {sessions.map((s) => {
            const value = rate(s.wins, s.games);
            const color = rateColor(value, s.games, quality);
            return (
              <div
                key={s.date}
                className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 ${ROW}`}
              >
                <div className="min-w-0 flex-1 @2xl:w-44 @2xl:flex-none">
                  <div className="font-display text-title font-bold text-lol-text-bright">
                    {dayOf(s.date)}
                  </div>
                  <div className="truncate text-title text-lol-text">
                    {clockOf(s.date)} · {s.queueName}
                  </div>
                </div>
                {/* In a narrow tile the squares take their own line under the figures */}
                <div className="order-last flex basis-full flex-wrap gap-1.5 @2xl:order-none @2xl:min-w-0 @2xl:flex-1 @2xl:basis-0">
                  {s.results.map((game, i) => (
                    <Hover
                      key={i}
                      tip={
                        <div className="flex min-w-64 flex-col gap-2 p-1">
                          <div className="flex items-center gap-3">
                            <ChampionIcon
                              championId={game.championId}
                              size={52}
                              className="rounded-tile"
                            />
                            <div className="min-w-0">
                              <TipBody
                                title={getChampionName(champions, game.championId)}
                                value={game.win ? "Victory" : "Defeat"}
                                valueColor={
                                  game.win ? "var(--color-lol-win)" : "var(--color-lol-loss)"
                                }
                              />
                            </div>
                          </div>
                          <TipBody
                            title="KDA"
                            value={
                              <>
                                {game.kills}/{game.deaths}/{game.assists}
                              </>
                            }
                            compare={
                              <b
                                style={{
                                  color: qualityColor(
                                    qualityTier(
                                      "kda",
                                      kdaOf(game.kills, game.deaths, game.assists),
                                      quality,
                                    ),
                                  ),
                                }}
                              >
                                {kdaOf(game.kills, game.deaths, game.assists).toFixed(2)} KDA
                              </b>
                            }
                            detail={
                              <>
                                {game.score != null && <div>score {game.score.toFixed(0)}</div>}
                                <div>
                                  Game {i + 1} of {s.games} · {game.queueName}
                                </div>
                              </>
                            }
                          />
                        </div>
                      }
                    >
                      <span
                        className={`block rounded-tile border-[1.5px] hover:brightness-125 ${game.win ? "border-lol-win/70" : "border-lol-loss/70"}`}
                      >
                        <ChampionIcon
                          championId={game.championId}
                          size={48}
                          className="!flex rounded-tile"
                        />
                      </span>
                    </Hover>
                  ))}
                </div>
                <div className="w-56 shrink-0">
                  <div className="flex items-baseline justify-between gap-2 whitespace-nowrap text-body tabular-nums">
                    <b className="font-display text-section" style={{ color }}>
                      {value.toFixed(0)}%
                    </b>
                    <span>
                      <WinLoss games={s.games} wins={s.wins} />
                    </span>
                  </div>
                  <RateTrack value={value} color={color} />
                </div>
                <span className="w-24 shrink-0 text-right text-body whitespace-nowrap font-mono tabular-nums text-lol-text-bright">
                  {formatPlaytime(s.duration)}
                </span>
                <span className="w-28 shrink-0 text-right text-body whitespace-nowrap font-mono tabular-nums">
                  <b style={{ color: qualityColor(qualityTier("kda", s.avgKda, quality)) }}>
                    {s.avgKda.toFixed(2)}
                  </b>{" "}
                  <span className="text-lol-text">KDA</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Tile>
  );
}

function Queues({ breakdown }: { breakdown: TrendsData["queueBreakdown"] }) {
  // Arena has several queue ids; they read as one
  const queues = new Map<
    string,
    {
      games: number;
      wins: number;
      k: number;
      d: number;
      a: number;
      duration: number;
      gold: number;
      mode: QualityMode | null;
    }
  >();
  let total = 0;
  for (const q of breakdown) {
    const label = isArenaQueue(q.queueId) ? "Arena" : queueLabel(q.queueId);
    const row = queues.get(label) ?? {
      games: 0,
      wins: 0,
      k: 0,
      d: 0,
      a: 0,
      duration: 0,
      gold: 0,
      // Each queue is graded by its own mode, even under the all-queues filter
      mode: qualityMode(q.queueId),
    };
    row.games += q.games;
    row.wins += q.wins;
    row.k += q.kills;
    row.d += q.deaths;
    row.a += q.assists;
    row.duration += q.avgDuration * q.games;
    // Gold per minute weighted by the queue's minutes played
    row.gold += q.goldPerMin * q.avgDuration * q.games;
    total += q.games;
    queues.set(label, row);
  }
  const rows = [...queues.entries()].sort((a, b) => b[1].games - a[1].games);
  const stat = (label: string, value: string, color?: string) => (
    <div>
      <div
        className="font-display text-section font-bold tabular-nums text-lol-text-bright"
        style={color ? { color } : undefined}
      >
        {value}
      </div>
      <div className="text-body text-lol-text">{label}</div>
    </div>
  );
  return (
    <Tile title="Queues" info="Win rate, share of your games and averages per queue in this range.">
      {rows.length === 0 ? (
        <Empty />
      ) : (
        // As many queues to a line as fit, sharing the width and each centred in its share
        <div className="grid grid-cols-[repeat(auto-fit,minmax(340px,1fr))] gap-x-6 gap-y-5">
          {rows.map(([label, q]) => {
            const kda = kdaOf(q.k, q.d, q.a);
            const share = rate(q.games, total);
            return (
              <div key={label} className="flex items-center gap-4 justify-self-center">
                <div className={`${rows.length === 1 ? "w-44" : "w-32"} shrink-0`}>
                  <Ring
                    label={label}
                    games={q.games}
                    value={rate(q.wins, q.games)}
                    mode={q.mode}
                    size={rows.length === 1 ? "w-44" : "w-32"}
                  />
                </div>
                <div className="grid min-w-0 grid-cols-2 gap-x-8 gap-y-3">
                  {stat("of games", share > 0 && share < 1 ? "<1%" : `${share.toFixed(0)}%`)}
                  {stat("KDA", kda.toFixed(2), qualityColor(qualityTier("kda", kda, q.mode)))}
                  {stat("avg game", formatDuration(Math.round(q.duration / q.games)))}
                  {stat("gold/min", formatNumber(Math.round(q.gold / Math.max(q.duration, 1))))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Tile>
  );
}

function Patches({ patches, rangeLabel }: { patches: TrendsData["patches"]; rangeLabel: string }) {
  const quality = useQualityMode();
  const scroller = useRef<HTMLDivElement>(null);
  // The newest patch is the one worth seeing first
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [patches.length]);
  const games = patches.reduce((sum, p) => sum + p.games, 0);
  const average = rate(
    patches.reduce((sum, p) => sum + p.wins, 0),
    games,
  );
  const judged = patches.filter((p) => p.games >= MIN_GAMES);
  const byRate = [...judged].sort((a, b) => rate(b.wins, b.games) - rate(a.wins, a.games));
  // Best and worst only mean something between two or more patches
  const ranked = byRate.length > 1;
  const values = judged.map((p) => rate(p.wins, p.games));
  // As in RateColumns: the scale starts below the lowest column, so the differences show
  const low = Math.max(0, Math.min(40, ...values.map((v) => Math.floor(v / 10) * 10 - 10)));
  const high = Math.max(75, ...values.map((v) => v + 5));
  const at = (v: number) => Math.min(100, Math.max(2, ((v - low) / (high - low)) * 100));
  const standout = (label: string, p: (typeof patches)[number]) => {
    const value = rate(p.wins, p.games);
    return (
      <Figure
        label={label}
        value={`${formatPatch(p.patch)} · ${value.toFixed(0)}%`}
        style={{ color: rateColor(value, p.games, quality) }}
        note={`${formatNumber(p.games)} games`}
      />
    );
  };
  return (
    <Tile
      title="Win rate by patch"
      note={rangeLabel}
      info={`Each column is one patch, oldest on the left. Patches with fewer than ${MIN_GAMES} games are grey: too few to judge, and left out of best and worst.`}
    >
      {patches.length === 0 ? (
        <Empty />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-x-6 gap-y-2">
            {ranked && standout("best patch", byRate[0])}
            {ranked && standout("worst patch", byRate[byRate.length - 1])}
            <Figure label="patches played" value={formatNumber(patches.length)} />
          </div>
          <div ref={scroller} className="scroll-themed overflow-x-auto pb-1">
            <div className="flex min-w-full flex-col" style={{ width: patches.length * 76 }}>
              <div
                className="relative flex justify-center gap-2"
                style={{ height: 210, marginTop: 28 }}
              >
                <div
                  className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--theme-text)]/30"
                  style={{ bottom: `${at(average)}%` }}
                />
                {patches.map((p, i) => {
                  const value = rate(p.wins, p.games);
                  const thin = p.games < MIN_GAMES;
                  const before = patches[i - 1];
                  return (
                    <Hover
                      key={p.patch}
                      tip={
                        <TipBody
                          title={`Patch ${formatPatch(p.patch)}`}
                          value={`${value.toFixed(0)}%`}
                          valueColor={thin ? undefined : rateColor(value, p.games, quality)}
                          compare={
                            <>
                              {!thin && (
                                <Delta
                                  value={value}
                                  to={average}
                                  what="your average"
                                  unit=" pp"
                                  digits={1}
                                  shown={`${average.toFixed(0)}%`}
                                />
                              )}
                              {before && (
                                <Delta
                                  value={value}
                                  to={rate(before.wins, before.games)}
                                  what={`patch ${formatPatch(before.patch)}`}
                                  unit=" pp"
                                  digits={1}
                                  shown={`${rate(before.wins, before.games).toFixed(0)}%, ${formatNumber(before.games)} games`}
                                />
                              )}
                            </>
                          }
                          detail={
                            <>
                              <WinLoss games={p.games} wins={p.wins} />
                              {thin ? " (too few to judge)" : ""}
                              {p.avg_score != null && <div>avg score {p.avg_score.toFixed(0)}</div>}
                            </>
                          }
                        />
                      }
                    >
                      <div className="relative min-w-0 max-w-24 flex-1">
                        <div
                          className="grow-y absolute inset-x-1 bottom-0 rounded-tile transition-[filter] hover:brightness-125"
                          style={{
                            height: `${at(value)}%`,
                            backgroundColor: thin
                              ? "var(--theme-border)"
                              : rateColor(value, p.games, quality),
                          }}
                        >
                          <b
                            className={`absolute inset-x-0 -top-6 text-center font-display text-title tabular-nums ${thin ? "text-lol-text" : "text-lol-text-bright"}`}
                          >
                            {value.toFixed(0)}%
                          </b>
                        </div>
                      </div>
                    </Hover>
                  );
                })}
              </div>
              <div className="mt-2 flex justify-center gap-2 text-center">
                {patches.map((p) => (
                  <div key={p.patch} className="min-w-0 max-w-24 flex-1">
                    <div className="truncate text-title font-semibold text-lol-text-bright">
                      {formatPatch(p.patch)}
                    </div>
                    <div className="whitespace-nowrap text-body text-lol-text">
                      {formatNumber(p.games)} {p.games === 1 ? "game" : "games"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-end gap-2 text-body text-lol-text">
            <i
              className="block w-5 border-t border-dashed border-[var(--theme-text)]/60"
              aria-hidden="true"
            />
            your win rate over the whole range:{" "}
            <b className="text-lol-text-bright">{average.toFixed(0)}%</b>
          </div>
        </>
      )}
    </Tile>
  );
}

export function History({ data, rangeLabel }: { data: TrendsData; rangeLabel: string }) {
  return (
    <div className="flex flex-col gap-3">
      <Summary data={data} />
      <Sessions data={data} />
      <Queues breakdown={data.queueBreakdown} />
      <Patches patches={data.patches} rangeLabel={rangeLabel} />
    </div>
  );
}
