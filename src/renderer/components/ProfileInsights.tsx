import { SESSION_GAP_MS } from "../../shared/session.ts";
import { useViewState } from "../hooks/useViewState";
import { QualityValue } from "./QualityValue";
import { rateColor, rateTier, WinRate } from "./TrendRate";
import { qualityClass } from "../lib/quality";
import { qualityMode } from "../../shared/queues";
import { useScopedIpc } from "../hooks/useIpc";
import { scoreClass } from "../lib/quality";
import { formatNumber } from "../lib/format";
import { memo, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { AugmentStats, HomeTimePeriod, MatchListItem } from "../../shared/api";
import {
  getAugmentName,
  getChampionName,
  useAugmentData,
  useChampionData,
} from "../hooks/useChampions";
import { useScopedQueue } from "../lib/historyScope";
import AugmentIcon from "./AugmentIcon";
import ChampionIcon from "./ChampionIcon";
import { FilterChip } from "./FilterChip";
import { Panel } from "./Panel";
import { SectionTitle } from "./SectionTitle";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// A pause longer than this ends a session
const SESSIONS_SHOWN = 5;
const SESSION_ICONS = 14;
const AUGMENTS_COLLAPSED = 5;
// Name column is capped so Picks sits right beside it and the champions fill the middle
const AUGMENT_COLS =
  "grid-cols-[minmax(160px,1.4fr)_46px_138px_minmax(90px,1fr)_56px_72px_minmax(96px,1fr)_32px]";

const RARITIES = [
  {
    key: "kPrismatic",
    label: "Prismatic",
    dot: "bg-fuchsia-400",
    text: "text-fuchsia-300",
  },
  {
    key: "kGold",
    label: "Gold",
    dot: "bg-yellow-400",
    text: "text-yellow-300",
  },
  {
    key: "kSilver",
    label: "Silver",
    dot: "bg-slate-300",
    text: "text-slate-200",
  },
];

type AugmentSort = "picks" | "winrate" | "score";
const SORTS: Array<{ id: AugmentSort; label: string }> = [
  { id: "picks", label: "Most picked" },
  { id: "winrate", label: "Win rate" },
  { id: "score", label: "Rating" },
];

const rate = (wins: number, games: number) => (games > 0 ? (wins / games) * 100 : 0);

export const ProfileAugments = memo(function ProfileAugments({
  account,
  timePeriod,
}: {
  account: string;
  timePeriod: HomeTimePeriod;
}) {
  const queue = useScopedQueue(undefined);
  const augmentData = useAugmentData(undefined);
  const { data: stats, error } = useScopedIpc<AugmentStats[]>(
    () => window.api.getAugmentStats(undefined, undefined, queue, account, timePeriod),
    [account, timePeriod, queue],
  );
  const [rarity, setRarity] = useViewState<string | null>("profile.augRarity", null);
  const [sort, setSort] = useViewState<AugmentSort>("profile.augSort", "picks");
  const [showAll, setShowAll] = useState(false);

  const rows = useMemo(() => {
    const filtered = (stats ?? []).filter(
      (s) => !rarity || augmentData[s.augment_id]?.rarity === rarity,
    );
    // Win rate and score over one or two picks are noise, so those sorts need a small sample
    const pool = sort === "picks" ? filtered : filtered.filter((s) => s.picks >= 3);
    const key = (s: AugmentStats) =>
      sort === "winrate" ? rate(s.wins, s.picks) : sort === "score" ? (s.avgScore ?? -1) : s.picks;
    return [...pool].sort((a, b) => key(b) - key(a) || b.picks - a.picks);
  }, [stats, rarity, sort, augmentData]);

  const maxPicks = Math.max(1, ...(stats ?? []).map((s) => s.picks));
  // Win rate over every augment pick, the baseline for the "vs average" column
  const overallRate = rate(
    (stats ?? []).reduce((sum, s) => sum + s.wins, 0),
    (stats ?? []).reduce((sum, s) => sum + s.picks, 0),
  );
  // Signature pick, best and weakest win rate, the last two only over augments with a real sample
  const highlights = useMemo(() => {
    const all = stats ?? [];
    const sampled = all.filter((s) => s.picks >= 5);
    const top = (rows: AugmentStats[], key: (s: AugmentStats) => number) =>
      rows.length ? rows.reduce((a, b) => (key(b) > key(a) ? b : a)) : undefined;
    const signature = top(all, (s) => s.picks);
    const winning = top(sampled, (s) => rate(s.wins, s.picks));
    const weakest = top(sampled, (s) => -rate(s.wins, s.picks));
    const good = "text-lol-crimson-bright";
    return [
      signature && {
        label: "Signature pick",
        tone: good,
        row: signature,
        detail: `${signature.picks} picks · ${rate(signature.wins, signature.picks).toFixed(1)}% win rate`,
      },
      winning && {
        label: "Winning edge",
        tone: "text-lol-win",
        row: winning,
        detail: `${rate(winning.wins, winning.picks).toFixed(1)}% win rate over ${winning.picks} picks`,
      },
      // With one sampled augment, or all level, the best and the weakest are the same one
      weakest !== winning &&
        weakest && {
          label: "Weakest pick",
          tone: "text-lol-loss-text",
          row: weakest,
          detail: `${rate(weakest.wins, weakest.picks).toFixed(1)}% win rate over ${weakest.picks} picks`,
        },
    ].filter((h): h is Exclude<typeof h, false | undefined> => Boolean(h));
  }, [stats]);
  const rarityPicks = useMemo(() => {
    const rows = RARITIES.map((r) => ({
      ...r,
      picks: (stats ?? [])
        .filter((s) => augmentData[s.augment_id]?.rarity === r.key)
        .reduce((sum, s) => sum + s.picks, 0),
    }));
    return { rows, total: rows.reduce((sum, r) => sum + r.picks, 0) };
  }, [stats, augmentData]);
  const visible = showAll ? rows : rows.slice(0, AUGMENTS_COLLAPSED);

  return (
    <div className="grid grid-cols-1 gap-5 min-[1440px]:grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)]">
      <Panel variant="tile" className="flex flex-col">
        <SectionTitle
          aside={<span className="text-body text-lol-text">{stats?.length ?? 0} unique</span>}
        >
          Augments
        </SectionTitle>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <FilterChip active={rarity === null} onClick={() => setRarity(null)}>
            All
          </FilterChip>
          {RARITIES.map((r) => (
            <FilterChip key={r.key} active={rarity === r.key} onClick={() => setRarity(r.key)}>
              <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${r.dot}`} />
              {r.label}
            </FilterChip>
          ))}
          <span className="mx-1 h-4 w-px bg-lol-border/60" />
          {SORTS.map((s) => (
            <FilterChip key={s.id} active={sort === s.id} onClick={() => setSort(s.id)}>
              {s.label}
            </FilterChip>
          ))}
        </div>

        {stats === null && error ? (
          <p className="py-8 text-center text-body text-lol-loss-text">
            Unable to load augments: {error}
          </p>
        ) : stats === null ? (
          <p className="py-8 text-center text-body text-lol-text">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-body text-lol-text">
            No augments for this selection.
          </p>
        ) : (
          // The columns need 720px: a narrow window scrolls them instead of cutting them off
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              <div
                className={`grid ${AUGMENT_COLS} items-center gap-x-2 px-2 pb-1.5 font-display text-label font-bold text-lol-text`}
              >
                <span>Augment</span>
                <span className="text-right">Picks</span>
                <span>Most played on</span>
                <span>Win rate</span>
                <span>vs avg</span>
                <span>Record</span>
                <span>Avg K / D / A</span>
                <span className="text-right">Score</span>
              </div>
              <div className="divide-y divide-line overflow-hidden rounded-card border border-line">
                {visible.map((s) => {
                  const wr = rate(s.wins, s.picks);
                  const meta = augmentData[s.augment_id];
                  const tone = RARITIES.find((r) => r.key === meta?.rarity);
                  return (
                    <Link
                      key={s.augment_id}
                      to={`/augments/${s.augment_id}`}
                      title={[
                        getAugmentName(augmentData, s.augment_id),
                        meta?.desc?.replace(/<[^>]+>/g, ""),
                      ]
                        .filter(Boolean)
                        .join("\n")}
                      className={`grid ${AUGMENT_COLS} items-center gap-x-2 px-2 py-1.5 [&_.text-caption]:leading-tight transition-colors hover:bg-white/[0.04]`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <AugmentIcon augmentId={s.augment_id} size={40} />
                        <div className="min-w-0">
                          <div className="truncate text-body font-semibold text-lol-text-bright">
                            {getAugmentName(augmentData, s.augment_id)}
                          </div>
                          {tone && (
                            <div className={`text-caption font-semibold ${tone.text}`}>
                              {tone.label}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="tabular-nums text-caption text-lol-text-bright">
                          {s.picks}×
                        </div>
                        <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                          <i
                            className="block h-full rounded-item bg-lol-crimson"
                            style={{ width: `${(s.picks / maxPicks) * 100}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-0.5">
                        {(s.champions ?? []).map((c) => (
                          <div
                            key={c.champion_id}
                            title={`${c.picks}× picked`}
                            className="flex flex-col items-center"
                          >
                            <ChampionIcon
                              championId={c.champion_id}
                              size={26}
                              className="rounded-tile"
                            />
                            <span className="text-caption font-semibold leading-tight text-lol-text-bright">
                              {c.picks}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <b className="w-14 tabular-nums text-caption">
                          <WinRate rate={wr} games={s.picks} mode={qualityMode(queue)} />
                        </b>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                          <i
                            className="block h-full"
                            style={{
                              width: `${wr}%`,
                              backgroundColor: rateColor(wr, s.picks, qualityMode(queue)),
                            }}
                          />
                        </div>
                      </div>
                      <b
                        className={`whitespace-nowrap text-caption tabular-nums ${wr - overallRate > -0.05 ? "text-lol-win" : "text-lol-loss-text"}`}
                      >
                        {wr - overallRate > -0.05 ? "+" : ""}
                        {Math.abs(wr - overallRate) < 0.05
                          ? "0.0"
                          : (wr - overallRate).toFixed(1)}{" "}
                        pp
                      </b>
                      <div className="whitespace-nowrap tabular-nums text-caption">
                        <span className="text-lol-win">{s.wins}W</span>{" "}
                        <span className="text-lol-loss-text">{s.picks - s.wins}L</span>
                      </div>
                      <div className="whitespace-nowrap">
                        {s.kills != null && s.deaths != null && s.assists != null ? (
                          <>
                            <div className="text-caption tabular-nums text-lol-text-bright">
                              {s.kills.toFixed(1)} /{" "}
                              <span className="text-lol-loss-text">{s.deaths.toFixed(1)}</span> /{" "}
                              {s.assists.toFixed(1)}
                            </div>
                            <div className="text-caption text-lol-text">
                              {((s.kills + s.assists) / Math.max(s.deaths, 1)).toFixed(2)} KDA
                            </div>
                          </>
                        ) : (
                          <span className="text-lol-text">—</span>
                        )}
                      </div>
                      <b
                        className={`text-right tabular-nums text-caption ${s.avgScore != null ? scoreClass(s.avgScore) : "text-lol-text"}`}
                      >
                        {s.avgScore != null ? s.avgScore.toFixed(0) : "—"}
                      </b>
                    </Link>
                  );
                })}
              </div>
              {rows.length > AUGMENTS_COLLAPSED && (
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="mx-auto mt-2 rounded-tile border border-lol-border bg-lol-card px-4 py-1.5 text-body font-medium text-lol-text-bright transition-colors hover:border-lol-crimson"
                >
                  {showAll ? "Show less" : `Show all ${rows.length}`}
                </button>
              )}
            </div>
          </div>
        )}
      </Panel>

      <Panel variant="tile" className="flex flex-col">
        <SectionTitle>Highlights</SectionTitle>
        <div className="flex flex-1 flex-col divide-y divide-line overflow-hidden rounded-card border border-line">
          {highlights.map((h) => (
            <Link
              key={h.label}
              to={`/augments/${h.row.augment_id}`}
              className="flex flex-1 items-center gap-3 px-4 py-2 transition-colors hover:bg-white/[0.04]"
            >
              <AugmentIcon augmentId={h.row.augment_id} size={46} />
              <div className="min-w-0">
                <div className={`font-display text-label font-bold ${h.tone}`}>{h.label}</div>
                <div className="truncate font-display text-title font-semibold text-lol-text-bright">
                  {getAugmentName(augmentData, h.row.augment_id)}
                </div>
                <div className="text-caption text-lol-text">{h.detail}</div>
              </div>
            </Link>
          ))}
          {rarityPicks.total > 0 && (
            <div className="px-4 py-3">
              <div className="mb-2 font-display text-label font-bold text-lol-text">
                Picks by rarity
              </div>
              {rarityPicks.rows.map((r) => (
                <div
                  key={r.key}
                  className="grid grid-cols-[76px_1fr_44px] items-center gap-2 py-0.5 text-caption"
                >
                  <span className={`font-semibold ${r.text}`}>{r.label}</span>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <i
                      className={`block h-full rounded-item ${r.dot}`}
                      style={{
                        width: `${(r.picks / rarityPicks.total) * 100}%`,
                      }}
                    />
                  </div>
                  <span className="text-right tabular-nums text-lol-text">
                    {((r.picks / rarityPicks.total) * 100).toFixed(0)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
});

type Session = { start: number; end: number; games: MatchListItem[] };

// Real games only, oldest first
function loadGames(matches: MatchListItem[]): MatchListItem[] {
  // The combined view lists a game once per tracked account
  const seen = new Set<number>();
  return matches
    .filter((m) => !m.is_remake && !seen.has(m.game_id) && seen.add(m.game_id))
    .sort((a, b) => a.game_creation - b.game_creation);
}

function buildSessions(games: MatchListItem[]): Session[] {
  const sessions: Session[] = [];
  for (const game of games) {
    const end = game.game_creation + game.game_duration * 1000;
    const last = sessions[sessions.length - 1];
    if (last && game.game_creation - last.end <= SESSION_GAP_MS) {
      last.games.push(game);
      last.end = end;
    } else {
      sessions.push({ start: game.game_creation, end, games: [game] });
    }
  }
  return sessions;
}

const avgScore = (games: MatchListItem[]) => {
  const scored = games.filter((g) => g.score != null);
  return scored.length ? scored.reduce((sum, g) => sum + (g.score ?? 0), 0) / scored.length : null;
};
const kdaOf = (games: MatchListItem[]) => {
  const k = games.reduce((s, g) => s + g.kills + g.assists, 0);
  const d = games.reduce((s, g) => s + g.deaths, 0);
  return games.length ? k / Math.max(1, d) : null;
};
const winsOf = (games: MatchListItem[]) => games.filter((g) => g.win).length;
const avgOf = (
  games: MatchListItem[],
  key: "kills" | "deaths" | "assists" | "total_damage_dealt",
) => (games.length ? games.reduce((s, g) => s + g[key], 0) / games.length : null);
const avgLengthMin = (games: MatchListItem[]) =>
  games.length ? games.reduce((s, g) => s + g.game_duration, 0) / games.length / 60 : null;

const fmtDuration = (min: number) =>
  min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min} min`;

const shortDay = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

const fmtTime = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// Figures side by side in one outlined strip, like the summary above Match History
function StatStrip({
  items,
}: {
  items: { label: string; value: string; sub: string; tone: string }[];
}) {
  return (
    <div className="grid grid-cols-3 divide-x divide-line rounded-card border border-line">
      {items.map(({ label, value, sub, tone }) => (
        <div key={label} className="px-4 py-2.5">
          <div className="text-caption text-lol-text">{label}</div>
          <b className={`font-display text-section font-bold leading-tight tabular-nums ${tone}`}>
            {value}
          </b>
          <div className="text-caption text-lol-text">{sub}</div>
        </div>
      ))}
    </div>
  );
}

function SessionRow({ session }: { session: Session }) {
  const wins = winsOf(session.games);
  const losses = session.games.length - wins;
  const score = avgScore(session.games);
  const champData = useChampionData();
  const hidden = session.games.length - SESSION_ICONS;
  const day = new Date(session.start).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  return (
    <div
      className={`flex items-center gap-4 border-l-2 py-2 pl-3 pr-4 ${
        wins >= losses ? "border-l-lol-win" : "border-l-lol-loss"
      }`}
    >
      <div className="w-36 shrink-0">
        <div className="text-body font-semibold text-lol-text-bright">{day}</div>
        <div
          className="whitespace-nowrap text-caption tabular-nums text-lol-text"
          title={`${fmtTime(session.start)}–${fmtTime(session.end)}`}
        >
          {fmtTime(session.start)} ·{" "}
          {fmtDuration(Math.round((session.end - session.start) / 60_000))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
        {session.games.slice(0, SESSION_ICONS).map((g) => (
          <Link
            key={g.game_id}
            to={`/match/${g.game_id}`}
            className={`rounded-tile border-2 transition-[filter] hover:brightness-125 ${
              g.win ? "border-lol-win/70" : "border-lol-loss/70"
            }`}
            title={`${g.win ? "Win" : "Loss"} · ${getChampionName(champData, g.champion_id)} · ${g.kills}/${g.deaths}/${g.assists}`}
          >
            <ChampionIcon championId={g.champion_id} size={34} className="rounded-tile" />
          </Link>
        ))}
        {hidden > 0 && <span className="text-caption font-semibold text-lol-text">+{hidden}</span>}
      </div>
      <div className="w-20 shrink-0 text-right text-body font-semibold tabular-nums">
        <span className="text-lol-win">{wins}W</span>{" "}
        <span className="text-lol-loss-text">{losses}L</span>
      </div>
      <div className="w-10 shrink-0 text-right">
        <div
          className={`text-section font-bold leading-none tabular-nums ${score != null ? scoreClass(score) : ""}`}
        >
          {score != null ? score.toFixed(0) : "—"}
        </div>
        <div className="mt-0.5 text-caption text-lol-text">rating</div>
      </div>
    </div>
  );
}

const PERIOD_MS: Partial<Record<HomeTimePeriod, number>> = {
  "24h": DAY,
  "7d": 7 * DAY,
  "30d": 30 * DAY,
};

function Delta({
  value,
  suffix = "",
  digits = 1,
  lowerBetter = false,
  neutral = false,
}: {
  value: number | null;
  suffix?: string;
  digits?: number;
  // Deaths going down is an improvement; neutral stats (game count, length) get no verdict colour
  lowerBetter?: boolean;
  neutral?: boolean;
}) {
  // "No change" is what rounds to zero at the shown precision
  if (value == null || Math.abs(value) < 0.5 / 10 ** digits)
    return <span className="text-caption text-lol-text">no change</span>;
  const up = value > 0;
  const good = lowerBetter ? !up : up;
  const tone = neutral ? "text-lol-text-bright" : good ? "text-lol-win" : "text-lol-loss-text";
  return (
    <span className={`whitespace-nowrap text-body font-semibold tabular-nums ${tone}`}>
      {up ? "▲" : "▼"} {digits ? Math.abs(value).toFixed(digits) : formatNumber(Math.abs(value))}
      {suffix}
    </span>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const hh = (hour: number) => String(hour).padStart(2, "0");
const SLOTS = Array.from({ length: 24 }, (_, hour) => ({
  label: `${hh(hour)}–${hh(hour + 1)}`,
  short: hh(hour),
}));

// Sessions, period-over-period comparison and time-of-day form all read the same list of games.
export const ProfilePlayInsights = memo(function ProfilePlayInsights({
  account,
  timePeriod,
}: {
  account: string;
  timePeriod: HomeTimePeriod;
}) {
  const queue = useScopedQueue(undefined);
  const { data: games, error } = useScopedIpc<MatchListItem[]>(
    () =>
      window.api
        // A negative limit means no limit in SQLite
        .getMatchHistory(-1, 0, { account, queue, statsOnly: true })
        .then((res) => loadGames(res.matches)),
    [account, queue],
  );

  // Sessions and time of day follow the page period; the comparison also needs the games before it
  const inPeriod = useMemo(() => {
    const length = PERIOD_MS[timePeriod];
    const all = games ?? [];
    return length ? all.filter((g) => g.game_creation >= Date.now() - length) : all;
  }, [games, timePeriod]);
  const sessions = useMemo(() => buildSessions(inPeriod).reverse(), [inPeriod]);
  const loadingText = error ? `Unable to load matches: ${error}` : "Loading…";
  // Best session needs a few games, or a lone 1-0 would always win
  const records = useMemo(() => {
    if (sessions.length === 0) return null;
    const pickMax = (list: Session[], key: (s: Session) => number) =>
      list.reduce((a, b) => (key(b) > key(a) ? b : a));
    const sample = sessions.filter((s) => s.games.length >= 5);
    return {
      most: pickMax(sessions, (s) => s.games.length),
      longest: pickMax(sessions, (s) => s.end - s.start),
      best: pickMax(sample.length ? sample : sessions, (s) =>
        rate(winsOf(s.games), s.games.length),
      ),
    };
  }, [sessions]);

  // "Full" has no previous period, so it compares the last 30 days with the 30 before
  const span = PERIOD_MS[timePeriod] ?? 30 * DAY;
  const spanLabel = timePeriod === "full" ? "30d" : timePeriod;
  const compare = useMemo(() => {
    if (!games) return null;
    const now = Date.now();
    const cur = games.filter((g) => g.game_creation >= now - span);
    const prev = games.filter(
      (g) => g.game_creation >= now - 2 * span && g.game_creation < now - span,
    );
    return { cur, prev };
  }, [games, span]);

  const slots = useMemo(() => {
    // One slot per hour, so the hour is the index
    const out = SLOTS.map((slot) => ({ ...slot, games: 0, wins: 0 }));
    for (const g of inPeriod) {
      const slot = out[new Date(g.game_creation).getHours()];
      slot.games += 1;
      if (g.win) slot.wins += 1;
    }
    return out;
  }, [inPeriod]);
  const bestSlot = [...slots]
    .filter((s) => s.games >= 10)
    .sort((a, b) => rate(b.wins, b.games) - rate(a.wins, a.games))[0];

  // Weekday form, Monday first; getDay() counts from Sunday

  const weekdays = useMemo(() => {
    const out = WEEKDAYS.map((label) => ({ label, games: 0, wins: 0 }));
    for (const g of inPeriod) {
      const day = out[(new Date(g.game_creation).getDay() + 6) % 7];
      day.games += 1;
      if (g.win) day.wins += 1;
    }
    return out;
  }, [inPeriod]);
  const slotStats = (() => {
    const played = slots.filter((s) => s.games >= 10);
    // One slot alone would be both the best and the worst
    if (played.length < 2) return null;
    const byRate = [...played].sort((a, b) => rate(b.wins, b.games) - rate(a.wins, a.games));
    const busiest = [...slots].sort((a, b) => b.games - a.games)[0];
    return { best: byRate[0], worst: byRate[byRate.length - 1], busiest };
  })();

  const metric = (
    label: string,
    cur: number | null,
    prev: number | null,
    fmt: (n: number) => string,
    opts: {
      suffix?: string;
      digits?: number;
      lowerBetter?: boolean;
      neutral?: boolean;
    } = {},
  ) => {
    return (
      <tr key={label} className="border-t border-line">
        <th scope="row" className="px-4 py-2.5 text-left font-medium text-lol-text">
          {label}
        </th>
        <td className="px-2 text-right font-display text-title font-semibold tabular-nums text-lol-text-bright">
          {cur != null ? fmt(cur) : "—"}
        </td>
        <td className="px-2 text-right tabular-nums text-lol-text">
          {prev != null ? fmt(prev) : "—"}
        </td>
        <td className="px-4 text-right">
          <Delta
            value={cur != null && prev != null ? cur - prev : null}
            suffix={opts.suffix}
            digits={opts.digits}
            lowerBetter={opts.lowerBetter}
            neutral={opts.neutral}
          />
        </td>
      </tr>
    );
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.55fr_1fr]">
      <Panel variant="tile" accent="var(--color-lol-assist)">
        <SectionTitle
          aside={
            <span
              title="A pause longer than 90 minutes starts a new session"
              className="text-body text-lol-text"
            >
              {sessions.length > 0 &&
                `${sessions.length} total · avg ${(inPeriod.length / sessions.length).toFixed(1)} games`}
            </span>
          }
        >
          Sessions
        </SectionTitle>
        {games === null ? (
          <p className="py-8 text-center text-body text-lol-text">{loadingText}</p>
        ) : sessions.length === 0 ? (
          <p className="py-8 text-center text-body text-lol-text">
            {timePeriod === "full" ? "No games yet." : `No games in the last ${timePeriod}.`}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {records && (
              <StatStrip
                items={[
                  {
                    label: "Record games",
                    value: String(records.most.games.length),
                    sub: shortDay(records.most.start),
                    tone: "text-lol-gold",
                  },
                  {
                    label: "Longest session",
                    value: fmtDuration(
                      Math.round((records.longest.end - records.longest.start) / 60_000),
                    ),
                    sub: shortDay(records.longest.start),
                    tone: "text-lol-text-bright",
                  },
                  {
                    label: "Best session",
                    value: `${winsOf(records.best.games)}W ${records.best.games.length - winsOf(records.best.games)}L`,
                    sub: `${shortDay(records.best.start)} · ${
                      winsOf(records.best.games) === records.best.games.length
                        ? "Flawless"
                        : `${rate(winsOf(records.best.games), records.best.games.length).toFixed(1)}%`
                    }`,
                    tone:
                      winsOf(records.best.games) === records.best.games.length
                        ? "text-lol-gold"
                        : "text-lol-win",
                  },
                ]}
              />
            )}
            <div className="divide-y divide-line overflow-hidden rounded-card border border-line">
              {sessions.slice(0, SESSIONS_SHOWN).map((s) => (
                <SessionRow key={s.start} session={s} />
              ))}
            </div>
          </div>
        )}
      </Panel>

      <Panel variant="tile" accent="var(--color-lol-win)" className="flex flex-col">
        <SectionTitle
          aside={
            <span className="text-body text-lol-text">
              last {spanLabel} vs previous {spanLabel}
            </span>
          }
        >
          Period comparison
        </SectionTitle>
        {compare === null ? (
          <p className="py-6 text-center text-body text-lol-text">{loadingText}</p>
        ) : compare.cur.length === 0 ? (
          <p className="py-6 text-center text-body text-lol-text">
            No games in the last {spanLabel}.
          </p>
        ) : (
          <div className="flex-1 overflow-hidden rounded-card border border-line">
            <table className="h-full w-full text-body">
              <thead>
                <tr className="text-caption text-lol-text">
                  <th className="px-4 py-2 text-left font-medium">Figure</th>
                  <th className="px-2 text-right font-medium">Last {spanLabel}</th>
                  <th className="px-2 text-right font-medium">Previous</th>
                  <th className="px-4 text-right font-medium">Change</th>
                </tr>
              </thead>
              <tbody>
                {metric("Games", compare.cur.length, compare.prev.length, (n) => String(n), {
                  digits: 0,
                  neutral: true,
                })}
                {metric("Wins", winsOf(compare.cur), winsOf(compare.prev), (n) => String(n), {
                  digits: 0,
                })}
                {metric(
                  "Win rate",
                  rate(winsOf(compare.cur), compare.cur.length),
                  compare.prev.length ? rate(winsOf(compare.prev), compare.prev.length) : null,
                  (n) => `${n.toFixed(1)}%`,
                  { suffix: " pp" },
                )}
                {metric(
                  "KDA",
                  kdaOf(compare.cur),
                  compare.prev.length ? kdaOf(compare.prev) : null,
                  (n) => n.toFixed(2),
                  { digits: 2 },
                )}
                {metric(
                  "Avg score",
                  avgScore(compare.cur),
                  compare.prev.length ? avgScore(compare.prev) : null,
                  (n) => n.toFixed(1),
                )}
                {metric(
                  "Deaths per game",
                  avgOf(compare.cur, "deaths"),
                  avgOf(compare.prev, "deaths"),
                  (n) => n.toFixed(1),
                  {
                    lowerBetter: true,
                  },
                )}
                {metric(
                  "Damage per game",
                  avgOf(compare.cur, "total_damage_dealt"),
                  avgOf(compare.prev, "total_damage_dealt"),
                  (n) => formatNumber(n),
                  { digits: 0 },
                )}
                {metric(
                  "Game length",
                  avgLengthMin(compare.cur),
                  avgLengthMin(compare.prev),
                  (n) => `${n.toFixed(1)} min`,
                  { suffix: " min", neutral: true },
                )}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel variant="tile" accent="var(--color-lol-violet)" className="xl:col-span-2">
        <SectionTitle
          aside={
            bestSlot && (
              <span className="text-body text-lol-text">
                best: <b className="text-lol-win">{bestSlot.label}</b>
              </span>
            )
          }
        >
          When you play best
        </SectionTitle>
        {inPeriod.length === 0 ? (
          <p className="py-6 text-center text-body text-lol-text">
            {games === null
              ? loadingText
              : timePeriod === "full"
                ? "No games yet."
                : `No games in the last ${timePeriod}.`}
          </p>
        ) : (
          <>
            {slotStats && (
              <div className="mb-2">
                <StatStrip
                  items={(
                    [
                      ["Best hour", slotStats.best],
                      ["Worst hour", slotStats.worst],
                      ["Busiest hour", slotStats.busiest],
                    ] as const
                  ).map(([label, s]) => ({
                    label,
                    value: s.label,
                    sub: `${rate(s.wins, s.games).toFixed(1)}% · ${s.games} games`,
                    tone:
                      qualityClass(rateTier(rate(s.wins, s.games), s.games, qualityMode(queue))) ||
                      "text-lol-text-bright",
                  }))}
                />
              </div>
            )}
            {/* Bar height = win rate on a 35–75% scale */}
            <div className="flex items-stretch gap-1 py-2">
              {slots.map((s) => {
                const wr = rate(s.wins, s.games);
                const height = s.games ? Math.min(100, Math.max(6, ((wr - 35) / 40) * 100)) : 0;
                const best = bestSlot?.label === s.label;
                return (
                  <div
                    key={s.label}
                    title={`${s.games} games · ${s.wins}W ${s.games - s.wins}L`}
                    className="group relative z-10 flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
                  >
                    <div className="flex h-[150px] w-full flex-col items-center justify-end gap-1">
                      <span className="tabular-nums text-caption font-bold">
                        <QualityValue
                          tier={rateTier(wr, s.games, qualityMode(queue))}
                          games={s.games}
                        >
                          {s.games ? `${wr.toFixed(0)}%` : "—"}
                        </QualityValue>
                      </span>
                      <div
                        className={`grow-y w-full rounded-t-item opacity-80 transition-opacity group-hover:opacity-100 ${best ? "ring-2 ring-lol-gold/70" : ""}`}
                        style={{
                          height: `${(height / 100) * 120}px`,
                          backgroundColor: rateColor(wr, s.games, qualityMode(queue)),
                        }}
                      />
                    </div>{" "}
                    <span className="text-caption font-semibold tabular-nums text-lol-text-bright">
                      {s.short}
                    </span>
                    <span className="-mt-1 text-caption tabular-nums text-fg-subtle">
                      {s.games}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="mt-auto border-t border-lol-border/40 pt-3">
              <div className="mb-2 font-display text-label font-bold text-lol-text">By weekday</div>
              <div className="grid grid-cols-7 divide-x divide-line rounded-card border border-line">
                {weekdays.map((d) => {
                  const wr = rate(d.wins, d.games);
                  return (
                    <div
                      key={d.label}
                      title={`${d.games} games · ${d.wins}W ${d.games - d.wins}L`}
                      className="px-1 py-2 text-center"
                    >
                      <div className="text-caption font-semibold text-lol-text">{d.label}</div>
                      <b className="tabular-nums text-body">
                        <QualityValue
                          tier={rateTier(wr, d.games, qualityMode(queue))}
                          games={d.games}
                        >
                          {d.games ? `${wr.toFixed(1)}%` : "—"}
                        </QualityValue>
                      </b>
                      <div className="text-caption tabular-nums text-fg-subtle">{d.games}</div>
                    </div>
                  );
                })}
              </div>
            </div>
            <p className="mt-3 text-caption text-fg-subtle">
              Bar height = win rate; number under the hour = games; colour = win rate step, hover a
              number for the scale. Gold ring = best slot with 10+ games. Local time.
            </p>
          </>
        )}
      </Panel>
    </div>
  );
});
