import { ArrowDown, ArrowUp, LayoutGrid, Rows3 } from "lucide-react";
import { useQualityMode } from "./QualityValue";
import { rateBarColor, WinRate } from "./TrendRate";
import { useState, type CSSProperties, type ReactNode } from "react";
import type { ChampionStats } from "../../shared/api";
import { CHAMPION_CENTERED_URL, CHAMPION_SPLASH_URL } from "../lib/constants";
import { formatNumber } from "../lib/format";
import { useChampionData, getChampionName } from "../hooks/useChampions";
import ChampionIcon from "./ChampionIcon";
import HoverCard from "./HoverCard";

const winRate = (c: ChampionStats) => (c.games > 0 ? (c.wins / c.games) * 100 : 0);

// Champions with fewer games than this are noise on the meta board (one result swings 0% to 100%)
export const META_MIN_GAMES = 3;
export const META_VIEWS = ["quadrants", "wall", "rankings"] as const;
export type MetaView = (typeof META_VIEWS)[number];
const META_VIEW_LABELS: Record<MetaView, string> = {
  quadrants: "Quadrants",
  wall: "Icon wall",
  rankings: "Rankings",
};

function ChampionRow({
  champion,
  onOpen,
  detail,
}: {
  champion: ChampionStats;
  onOpen: (id: number) => void;
  detail?: ReactNode;
}) {
  const mode = useQualityMode();
  const champData = useChampionData();
  const wr = winRate(champion);
  return (
    <button
      type="button"
      onClick={() => onOpen(champion.champion_id)}
      className={`flex w-full min-w-0 items-center gap-2.5 rounded-tile border border-transparent bg-white/[0.025] px-2.5 text-left transition-colors hover:border-lavender/60 ${detail ? "h-[clamp(2rem,calc(var(--cw,1200px)*0.025),3.25rem)]" : "min-h-9"}`}
    >
      <ChampionIcon championId={champion.champion_id} size={30} className="rounded-tile" />
      <span
        className={`truncate text-[clamp(13px,0.9vw,17px)] font-semibold tracking-[-0.01em] text-lol-text-bright ${detail ? "w-[7.5rem] shrink-0" : "min-w-0 flex-1"}`}
      >
        {getChampionName(champData, champion.champion_id)}
      </span>
      {detail ?? (
        <span className="flex shrink-0 items-center text-[clamp(12px,0.77vw,15px)] tabular-nums">
          <span className="hidden h-[5px] w-[clamp(60px,23cqw,130px)] overflow-hidden @[365px]:block rounded-full bg-white/10">
            <i
              className="block h-full"
              style={{ width: `${wr}%`, backgroundColor: rateBarColor(wr, champion.games, mode) }}
            />
          </span>
          <span className="w-[56px] text-right font-semibold">
            <WinRate rate={wr} games={champion.games} mode={mode} />
          </span>
          <span className="w-[70px] whitespace-nowrap text-right text-lol-text-bright/85">
            {formatNumber(champion.games)} games
          </span>
        </span>
      )}
    </button>
  );
}

// Splash art faded into the card behind it
function ArtBackdrop({ championId, strong = false }: { championId: number; strong?: boolean }) {
  const champData = useChampionData();
  const key = champData[championId]?.key;
  if (!key) return null;
  return (
    <>
      <img
        src={CHAMPION_SPLASH_URL(key)}
        alt=""
        loading="lazy"
        className="absolute inset-0 -z-10 h-full w-full object-cover object-[50%_20%]"
        onError={(e) => {
          e.currentTarget.style.display = "none";
        }}
      />
      <div
        className={`absolute inset-0 -z-10 ${strong ? "bg-gradient-to-t from-black/85 via-black/20 to-transparent" : "bg-gradient-to-r from-[var(--theme-card)] via-[color-mix(in_srgb,var(--theme-card)_82%,transparent)] to-[color-mix(in_srgb,var(--theme-card)_45%,transparent)]"}`}
      />
    </>
  );
}

export type LeadCard = { label: string; champion: ChampionStats; value: string; sub: string };

