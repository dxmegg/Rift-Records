import type { ReactNode } from "react";
import { useQualityMode } from "./QualityValue";
import { rateColor } from "./TrendRate";
import { scoreClass } from "../lib/quality";
import { Link } from "react-router-dom";
import type { ItemDetail } from "../lib/types";
import type { AugmentDetail } from "../../shared/api";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import {
  formatDuration,
  formatNumber,
  formatPatch,
  formatTimeAgo,
  gameEndedAt,
  kdaRatio,
} from "../lib/format";
import { byGameLength, byMonth, byQueue, winRateBoost, type Bucket } from "../lib/itemStats";
import ChampionIcon from "./ChampionIcon";
import { Panel } from "./Panel";
import { queueLabel } from "./QueueSelect";
import WinRateBar from "./WinRateBar";

const ROW = "rounded-card border border-lol-border/40 bg-black/25";
const COMPARE =
  "grid grid-cols-[minmax(104px,1fr)_minmax(54px,2fr)_68px_64px_52px] items-center gap-3";

// Panel heading of the detail pages: section size, an optional note on the right
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex min-h-8 flex-wrap items-center justify-between gap-3">
      <h2 className="text-section font-semibold tracking-[-0.044em] text-lol-text-bright">
        {children}
      </h2>
      {aside}
    </div>
  );
}

type Insights = Pick<ItemDetail, "picks" | "wins" | "baseline" | "champions" | "patchBreakdown">;
type Games = ItemDetail["champions"][number]["matches"];

function hint(text: string) {
  return <span className="text-caption text-lol-text">{text}</span>;
}

function Empty({ text = "Not enough data" }: { text?: string }) {
  return <p className="py-9 text-center text-body text-fg-subtle">{text}</p>;
}

