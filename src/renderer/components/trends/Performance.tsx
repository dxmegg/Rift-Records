import { Link } from "react-router-dom";
import type { TrendsData } from "../../../shared/api";
import { useActiveMode } from "../../hooks/useActiveMode";
import { modeHasRoles } from "../../lib/dataMode";
import { getChampionName, useChampionData } from "../../hooks/useChampions";
import { formatCompact, formatGames, formatNumber } from "../../lib/format";
import { MIN_GAMES, per100 } from "../../lib/trendStats";
import ChampionIcon from "../ChampionIcon";
import SummonerIcon from "../SummonerIcon";
import { useQualityMode } from "../QualityValue";
import { rateColor } from "../TrendRate";
import { TipBody } from "../TimeSeriesChart";
import { Delta, Empty, Hover, InfoTip, kdaOf, rate, ROW, Tile, Versus } from "./shared";

const ROLE_ORDER = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "SUPPORT"];
const thousands = formatCompact;

type Month = TrendsData["combatSeries"][number];
const DAY = 86400000;
const dayText = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", { month: "short", day: "numeric" });
// A short part reads as a date, a long one as a month
const partLabel = (m: Month) =>
  m.to - m.from < 20 * DAY
    ? dayText(m.from + (m.to - m.from) / 2)
    : new Date(m.from + (m.to - m.from) / 2).toLocaleDateString("en-GB", {
        month: "short",
        year: m.to - m.from > 200 * DAY ? "2-digit" : undefined,
      });
const partRange = (m: Month) => `${dayText(m.from)} – ${dayText(m.to)}`;