// The four headline champions as art cards
export function LeadCards({ cards, onOpen }: { cards: LeadCard[]; onOpen: (id: number) => void }) {
  const champData = useChampionData();
  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      {cards.map((c) => (
        <button
          key={c.label}
          type="button"
          onClick={() => onOpen(c.champion.champion_id)}
          // The caption (games behind the number) stays in the tooltip, as on the art cards of the design
          title={`${c.label}: ${getChampionName(champData, c.champion.champion_id)} · ${c.sub}`}
          className="on-art relative isolate flex h-[clamp(180px,calc(var(--cw,1200px)*0.17),345px)] min-w-0 flex-col justify-between overflow-hidden rounded-panel border border-white/[0.06] p-[18px] text-left transition-colors hover:border-white/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender"
        >
          <ArtBackdrop championId={c.champion.champion_id} strong />
          <span className="w-fit rounded-item border border-white/[0.12] bg-black/80 px-[10px] py-[5px] text-[13px] font-[535] leading-none tracking-[-0.016em] text-lol-text-bright backdrop-blur">
            {c.label}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[clamp(26px,2.2vw,49px)] font-[650] leading-[1.07] tracking-[-0.052em] tabular-nums text-lol-text-bright">
              {c.value}
            </span>
            <span className="mt-[3px] block truncate text-[clamp(14px,1.02vw,18px)] font-[550] leading-[1.2] text-lol-text-bright">
              {getChampionName(champData, c.champion.champion_id)}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

const QUADRANTS = [
  {
    key: "pillar",
    title: "Your pillars",
    note: "played a lot, winning",
    dot: "bg-positive",
  },
  {
    key: "gem",
    title: "Hidden gems",
    note: "few games, winning",
    dot: "bg-lol-assist",
  },
  {
    key: "trap",
    title: "Traps",
    note: "played a lot, losing",
    dot: "bg-negative",
  },
  {
    key: "drop",
    title: "Let go",
    note: "few games, losing",
    dot: "bg-lol-text",
  },
] as const;

// The quadrant's first champion as an art card with its win rate
function QuadrantLead({
  champion,
  onOpen,
}: {
  champion: ChampionStats;
  onOpen: (id: number) => void;
}) {
  const mode = useQualityMode();
  const champData = useChampionData();
  const wr = winRate(champion);
  return (
    <button
      type="button"
      onClick={() => onOpen(champion.champion_id)}
      className="on-art relative isolate flex min-h-[clamp(10rem,calc(var(--cw,1200px)*0.14),19rem)] min-w-0 flex-col justify-end overflow-hidden rounded-card border border-transparent px-2.5 pb-2 text-left transition-colors hover:border-lavender/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender"
    >
      <ArtBackdrop championId={champion.champion_id} strong />
      <span className="truncate text-[clamp(20px,1.4vw,27px)] font-semibold tracking-[-0.05em] text-lol-text-bright">
        {getChampionName(champData, champion.champion_id)}
      </span>
      <span className="mt-1.5 flex items-baseline justify-between gap-2 text-[clamp(11px,0.74vw,14px)] tabular-nums">
        <span className="text-[12px] font-semibold">
          <WinRate rate={wr} games={champion.games} mode={mode} />
        </span>
        <span className="text-lol-text-bright">{formatNumber(champion.games)} games</span>
      </span>
      <span className="mt-1 h-[5px] overflow-hidden rounded-full bg-white/15">
        <i
          className="block h-full"
          style={{ width: `${wr}%`, backgroundColor: rateBarColor(wr, champion.games, mode) }}
        />
      </span>
    </button>
  );
}

function Quadrants({ rows, onOpen }: { rows: ChampionStats[]; onOpen: (id: number) => void }) {
  // "A lot" is the median of what is shown, never below 5, so the split follows the player's own habits
  const sortedGames = rows.map((r) => r.games).sort((a, b) => a - b);
  const median = sortedGames[Math.floor(sortedGames.length / 2)] ?? 0;
  const cut = Math.max(5, median);
  const bucket = (key: (typeof QUADRANTS)[number]["key"]) =>
    rows.filter((r) => {
      const many = r.games >= cut;
      const winning = winRate(r) >= 50;
      return key === "pillar"
        ? many && winning
        : key === "gem"
          ? !many && winning
          : key === "trap"
            ? many && !winning
            : !many && !winning;
    });
  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
      {QUADRANTS.map((q) => {
        const list = bucket(q.key);
        // Best first where the quadrant is good news, worst first where it is a warning
        list.sort((a, b) =>
          q.key === "pillar" || q.key === "trap"
            ? b.games - a.games
            : q.key === "gem"
              ? winRate(b) - winRate(a) || b.games - a.games
              : winRate(a) - winRate(b) || b.games - a.games,
        );
        return (
          <div key={q.key} className="rounded-panel bg-white/[0.03] px-4 pb-3 pt-2.5">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-[clamp(20px,1.4vw,27px)] font-bold tracking-[-0.04em] text-lol-text-bright">
                <span className={`h-2.5 w-2.5 rounded-full ${q.dot}`} />
                {q.title} <span className="font-semibold text-lol-text">{list.length}</span>
              </h3>
              <span className="text-[12px] text-lol-text-bright/85">
                {q.note} · {q.key === "pillar" || q.key === "trap" ? `${cut}+` : `under ${cut}`}{" "}
                games
              </span>
            </div>
            {list.length === 0 ? (
              <p className="py-4 text-center text-caption text-fg-subtle">No champions here</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[clamp(9.5rem,calc(var(--cw,1200px)*0.125),17rem)_minmax(0,1fr)]">
                <QuadrantLead champion={list[0]} onOpen={onOpen} />
                <div className="@container grid min-w-0 grid-rows-4 gap-[5px]">
                  {list.slice(1, 5).map((c) => (
                    <ChampionRow key={c.champion_id} champion={c} onOpen={onOpen} />
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Icon wall in three bands by games, so the size of the band says how much a champion is played
const WALL_BANDS = [
  { title: "Core", note: "25+ games", min: 25, size: 60 },
  { title: "Regular", note: "10-24 games", min: 10, size: 52 },
  { title: "Occasional", note: "3-9 games", min: 0, size: 46 },
] as const;

function WallCard({ champion }: { champion: ChampionStats }) {
  const mode = useQualityMode();
  const champData = useChampionData();
  const wr = winRate(champion);
  const kda = (champion.kills + champion.assists) / Math.max(1, champion.deaths);
  return (
    <div className="flex w-56 flex-col gap-3 p-3">
      <div className="flex items-center gap-3">
        <ChampionIcon championId={champion.champion_id} size={52} className="rounded-card" />
        <div className="min-w-0">
          <div className="truncate text-section font-bold text-lol-text-bright">
            {getChampionName(champData, champion.champion_id)}
          </div>
          <div className="text-caption text-lol-text">{formatNumber(champion.games)} games</div>
        </div>
      </div>
      <div>
        <div className="mb-1 flex items-baseline justify-between">
          <span className="text-label font-bold text-lol-text">Win rate</span>
          <span className="text-title font-bold tabular-nums">
            <WinRate rate={wr} games={champion.games} mode={mode} />
          </span>
        </div>
        <span className="block h-1.5 overflow-hidden rounded-full bg-white/10">
          <i
            className="block h-full"
            style={{ width: `${wr}%`, backgroundColor: rateBarColor(wr, champion.games, mode) }}
          />
        </span>
      </div>
      <div className="flex justify-between text-caption tabular-nums text-lol-text">
        <span>
          KDA <b className="text-lol-text-bright">{kda.toFixed(2)}</b>
        </span>
        <span>
          Score{" "}
          <b className="text-lol-text-bright">
            {champion.avg_score != null ? champion.avg_score.toFixed(0) : "—"}
          </b>
        </span>
      </div>
    </div>
  );
}

function IconWall({ rows, onOpen }: { rows: ChampionStats[]; onOpen: (id: number) => void }) {
  const mode = useQualityMode();
  const champData = useChampionData();
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-lol-text">
        <span>Ring colour = win rate</span>
        <span className="inline-flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-full bg-positive" /> 50% or more
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-full bg-negative" /> Below 50%
        </span>
        <span>Hover for details</span>
      </div>
      {WALL_BANDS.map((band, i) => {
        const upper = i === 0 ? Infinity : WALL_BANDS[i - 1].min;
        const list = rows
          .filter((r) => r.games >= band.min && r.games < upper)
          .sort((a, b) => b.games - a.games);
        if (list.length === 0) return null;
        return (
          <div key={band.title}>
            <div className="mb-2 flex items-baseline gap-2">
              <h3 className="text-section font-bold text-lol-text-bright">
                {band.title} <span className="text-lol-text">{list.length}</span>
              </h3>
              <span className="text-caption text-lol-text">{band.note}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {list.map((c) => {
                const wr = winRate(c);
                const icon = (
                  <span
                    className="inline-flex"
                    style={{ "--rate": rateBarColor(wr, c.games, mode) } as CSSProperties}
                  >
                    <ChampionIcon
                      championId={c.champion_id}
                      size={band.size}
                      className="ring-2 ring-(--rate) ring-offset-2 ring-offset-[var(--theme-card)]"
                    />
                  </span>
                );
                return (
                  <HoverCard
                    key={c.champion_id}
                    content={<WallCard champion={c} />}
                    rich
                    width={224}
                  >
                    <button
                      type="button"
                      onClick={() => onOpen(c.champion_id)}
                      aria-label={`${getChampionName(champData, c.champion_id)}, ${formatNumber(c.games)} games, ${wr.toFixed(1)}% win rate`}
                      className={`flex items-center gap-3 rounded-card border border-transparent transition-colors hover:border-lol-border-hover hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender ${
                        i === 0
                          ? "w-[clamp(152px,calc(var(--cw,1200px)*0.116),238px)] gap-2.5 bg-black/20 p-1.5 pr-2"
                          : "flex-col gap-1 p-1"
                      }`}
                    >
                      {icon}
                      {i === 0 ? (
                        <span className="min-w-0 text-left">
                          <span className="block truncate text-[13px] font-semibold text-lol-text-bright">
                            {getChampionName(champData, c.champion_id)}
                          </span>
                          <span className="block text-[14px] tabular-nums text-lol-text-bright/85">
                            <WinRate rate={wr} games={c.games} mode={mode} /> ·{" "}
                            {formatNumber(c.games)}
                          </span>
                        </span>
                      ) : i === 1 ? (
                        <span className="text-caption font-semibold tabular-nums">
                          <WinRate rate={wr} games={c.games} mode={mode} digits={0} />
                        </span>
                      ) : null}
                    </button>
                  </HoverCard>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Best and worst win rates, with enough games to mean something
const RANK_MIN_GAMES = 5;
function Rankings({ rows, onOpen }: { rows: ChampionStats[]; onOpen: (id: number) => void }) {
  const mode = useQualityMode();
  const eligible = rows.filter((r) => r.games >= RANK_MIN_GAMES);
  const col = (title: string, list: ChampionStats[]) => (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-section font-bold text-lol-text-bright">{title}</h3>
        <span className="text-caption text-lol-text">{RANK_MIN_GAMES}+ games</span>
      </div>
      <div className="flex flex-col gap-1.5">
        {list.map((c) => {
          const wr = winRate(c);
          return (
            <ChampionRow
              key={c.champion_id}
              champion={c}
              onOpen={onOpen}
              detail={
                <span className="flex min-w-0 flex-1 items-center text-[14px] tabular-nums">
                  <span className="ml-6 h-[5px] min-w-0 flex-1 overflow-hidden rounded-full bg-white/10">
                    <i
                      className="block h-full"
                      style={{ width: `${wr}%`, backgroundColor: rateBarColor(wr, c.games, mode) }}
                    />
                  </span>
                  <span className="w-[68px] text-right font-semibold">
                    <WinRate rate={wr} games={c.games} mode={mode} />
                  </span>
                  <span className="w-12 text-right text-lol-text-bright/85">
                    {formatNumber(c.games)}g
                  </span>
                </span>
              }
            />
          );
        })}
      </div>
    </div>
  );
  if (eligible.length === 0) {
    return (
      <p role="status" className="py-10 text-center text-body text-lol-text">
        No champion has {RANK_MIN_GAMES}+ games for this selection.
      </p>
    );
  }
  const byWr = [...eligible].sort((a, b) => winRate(b) - winRate(a) || b.games - a.games);
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      {col("Best win rate", byWr.slice(0, 8))}
      {col("Worst win rate", [...byWr].reverse().slice(0, 8))}
    </div>
  );
}

// "Your meta at a glance": the same data as three readable views instead of a scatter chart
export function MetaBoard({
  rows,
  view,
  onView,
  onOpen,
}: {
  rows: ChampionStats[];
  view: MetaView;
  onView: (v: MetaView) => void;
  onOpen: (id: number) => void;
}) {
  const shown = rows.filter((r) => r.games >= META_MIN_GAMES);
  const hidden = rows.length - shown.length;
  return (
    <div className="app-tile flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          items={META_VIEWS.map((v) => ({ name: v, label: META_VIEW_LABELS[v] }))}
          value={view}
          onChange={(v) => onView(v as MetaView)}
        />
        <span className="ml-auto text-caption text-lol-text">
          {hidden > 0
            ? `${hidden} champion${hidden === 1 ? "" : "s"} with fewer than ${META_MIN_GAMES} games not shown`
            : `${shown.length} champions`}
        </span>
      </div>
      {shown.length === 0 ? (
        <p role="status" className="py-10 text-center text-body text-lol-text">
          No champion has {META_MIN_GAMES}+ games for this selection.
        </p>
      ) : view === "quadrants" ? (
        <Quadrants rows={shown} onOpen={onOpen} />
      ) : view === "wall" ? (
        <IconWall rows={shown} onOpen={onOpen} />
      ) : (
        <Rankings rows={shown} onOpen={onOpen} />
      )}
    </div>
  );
}

// ratio is the row's value against the leader's (0-1), drawn as a bar
export type LeaderRow = { champion: ChampionStats; value: string; caption?: string; ratio: number };

// One record: the leader large, places two and three below
export function LeaderTile({
  title,
  rows,
  empty = "No champion meets the minimum",
  onOpen,
}: {
  title: string;
  rows: LeaderRow[];
  empty?: string;
  onOpen: (id: number) => void;
}) {
  const champData = useChampionData();
  const [first, ...rest] = rows;
  const artKey = first ? champData[first.champion.champion_id]?.key : undefined;
  return (
    <div className="on-art relative isolate flex min-w-0 flex-col overflow-hidden rounded-panel bg-[var(--theme-card)] px-3 pb-5 pt-4">
      {artKey && (
        <>
          <img
            src={CHAMPION_SPLASH_URL(artKey)}
            alt=""
            loading="lazy"
            className="absolute inset-x-0 top-0 -z-10 h-[145px] w-full object-cover object-[50%_24%]"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
          <div className="absolute inset-x-0 top-0 -z-10 h-[145px] bg-[linear-gradient(90deg,color-mix(in_srgb,var(--theme-bg)_92%,transparent),color-mix(in_srgb,var(--theme-bg)_26%,transparent)_90%),linear-gradient(0deg,var(--theme-card)_0%,transparent_93%)]" />
        </>
      )}
      <div className="text-[12px] font-bold tracking-[-0.01em] text-lol-text-bright">{title}</div>
      {!first ? (
        <p className="py-6 text-center text-caption text-fg-subtle">{empty}</p>
      ) : (
        <>
          <button
            type="button"
            onClick={() => onOpen(first.champion.champion_id)}
            className="group flex min-h-[clamp(84px,calc(var(--cw,1200px)*0.068),144px)] min-w-0 items-center gap-2.5 py-3 text-left"
          >
            <ChampionIcon
              championId={first.champion.champion_id}
              size={50}
              className="rounded-item border border-white/40"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[clamp(17px,1.4vw,26px)] font-semibold leading-[1.15] tracking-[-0.04em] text-lol-text-bright transition-colors group-hover:text-lavender">
                {getChampionName(champData, first.champion.champion_id)}
              </span>
              <span className="block truncate text-[12px] text-lol-text-bright/85">
                {first.caption}
              </span>
            </span>
            <span className="shrink-0 text-[clamp(17px,1.4vw,26px)] font-bold tracking-[-0.04em] tabular-nums text-lol-text-bright">
              {first.value}
            </span>
          </button>
          {rest.length > 0 && (
            <div className="flex flex-col gap-[5px] pt-1.5">
              {rest.map((r, i) => (
                <button
                  key={r.champion.champion_id}
                  type="button"
                  onClick={() => onOpen(r.champion.champion_id)}
                  className="flex h-[clamp(18px,calc(var(--cw,1200px)*0.014),28px)] min-w-0 items-center gap-2 text-left text-[13px] text-lol-text-bright/85 transition-colors hover:text-lol-text-bright"
                >
                  <span className="w-3 tabular-nums text-lol-text">{i + 2}</span>
                  <ChampionIcon
                    championId={r.champion.champion_id}
                    size={24}
                    className="rounded-tile"
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {getChampionName(champData, r.champion.champion_id)}
                  </span>
                  <span className="h-[6px] w-[26%] shrink-0 overflow-hidden rounded-full bg-white/10">
                    <i
                      className="block h-full rounded-item bg-lavender/70"
                      style={{ width: `${Math.max(4, r.ratio * 100)}%` }}
                    />
                  </span>
                  <span className="w-[54px] shrink-0 text-right font-bold tabular-nums text-lol-text-bright">
                    {r.value}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// Card with the champion's centered art, name, games and win rate
export function ChampionCard({
  champion,
  rank,
  sortedBy,
  onOpen,
}: {
  champion: ChampionStats;
  rank: number;
  // The card sorter in use: its figure takes the place of the game count
  sortedBy?: string;
  onOpen: () => void;
}) {
  const mode = useQualityMode();
  const champData = useChampionData();
  const key = champData[champion.champion_id]?.key;
  const wr = winRate(champion);
  const kda = (champion.kills + champion.assists) / Math.max(1, champion.deaths);
  const role = champData[champion.champion_id]?.class;
  const [loaded, setLoaded] = useState(false);
  const games = `${formatNumber(champion.games)} ${champion.games === 1 ? "game" : "games"}`;
  const figure =
    sortedBy === "kda"
      ? `${kda.toFixed(2)} KDA`
      : sortedBy === "score"
        ? `${champion.avg_score?.toFixed(0) ?? "—"} rating`
        : sortedBy === "dmg"
          ? `${formatNumber(champion.avg_damage)} damage`
          : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-champion-id={champion.champion_id}
      style={{ contentVisibility: "auto", containIntrinsicSize: "auto 220px" }}
      className="on-art group relative aspect-[3/4] min-w-0 animate-in fade-in-0 slide-in-from-bottom-2 duration-500 overflow-hidden rounded-card border border-[var(--theme-border)] bg-black/40 text-left transition-colors hover:border-lol-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender"
    >
      {key && (
        <img
          src={CHAMPION_CENTERED_URL(key)}
          alt=""
          loading="lazy"
          className={`absolute inset-0 h-full w-full object-cover object-center transition-[scale,opacity] duration-300 ease-out group-hover:scale-110 group-focus-visible:scale-110 ${loaded ? "opacity-100" : "opacity-0"}`}
          onLoad={() => setLoaded(true)}
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
      <div className="absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.92),rgba(0,0,0,0.15)_45%,transparent_65%)]" />
      <span className="absolute left-2 top-2 rounded-tile bg-black/60 px-1.5 text-caption font-bold tabular-nums text-lol-text-bright">
        #{rank}
      </span>
      {role && (
        <span className="absolute right-2 top-2 rounded-tile bg-black/60 px-1.5 text-label font-bold text-lol-text">
          {role}
        </span>
      )}
      <div className="absolute inset-x-0 bottom-0 p-2.5">
        <div className="truncate text-title font-bold text-lol-text-bright">
          {getChampionName(champData, champion.champion_id)}
        </div>
        {/* Extra numbers slide in on hover so the resting card stays calm */}
        <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 group-hover:grid-rows-[1fr]">
          <div className="overflow-hidden">
            <div className="flex justify-between pb-1 text-caption tabular-nums text-lol-text">
              <span>
                KDA <b className="text-lol-text-bright">{kda.toFixed(2)}</b>
              </span>
              <span>
                Score{" "}
                <b className="text-lol-text-bright">
                  {champion.avg_score != null ? champion.avg_score.toFixed(0) : "—"}
                </b>
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-end justify-between gap-2 text-caption tabular-nums text-lol-text">
          <span className="min-w-0">
            {figure && <b className="block font-semibold text-lol-text-bright">{figure}</b>}
            {games}
          </span>
          <WinRate rate={wr} games={champion.games} mode={mode} />
        </div>
        <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/15">
          <i
            className="block h-full"
            style={{ width: `${wr}%`, backgroundColor: rateBarColor(wr, champion.games, mode) }}
          />
        </span>
      </div>
    </button>
  );
}

const segBtn =
  "inline-flex h-8 items-center gap-1.5 rounded-item px-3 text-caption font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender";
const segOn = "bg-button text-on-button";
const segOff = "text-lol-text hover:bg-white/[0.05] hover:text-lol-text-bright";

// Class filter: one segmented bar, each class with how many champions it holds
export function Segmented({
  items,
  value,
  onChange,
  label,
}: {
  items: { name: string; label?: string; count?: number; color?: string }[];
  value: string;
  onChange: (name: string) => void;
  label?: string;
}) {
  return (
    <div className="rr-slide flex flex-wrap items-center gap-1 rounded-tile border border-line bg-lol-card p-1">
      {label && <span className="px-2 text-label font-semibold text-lol-text">{label}</span>}
      {items.map((i) => (
        <button
          key={i.name}
          type="button"
          aria-pressed={value === i.name}
          onClick={() => onChange(i.name)}
          className={`${segBtn} ${value === i.name ? segOn : segOff}`}
        >
          <span style={{ color: value === i.name ? undefined : i.color }}>{i.label ?? i.name}</span>
          {i.count != null && (
            <span className="rounded-item bg-white/[0.08] px-1.5 text-label tabular-nums">
              {i.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

// Sorting and layout controls: sort key as a segmented bar, direction and cards/table toggles
export function SortBar<K extends string>({
  keys,
  sortKey,
  onKey,
  desc,
  onDir,
  view,
  onView,
}: {
  keys: { value: K; label: string }[] | null;
  sortKey: K;
  onKey: (k: K) => void;
  desc: boolean;
  onDir: () => void;
  view: "cards" | "table";
  onView: (v: "cards" | "table") => void;
}) {
  const box = "flex items-center gap-1 rounded-card border border-lol-border/60 bg-lol-card/40 p-1";
  return (
    <div className="ml-auto flex flex-wrap items-center gap-2">
      {keys && (
        <>
          <div className={box}>
            <span className="px-2 text-label font-semibold text-lol-text">Sort</span>
            {keys.map((k) => (
              <button
                key={k.value}
                type="button"
                aria-pressed={sortKey === k.value}
                onClick={() => onKey(k.value)}
                className={`${segBtn} ${sortKey === k.value ? segOn : segOff}`}
              >
                {k.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onDir}
            title={desc ? "Descending" : "Ascending"}
            aria-label={desc ? "Sort descending" : "Sort ascending"}
            className={`${box} h-10 w-10 justify-center text-lol-text transition-colors hover:text-lol-text-bright`}
          >
            {desc ? <ArrowDown size={19} /> : <ArrowUp size={19} />}
          </button>
        </>
      )}
      <div className={box}>
        {(["cards", "table"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => onView(v)}
            className={`${segBtn} ${view === v ? segOn : segOff}`}
          >
            {v === "cards" ? <LayoutGrid size={14} /> : <Rows3 size={14} />}
            {v}
          </button>
        ))}
      </div>
    </div>
  );
}