// Averages of the games with the item next to the games without it. For an augment (`cc` given) the
// games without it are on the same champions, and there is no win rate: Riot forbids showing it.
function Comparison({
  data,
  games,
  noun,
  cc,
}: {
  data: Insights;
  games: Games;
  noun: string;
  cc?: { mine: number | null; other: number | null };
}) {
  const base = data.baseline;
  const average = (pick: (g: Games[number]) => number) =>
    games.length ? games.reduce((sum, g) => sum + pick(g), 0) / games.length : null;
  const scored = games.filter((g) => g.score != null);
  const total = (pick: (g: Games[number]) => number) => games.reduce((n, g) => n + pick(g), 0);
  const kda = (k: number, d: number, a: number) => (k + a) / Math.max(d, 1);
  const whole = (v: number) => formatNumber(Math.round(v));

  const rows: Array<{
    label: string;
    mine: number | null;
    other: number | null;
    show: (v: number) => string;
  }> = [
    ...(cc
      ? []
      : [
          {
            label: "Win rate",
            mine: data.picks ? (data.wins / data.picks) * 100 : null,
            other: base.games ? (base.wins / base.games) * 100 : null,
            show: (v: number) => `${v.toFixed(1)}%`,
          },
        ]),
    {
      label: "KDA",
      mine: games.length
        ? kda(
            total((g) => g.kills),
            total((g) => g.deaths),
            total((g) => g.assists),
          )
        : null,
      other: base.games ? kda(base.kills, base.deaths, base.assists) : null,
      show: (v) => v.toFixed(2),
    },
    { label: "Damage dealt", mine: average((g) => g.damage), other: base.damage, show: whole },
    { label: "Damage taken", mine: average((g) => g.taken), other: base.taken, show: whole },
    { label: "Gold earned", mine: average((g) => g.gold), other: base.gold, show: whole },
    { label: "Healing", mine: average((g) => g.heal), other: base.heal, show: whole },
    ...(cc ? [{ label: "Crowd control", ...cc, show: (v: number) => `${v.toFixed(1)}s` }] : []),
    {
      label: "Rating",
      mine: scored.length ? scored.reduce((n, g) => n + g.score!, 0) / scored.length : null,
      other: base.score,
      show: (v) => v.toFixed(1),
    },
    {
      label: "Game length",
      mine: average((g) => g.game_duration),
      other: base.duration,
      show: (v) => formatDuration(Math.round(v)),
    },
  ];

  return (
    <Panel variant="tile">
      <SectionTitle
        aside={hint(
          cc
            ? `${formatNumber(games.length)} games with it · ${formatNumber(base.games)} without`
            : `${formatNumber(base.games)} games without it`,
        )}
      >
        {cc ? "What changes with it" : `With and without this ${noun}`}
      </SectionTitle>
      {cc && (
        <p className="-mt-2 mb-4 text-caption text-lol-text">
          Against games on the same champions without it. Part of the difference is the augment,
          part is when and how it gets picked.
        </p>
      )}
      <div className="flex flex-col">
        {/* The dots are the colours of the two bars */}
        <div className={`${COMPARE} pb-2 text-label font-semibold text-lol-text`}>
          <span />
          <span />
          <span className="flex items-center justify-end gap-1">
            <i className="h-1.5 w-1.5 rounded-full bg-lavender" />
            With
          </span>
          <span className="flex items-center justify-end gap-1">
            <i className="h-1.5 w-1.5 rounded-full bg-white/20" />
            Without
          </span>
          <span className="text-right">Diff</span>
        </div>
        {rows.map(({ label, mine, other, show }) => {
          // A rate differs in points, everything else relative to the value without the item
          const points = label === "Win rate";
          const change =
            mine != null && other ? (points ? mine - other : ((mine - other) / other) * 100) : null;
          const max = Math.max(mine ?? 0, other ?? 0) || 1;
          return (
            <div key={label} className={`${COMPARE} border-t border-line py-3.5 text-body`}>
              <span className="text-lol-text-bright">{label}</span>
              <div className="flex flex-col gap-1">
                <i
                  className="block h-1.5 rounded-full bg-lavender"
                  style={{ width: `${((mine ?? 0) / max) * 100}%` }}
                />
                <i
                  className="block h-1.5 rounded-full bg-white/20"
                  style={{ width: `${((other ?? 0) / max) * 100}%` }}
                />
              </div>
              <b className="text-right tabular-nums text-lol-text-bright">
                {mine != null ? show(mine) : "—"}
              </b>
              <span className="text-right tabular-nums text-lol-text">
                {other != null ? show(other) : "—"}
              </span>
              {/* Neutral colour: "more damage taken" or "longer games" is not better or worse */}
              <span className="text-right text-caption tabular-nums text-lol-text">
                {change != null
                  ? `${Math.round(change) > 0 ? "+" : ""}${Math.round(change) || 0}${points ? " pts" : "%"}`
                  : "—"}
              </span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function BucketList({
  title,
  rows,
  className = "",
}: {
  title: string;
  rows: Bucket[];
  className?: string;
}) {
  return (
    <Panel variant="tile" className={className}>
      <SectionTitle aside={hint("games · win rate")}>{title}</SectionTitle>
      {rows.length === 0 ? (
        <Empty />
      ) : (
        <div className="flex max-h-[300px] flex-col gap-1.5 overflow-y-auto pr-1">
          {rows.map((row) => (
            <div
              key={row.label}
              className={`flex h-10 shrink-0 items-center gap-3 px-3 text-body ${ROW}`}
            >
              <span
                title={row.label}
                className="min-w-0 flex-1 truncate font-semibold text-lol-text-bright"
              >
                {row.label}
              </span>
              <span className="text-caption tabular-nums text-lol-text">{row.games}x</span>
              <div className="w-[58%] shrink-0 [&_.grow-x]:!bg-positive">
                <WinRateBar wins={row.wins} total={row.games} />
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

function ChampionRanking({
  title,
  note,
  rows,
}: {
  title: string;
  note: string;
  rows: Array<{ id: number; detail: string; value: ReactNode }>;
}) {
  const champions = useChampionData();
  return (
    <Panel variant="tile">
      <SectionTitle aside={hint(note)}>{title}</SectionTitle>
      {rows.length === 0 ? (
        <Empty />
      ) : (
        <div className="flex flex-col gap-1.5">
          {rows.map((row) => (
            <Link
              key={row.id}
              to={`/champions/${row.id}`}
              className={`flex items-center gap-3 px-3 py-2 transition-colors hover:bg-white/[0.04] ${ROW}`}
            >
              <ChampionIcon championId={row.id} size={38} className="rounded-tile" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-body font-semibold text-lol-text-bright">
                  {getChampionName(champions, row.id)}
                </div>
                <div className="text-caption text-lol-text">{row.detail}</div>
              </div>
              <div className="text-section font-bold tabular-nums brightness-125">{row.value}</div>
            </Link>
          ))}
        </div>
      )}
    </Panel>
  );
}

function Records({ games, noun }: { games: Games; noun: string }) {
  const champions = useChampionData();
  if (games.length === 0) return null;
  const records: Array<[string, (g: Games[number]) => number, (v: number) => string]> = [
    ["Most kills", (g) => g.kills, String],
    ["Most assists", (g) => g.assists, String],
    ["Most damage", (g) => g.damage, formatNumber],
    ["Most damage taken", (g) => g.taken, formatNumber],
    ["Most gold", (g) => g.gold, formatNumber],
    ["Longest game", (g) => g.game_duration, formatDuration],
  ];
  return (
    <Panel variant="tile">
      <SectionTitle aside={hint("click to open the match")}>Records with this {noun}</SectionTitle>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {records.map(([label, pick, show]) => {
          const best = games.reduce((top, g) => (pick(g) > pick(top) ? g : top));
          return (
            <Link
              key={label}
              to={`/match/${best.game_id}`}
              className={`flex min-w-0 flex-col items-center px-3 py-5 text-center transition-colors hover:border-lavender/60 ${ROW}`}
            >
              <ChampionIcon championId={best.champion_id} size={60} className="rounded-tile" />
              <span className="mt-2 max-w-full truncate text-caption font-semibold text-lol-text-bright">
                {getChampionName(champions, best.champion_id)}
              </span>
              <span className="mt-1 text-[length:var(--rr-context)] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-lol-text-bright">
                {show(pick(best))}
              </span>
              <span className="mt-1 text-body text-lol-text">{label}</span>
            </Link>
          );
        })}
      </div>
    </Panel>
  );
}

function RecentGames({ games, noun }: { games: Games; noun: string }) {
  const champions = useChampionData();
  return (
    <Panel variant="tile">
      <SectionTitle aside={hint(`last ${Math.min(10, games.length)}`)}>
        Recent games with this {noun}
      </SectionTitle>
      <div className="grid grid-cols-1 gap-1.5 min-[106rem]:grid-cols-2">
        {games.slice(0, 10).map((g) => (
          <Link
            // Two tracked accounts can share a game
            key={`${g.game_id}-${g.champion_id}`}
            to={`/match/${g.game_id}`}
            className={`flex items-center gap-3 px-3 py-2 text-body transition-colors hover:bg-white/[0.04] ${ROW}`}
          >
            <ChampionIcon championId={g.champion_id} size={46} className="rounded-tile" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-title font-bold text-lol-text-bright">
                {getChampionName(champions, g.champion_id)}
              </div>
              <div className="truncate text-caption text-lol-text">
                {queueLabel(g.queue_id)} · {formatTimeAgo(gameEndedAt(g))}
              </div>
            </div>
            <div className="w-24 text-center">
              <div className="font-bold tabular-nums text-lol-text-bright">
                {g.kills} / <span className="text-lol-loss-text">{g.deaths}</span> / {g.assists}
              </div>
              <div className="text-caption text-lol-text">
                {kdaRatio(g.kills, g.deaths, g.assists)} KDA
              </div>
            </div>
            <div className="w-20 text-right">
              <div className="font-bold tabular-nums text-lol-text-bright">
                {formatNumber(g.damage)}
              </div>
              <div className="text-caption text-lol-text">damage</div>
            </div>
            <div
              className={`w-10 text-right text-section font-bold tabular-nums brightness-125 ${
                g.score != null ? scoreClass(g.score) : "text-fg-subtle"
              }`}
            >
              {g.score != null ? g.score.toFixed(0) : "—"}
            </div>
          </Link>
        ))}
      </div>
    </Panel>
  );
}

// One bar per month: win rate against a dashed 50% line, games and month underneath
function MonthBars({ months, label }: { months: Bucket[]; label: (month: string) => string }) {
  const mode = useQualityMode();
  const games = months.reduce((n, m) => n + m.games, 0);
  const wins = months.reduce((n, m) => n + m.wins, 0);
  const years = [
    ...new Set([months[0].label, months.at(-1)?.label ?? ""].map((m) => m.slice(0, 4))),
  ];
  const axis = "w-12 shrink-0 text-caption text-lol-text";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="flex flex-wrap items-baseline gap-2 text-caption text-lol-text">
          <b className="text-[length:var(--rr-context)] font-semibold tabular-nums text-lol-text-bright">
            {((wins / games) * 100).toFixed(1)}%
          </b>
          <span className="font-semibold text-positive">{wins}W</span>
          <span className="font-semibold text-negative">{games - wins}L</span>
          <span>
            · {formatNumber(games)} games in chart · {years.join("–")}
          </span>
        </p>
        <span className="flex items-center gap-2 text-label font-semibold text-lol-text-bright">
          <i className="w-5 border-t-2 border-dashed border-lavender" />
          Reference 50%
        </span>
      </div>
      <div className="flex">
        <div
          className={`${axis} flex h-[clamp(180px,calc(var(--cw,1200px)*0.18),336px)] flex-col justify-between`}
        >
          <span className="-mt-2">100%</span>
          <span>50%</span>
          <span className="-mb-2">0%</span>
        </div>
        <div className="relative flex h-[clamp(180px,calc(var(--cw,1200px)*0.18),336px)] flex-1 items-end justify-around gap-2 border-b border-line">
          <i className="pointer-events-none absolute inset-x-0 top-1/2 z-10 border-t-2 border-dashed border-lavender" />
          {months.map((m) => {
            const rate = (m.wins / m.games) * 100;
            return (
              <span
                key={m.label}
                title={`${label(m.label)} ${m.label.slice(0, 4)} · ${rate.toFixed(1)}% · ${m.games} games`}
                className="relative w-full max-w-7 rounded-t-[5px]"
                style={{
                  height: `${Math.max(rate, 1)}%`,
                  backgroundColor: rateColor(rate, m.games, mode),
                }}
              />
            );
          })}
        </div>
      </div>
      <div className="-mt-2 flex text-center text-caption">
        <span className={`${axis} text-left`}>Games</span>
        <div className="flex flex-1 justify-around gap-2">
          {months.map((m) => (
            <span key={m.label} className="flex w-full max-w-7 flex-col">
              <b className="font-semibold tabular-nums text-lol-text-bright">{m.games}</b>
              <span className="text-lol-text-bright">{label(m.label)}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

const newestFirst = (champions: Insights["champions"]) =>
  champions.flatMap((row) => row.matches).sort((a, b) => b.game_creation - a.game_creation);

// Games per patch as bars against the busiest one
function PatchPicks({ rows }: { rows: Insights["patchBreakdown"] }) {
  const most = Math.max(1, ...rows.map((row) => row.games));
  return (
    <Panel variant="tile">
      <SectionTitle aside={hint("games with it")}>By patch</SectionTitle>
      <div className="flex flex-col gap-1.5">
        {rows.map((row) => (
          <div
            key={row.patch}
            className={`flex h-10 items-center gap-3 px-3 text-body tabular-nums ${ROW}`}
          >
            <span className="w-20 shrink-0 font-semibold text-lol-text-bright">
              {formatPatch(row.patch.split(".").slice(0, 2).join("."))}
            </span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
              <i
                className="block h-full rounded-full bg-lavender"
                style={{ width: `${(row.games / most) * 100}%` }}
              />
            </span>
            <span className="w-12 text-right text-caption text-lol-text">{row.games}x</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

const MIN_CHAMPION_GAMES = 5;

export function AugmentInsights({ data }: { data: AugmentDetail }) {
  const games = newestFirst(data.champions);
  // Champions never played without it have nothing to be compared with
  const compared = newestFirst(data.champions.filter((row) => row.championGames > row.games));
  const usual = (data.picks / Math.max(1, data.totalGames)) * 100;
  const share = (row: Insights["champions"][number]) => (row.games / row.championGames) * 100;
  const keen = data.champions
    .filter((row) => row.championGames >= MIN_CHAMPION_GAMES && share(row) > usual)
    .sort((a, b) => share(b) - share(a) || b.games - a.games)
    .slice(0, 6);
  return (
    <>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Comparison
          data={data}
          games={compared}
          noun="augment"
          cc={{ mine: data.ccWith, other: data.baseline.cc }}
        />
        <div className="flex min-w-0 flex-col gap-5">
          <ChampionRanking
            title="Taken more than usual on"
            note={`usual: ${usual.toFixed(1)}% of games · min ${MIN_CHAMPION_GAMES} games`}
            rows={keen.map((row) => ({
              id: row.champion_id,
              detail: `${row.games} of ${row.championGames} games`,
              value: `${share(row).toFixed(0)}%`,
            }))}
          />
          <PatchPicks rows={data.patchBreakdown} />
        </div>
      </div>
      <Records games={games} noun="augment" />
      <div id="recent-games" className="scroll-mt-4">
        <RecentGames games={games} noun="augment" />
      </div>
    </>
  );
}

export function ItemInsights({ data }: { data: Insights }) {
  const noun = "item";
  const games = newestFirst(data.champions);
  const months = byMonth(games).slice(-12);
  const monthName = (label: string) =>
    new Date(`${label}-01T12:00:00`).toLocaleDateString("en-US", { month: "short" });

  const boosted = data.champions
    .map((row) => ({ row, boost: winRateBoost(row) }))
    .filter((entry): entry is { row: Insights["champions"][number]; boost: number } => {
      return entry.boost != null;
    })
    .sort((a, b) => b.boost - a.boost);
  const rated = data.champions.filter((row) => row.games >= 5);
  const byRate = [...rated].sort((a, b) => b.wins / b.games - a.wins / a.games);
  const boostRows = (entries: typeof boosted) =>
    entries.map(({ row, boost }) => ({
      id: row.champion_id,
      detail: `${row.games} games with it · ${row.championGames - row.games} without`,
      value: (
        <span className={boost >= 0 ? "text-lol-win" : "text-lol-loss-text"}>
          {boost >= 0 ? "+" : ""}
          {boost.toFixed(0)} pts
        </span>
      ),
    }));

  return (
    <>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Comparison data={data} games={games} noun={noun} />
        <Panel variant="tile">
          <SectionTitle aside={hint("last 12 months played · dashed line: 50%")}>
            Win rate over time
          </SectionTitle>
          {months.length >= 2 ? (
            <MonthBars months={months} label={monthName} />
          ) : (
            <Empty text={`Play with this ${noun} in two different months to see a trend`} />
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          <BucketList title="By game length" rows={byGameLength(games)} />
          <BucketList title="By mode" rows={byQueue(games, queueLabel)} />
        </div>
        <BucketList
          title="By patch"
          rows={data.patchBreakdown.map((row) => ({
            label: formatPatch(row.patch.split(".").slice(0, 2).join(".")),
            games: row.games,
            wins: row.wins,
          }))}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <ChampionRanking
          title="Best with it"
          note="min 5 games"
          rows={byRate.slice(0, 5).map((row) => ({
            id: row.champion_id,
            detail: `${row.games} games`,
            value: (
              <span className={row.wins * 2 >= row.games ? "text-lol-win" : "text-lol-loss-text"}>
                {((row.wins / row.games) * 100).toFixed(0)}%
              </span>
            ),
          }))}
        />
        <div className="flex min-w-0 flex-col gap-5">
          <ChampionRanking
            title="Biggest boost"
            note="win rate vs without it"
            rows={boostRows(boosted.filter((e) => e.boost > 0).slice(0, 5))}
          />
          <ChampionRanking
            title="Works against you"
            note="win rate vs without it"
            rows={boostRows(
              boosted
                .filter((e) => e.boost < 0)
                .reverse()
                .slice(0, 5),
            )}
          />
        </div>
      </div>

      <Records games={games} noun={noun} />
      <div id="recent-games" className="scroll-mt-4">
        <RecentGames games={games} noun={noun} />
      </div>
    </>
  );
}