// One figure of the period: the value big, and the parts of the range as columns standing on zero
function StatTile({
  label,
  value,
  months,
  pick,
  format,
  hint,
  good,
}: {
  label: string;
  value: number;
  hint?: string;
  months: Month[];
  pick: (m: Month) => number;
  format: (v: number) => string;
  good?: "up" | "none";
}) {
  const series = months.map(pick);
  const max = Math.max(...series, 1e-9);
  const last = series.length - 1;
  const latest = series[last];
  const before = last > 0 ? series[last - 1] : null;
  const neutral = good === "none";
  const tone = (up: boolean) =>
    neutral ? "var(--theme-text-bright)" : up ? "var(--theme-win)" : "var(--theme-loss-text)";
  return (
    <section className="app-tile flex min-w-0 flex-col !p-6">
      <div className="flex items-center justify-between gap-2">
        <span className="text-card font-semibold text-lol-text-bright">{label}</span>
        <InfoTip>
          {hint ? `${hint}. ` : ""}Columns start at zero, one per part of the range. The arrow
          compares the latest part with the one before it.
        </InfoTip>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <b className="font-display text-headline font-bold leading-tight tabular-nums text-lol-text-bright">
          {format(value)}
        </b>
        {before != null && (
          <span className="text-title text-lol-text">
            <b style={{ color: tone(latest >= before) }}>
              {latest >= before ? "▲" : "▼"} {format(Math.abs(latest - before))}
            </b>
            , was {format(before)}
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-1 items-stretch gap-2 pt-6" style={{ minHeight: 136 }}>
        {months.map((month, i) => (
          <Hover
            key={month.from}
            tip={
              <TipBody
                title={partRange(month)}
                value={format(series[i])}
                compare={
                  <>
                    {i > 0 && (
                      <Delta
                        value={series[i]}
                        to={series[i - 1]}
                        what="the part before"
                        unit=""
                        digits={1}
                        shown={format(series[i - 1])}
                        good={good}
                      />
                    )}
                    <Delta
                      value={series[i]}
                      to={value}
                      what="your range average"
                      unit=""
                      digits={1}
                      shown={format(value)}
                      good={good}
                    />
                  </>
                }
              />
            }
          >
            <div className="relative min-w-0 flex-1">
              <div
                className={`grow-y absolute inset-x-0 mx-auto w-[64%] max-w-12 bottom-0 rounded-tile transition-[filter] hover:brightness-125 ${
                  i === last ? "bg-lavender" : "bg-lavender/45"
                }`}
                style={{ height: `${Math.max(3, (series[i] / max) * 100)}%` }}
              >
                <b className="absolute inset-x-0 -top-6 text-center text-body font-semibold -mx-3 tabular-nums text-lol-text-bright">
                  {format(series[i])}
                </b>
              </div>
            </div>
          </Hover>
        ))}
      </div>
      <div className="mt-2 flex gap-2 text-center">
        {months.map((month) => (
          <div key={month.from} className="min-w-0 flex-1 truncate text-body text-lol-text">
            {partLabel(month)}
          </div>
        ))}
      </div>
    </section>
  );
}

// Three as a podium, the rest as rows; every champion is on the Champions page
function Champions({
  title,
  note,
  rows,
}: {
  title: string;
  note: string;
  rows: TrendsData["championTop"];
}) {
  const quality = useQualityMode();
  const champions = useChampionData();
  return (
    <Tile
      title={title}
      note={
        <span>
          {note} ·{" "}
          <Link to="/champions" className="text-lol-crimson-bright hover:underline">
            all champions
          </Link>
        </span>
      }
    >
      {rows.length === 0 ? (
        <Empty />
      ) : (
        <div className="flex flex-1 flex-col gap-2">
          <div className="grid grid-cols-3 gap-2">
            {rows.slice(0, 3).map((c, i) => (
              <Link
                key={c.championId}
                to={`/champions/${c.championId}`}
                className={`relative flex min-w-0 flex-col items-center gap-0.5 bg-[linear-gradient(165deg,color-mix(in_srgb,var(--theme-crimson)_28%,transparent),transparent_75%)] p-3 transition-[filter] hover:brightness-125 ${ROW}`}
              >
                <span className="absolute right-2 top-1 font-display text-section font-bold text-fg-subtle">
                  #{i + 1}
                </span>
                <ChampionIcon championId={c.championId} size={52} className="rounded-card" />
                <span className="max-w-full truncate font-display text-title font-bold text-lol-text-bright">
                  {getChampionName(champions, c.championId)}
                </span>
                <b
                  className="font-display text-lead leading-tight tabular-nums"
                  style={{ color: rateColor(rate(c.wins, c.games), c.games, quality) }}
                >
                  {rate(c.wins, c.games).toFixed(0)}%
                </b>
                <span className="text-title text-lol-text">{c.games} games</span>
                <span className="text-title text-lol-assist">
                  {kdaOf(c.kills, c.deaths, c.assists).toFixed(2)} KDA
                </span>
              </Link>
            ))}
          </div>
          <div className="flex flex-1 flex-col gap-1.5">
            {rows.slice(3, 10).map((c, i) => {
              const value = rate(c.wins, c.games);
              return (
                <Link
                  key={c.championId}
                  to={`/champions/${c.championId}`}
                  className={`flex flex-1 items-center gap-3 px-3 py-1.5 hover:bg-white/[0.04] ${ROW}`}
                >
                  <span className="w-5 text-center font-display text-title text-lol-text">
                    {i + 4}
                  </span>
                  <ChampionIcon championId={c.championId} size={40} />
                  <span className="min-w-0 flex-1 truncate text-title font-semibold text-lol-text-bright">
                    {getChampionName(champions, c.championId)}
                  </span>
                  <span className="w-20 text-right text-title text-lol-text">{c.games} games</span>
                  <span className="w-20 text-right text-title text-lol-assist">
                    {kdaOf(c.kills, c.deaths, c.assists).toFixed(2)} KDA
                  </span>
                  <div className="hidden h-2 w-24 overflow-hidden rounded-full bg-white/[0.08] sm:block">
                    <div
                      className="h-full rounded-item"
                      style={{
                        width: `${value}%`,
                        backgroundColor: rateColor(value, c.games, quality),
                      }}
                    />
                  </div>
                  <b
                    className="w-12 text-right font-display text-section tabular-nums"
                    style={{ color: rateColor(value, c.games, quality) }}
                  >
                    {value.toFixed(0)}%
                  </b>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </Tile>
  );
}

// How far playing with each partner sits from your own average
function Duos({ duos, average }: { duos: TrendsData["topDuos"]; average: number }) {
  const quality = useQualityMode();
  return (
    <Tile
      title="Duo partners"
      note={
        <span>
          bar and ± are against your {average.toFixed(0)}% ·{" "}
          <Link to="/friends" className="text-lol-crimson-bright hover:underline">
            all friends
          </Link>
        </span>
      }
    >
      {duos.length === 0 ? (
        <Empty text="No duo data" />
      ) : (
        <div className="grid flex-1 auto-rows-fr gap-2">
          {duos.slice(0, 6).map((duo) => {
            const delta = duo.winRate - average;
            // 20 points either way fills the half
            const width = Math.min(50, Math.abs(delta) * 2.5);
            return (
              <div key={duo.puuid} className={`flex items-center gap-3 px-3 py-1 ${ROW}`}>
                <SummonerIcon iconId={duo.profileIcon} size={44} />
                <div className="w-32 shrink-0">
                  <div className="truncate text-title font-bold text-lol-text-bright">
                    {duo.gameName}
                  </div>
                  <div className="text-body text-lol-text">{duo.games} games</div>
                </div>
                <div className="relative h-3 flex-1 overflow-hidden rounded-tile bg-white/[0.06]">
                  <div
                    className={`absolute inset-y-0.5 rounded-tile ${delta >= 0 ? "bg-lol-win" : "bg-lol-loss"}`}
                    style={
                      delta >= 0
                        ? { left: "50%", width: `${width}%` }
                        : { right: "50%", width: `${width}%` }
                    }
                  />
                  <i className="absolute inset-y-0 left-1/2 w-px bg-white/60" />
                </div>
                <div className="w-14 text-right leading-tight">
                  <b
                    className="font-display text-section tabular-nums"
                    style={{ color: rateColor(duo.winRate, duo.games, quality) }}
                  >
                    {duo.winRate.toFixed(0)}%
                  </b>
                  <div
                    className="text-body font-mono tabular-nums"
                    style={{ color: delta >= 0 ? "var(--theme-win)" : "var(--theme-loss-text)" }}
                  >
                    {delta >= 0 ? "+" : "−"}
                    {Math.abs(delta).toFixed(0)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Tile>
  );
}

function Damage({ data, games }: { data: TrendsData; games: number }) {
  const types = [
    { label: "Physical", value: data.damageSplit.physical, color: "var(--theme-orange)" },
    { label: "Magic", value: data.damageSplit.magic, color: "var(--theme-assist)" },
    { label: "True", value: data.damageSplit.true, color: "var(--theme-text-bright)" },
  ];
  const total = types.reduce((sum, t) => sum + t.value, 0);
  const { dealt, taken } = data.damageByResult;
  return (
    <Tile
      title="Damage"
      note={`${formatNumber(Math.round(total / Math.max(games, 1)))} dealt per game`}
    >
      {total === 0 ? (
        <Empty />
      ) : (
        <div className="grid flex-1 auto-rows-fr items-center gap-2">
          <div className="flex h-6 overflow-hidden rounded-tile">
            {types.map((t) => (
              <Hover
                key={t.label}
                tip={`${t.label}: ${formatNumber(Math.round(t.value / Math.max(games, 1)))} per game`}
              >
                <div
                  className="h-full hover:brightness-125"
                  style={{ width: `${(t.value / total) * 100}%`, backgroundColor: t.color }}
                />
              </Hover>
            ))}
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-title text-lol-text">
            {types.map((t) => (
              <span key={t.label} className="inline-flex items-center gap-1.5">
                <i className="h-2 w-2 rounded-full" style={{ backgroundColor: t.color }} />
                {t.label}{" "}
                <b className="text-lol-text-bright">{((t.value / total) * 100).toFixed(0)}%</b>
              </span>
            ))}
          </div>
          <Versus label="To champions" win={dealt.win} loss={dealt.loss} format={thousands} />
          <Versus label="Taken" win={taken.win} loss={taken.loss} format={thousands} />
        </div>
      )}
    </Tile>
  );
}

// Colours that climb with the rank of the kill
const MULTIKILLS = [
  ["Double", "doubles", "var(--theme-assist)"],
  ["Triple", "triples", "var(--theme-win)"],
  ["Quadra", "quadras", "var(--theme-orange)"],
  ["Penta", "pentas", "var(--theme-gold)"],
] as const;

function Multikills({ data, className }: { data: TrendsData; className?: string }) {
  const { multikills: m } = data;
  const previous = m.previous && m.previous.games > 0 ? m.previous : null;
  return (
    <Tile
      title="Multikills"
      info="How many multikills you get per 100 games, with the change against the period before."
      className={className}
    >
      {m.games === 0 ? (
        <Empty />
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {MULTIKILLS.map(([label, key, color]) => {
              const now = per100(m[key], m.games);
              const then = previous ? per100(previous[key], previous.games) : null;
              return (
                <Hover
                  key={key}
                  tip={
                    <TipBody
                      title={label}
                      value={now.toFixed(1)}
                      valueColor={color}
                      compare={
                        then != null && (
                          <Delta
                            value={now}
                            to={then}
                            what="the period before"
                            unit=""
                            digits={1}
                            shown={then.toFixed(1)}
                          />
                        )
                      }
                      detail={`${formatNumber(m[key])} ${key} in ${formatNumber(m.games)} games`}
                    />
                  }
                >
                  <div
                    className="rounded-card border p-3 text-center"
                    style={{
                      borderColor: `color-mix(in srgb, ${color} 55%, transparent)`,
                      backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`,
                    }}
                  >
                    <div className="text-body font-bold " style={{ color }}>
                      {label}
                    </div>
                    <div
                      className="font-display text-display font-bold leading-tight tabular-nums"
                      style={{ color }}
                    >
                      {now.toFixed(1)}
                    </div>
                    <div className="text-body text-lol-text">per 100 games</div>
                    <div className="text-title text-lol-text-bright">
                      {formatNumber(m[key])} total
                    </div>
                    {then != null && (
                      <div className="text-body text-lol-text">
                        <b
                          style={{
                            color: now >= then ? "var(--theme-win)" : "var(--theme-loss-text)",
                          }}
                        >
                          {now >= then ? "▲" : "▼"} {Math.abs(now - then).toFixed(1)}
                        </b>
                        , was {then.toFixed(1)}
                      </div>
                    )}
                  </div>
                </Hover>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className={`px-3 py-2 text-center ${ROW}`}>
              <div className="font-display text-section font-bold tabular-nums text-lol-gold">
                {formatNumber(m.pentaGames)}
              </div>
              <div className="text-body text-lol-text">games with a pentakill</div>
            </div>
            <div className={`px-3 py-2 text-center ${ROW}`}>
              <div className="font-display text-section font-bold tabular-nums text-lol-text-bright">
                {m.longestSpree}
              </div>
              <div className="text-body text-lol-text">longest killing spree</div>
            </div>
          </div>
        </div>
      )}
    </Tile>
  );
}

function Objectives({ data }: { data: TrendsData }) {
  // A mode without an objective (no dragons in ARAM) shows no row for it
  const rows = (
    [
      ["Dragons", data.objectiveControl.dragons],
      ["Barons", data.objectiveControl.barons],
      ["Towers", data.objectiveControl.towers],
      ["Inhibitors", data.objectiveControl.inhibitors],
      ["First blood", data.objectiveControl.firstBlood],
    ] as const
  ).filter(([, v]) => Number(v.win) + Number(v.loss) > 0);
  return (
    <Tile
      title="Objectives"
      info="Per game: how many you took in your wins (left) and in your losses (right)."
    >
      {rows.length === 0 ? (
        <Empty />
      ) : (
        <div className="grid flex-1 auto-rows-fr items-center gap-2">
          {rows.map(([label, values]) => (
            <Versus
              key={label}
              label={label}
              win={Number(values.win)}
              loss={Number(values.loss)}
              format={(v) => (label === "First blood" ? `${v.toFixed(0)}%` : v.toFixed(2))}
            />
          ))}
        </div>
      )}
    </Tile>
  );
}

export function Performance({
  data,
  games,
  average,
}: {
  data: TrendsData;
  games: number;
  average: number;
}) {
  const quality = useQualityMode();
  const [mode] = useActiveMode();
  const { combatEconomy: combat, combatSeries: months } = data;
  const decimal = (v: number) => v.toFixed(1);
  const whole = (v: number) => formatNumber(Math.round(v));
  const percent = (v: number) => `${v.toFixed(1)}%`;
  const seconds = (v: number) => `${v.toFixed(1)} s`;
  const stats: Array<{
    label: string;
    value: number;
    pick: (m: Month) => number;
    format: (v: number) => string;
    hint?: string;
    good?: "up" | "none";
  }> = combat
    ? [
        { label: "Damage / min", value: combat.dpm, pick: (m) => m.dpm, format: whole },
        { label: "Gold / min", value: combat.gpm, pick: (m) => m.gpm, format: whole },
        // Arena has no minions
        ...(mode === "arena"
          ? []
          : [
              {
                label: "CS / min",
                value: combat.cspm,
                pick: (m: Month) => m.cspm,
                format: decimal,
              },
            ]),
        {
          label: "Kill participation",
          value: combat.killParticipation,
          pick: (m) => m.killParticipation,
          format: percent,
        },
        {
          label: "Damage taken",
          value: combat.damageTaken,
          pick: (m) => m.damageTaken,
          format: thousands,
          good: "none",
        },
      ]
    : [];
  // The sixth tile is Vision where the mode has it, otherwise CC time: never a seventh, so the grid has no lone tile
  if (combat && combat.vision >= 0.05) {
    stats.push({
      label: "Vision score",
      value: combat.vision,
      pick: (m) => m.vision ?? 0,
      format: decimal,
    });
  } else if (combat) {
    stats.push({
      label: "CC time / game",
      value: combat.ccTime,
      pick: (m) => m.ccTime,
      format: seconds,
      hint: "Depends on the champions you played",
      good: "none",
    });
  }
  const roleStats = new Map(
    data.roleBreakdown.map((r) => [r.role === "UTILITY" ? "SUPPORT" : r.role, r]),
  );
  const roles = (modeHasRoles(mode) ? ROLE_ORDER : []).flatMap((role) => {
    const found = roleStats.get(role);
    return found && found.games > 0 ? [{ ...found, role }] : [];
  });

  return (
    <div className="flex flex-col gap-3">
      {combat && months.length > 0 && (
        <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-2 xl:grid-cols-3">
          {stats.map((s) => (
            <StatTile
              key={s.label}
              label={s.label}
              value={s.value}
              months={months}
              pick={s.pick}
              format={s.format}
              hint={s.hint}
              good={s.good}
            />
          ))}
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Champions title="Most played" note="this period" rows={data.championMost} />
        <Champions title="Best win rate" note="min 10 games" rows={data.championTop} />
      </div>
      <div
        className={`grid grid-cols-1 gap-3 ${mode === "arena" ? "xl:grid-cols-2" : "xl:grid-cols-3"}`}
      >
        <Duos duos={data.topDuos} average={average} />
        <Damage data={data} games={games} />
        {mode !== "arena" && <Objectives data={data} />}
      </div>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Multikills data={data} className={roles.length > 0 ? "" : "xl:col-span-3"} />
        {roles.length > 0 && (
          <Tile title="Roles" info="Games with an assigned position." className="xl:col-span-2">
            <div className="grid grid-cols-5 gap-2">
              {roles.map((r) => (
                <div key={r.role} className={`p-2 text-center ${ROW}`}>
                  <div
                    className="font-display text-section font-bold tabular-nums"
                    style={{
                      color:
                        r.games < MIN_GAMES
                          ? "var(--theme-text)"
                          : rateColor(rate(r.wins, r.games), r.games, quality),
                    }}
                  >
                    {rate(r.wins, r.games).toFixed(0)}%
                  </div>
                  <div className="text-caption font-bold  text-lol-text-bright">{r.role}</div>
                  <div className="text-title text-lol-text">{r.games} games</div>
                </div>
              ))}
            </div>
          </Tile>
        )}
      </div>
      {data.bans.top.length > 0 && <Bans bans={data.bans} />}
    </div>
  );
}

function Bans({ bans }: { bans: TrendsData["bans"] }) {
  const champions = useChampionData();
  return (
    <Tile title="Most banned" note={`by either team, ${formatNumber(bans.games)} games with bans`}>
      <div className="grid grid-cols-5 gap-2 xl:grid-cols-10">
        {bans.top.map((ban) => (
          <Link
            key={ban.championId}
            to={`/champions/${ban.championId}`}
            className={`flex min-w-0 flex-col items-center gap-0.5 p-2 text-center hover:bg-white/[0.06] ${ROW}`}
          >
            <ChampionIcon championId={ban.championId} size={44} className="rounded-tile" />
            <span className="max-w-full truncate text-caption font-bold text-lol-text-bright">
              {getChampionName(champions, ban.championId)}
            </span>
            <b className="font-display text-title tabular-nums text-lol-text-bright">
              {rate(ban.games, bans.games).toFixed(0)}%
            </b>
            <span className="text-caption text-lol-text">{formatGames(ban.games)}</span>
          </Link>
        ))}
      </div>
    </Tile>
  );
}
