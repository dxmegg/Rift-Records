import { useMemo } from "react";
import { Link } from "react-router-dom";
import type { TrendsAugments, TrendsRange } from "../../../shared/api";
import { useAugmentData, getAugmentName } from "../../hooks/useChampions";
import { useScopedIpc } from "../../hooks/useIpc";
import { formatNumber } from "../../lib/format";
import {
  augmentFigures,
  commonCombos,
  comparesRecent,
  mostPicked,
  rarityGroup,
  rarityMix,
  rarityPicks,
  recentFigures,
  risingFading,
  MIN_AUGMENT_PICKS,
  RARITY_GROUPS,
  type AugmentFigure,
  type RarityGroup,
} from "../../lib/trendStats";
import AugmentIcon from "../AugmentIcon";
import { TipBody } from "../TimeSeriesChart";
import { Figure, unitOf } from "../TrendsView";
import { Empty, Hover, ROW, Tile, TrendsState, rate } from "./shared";

const ROWS = 10;
const MOVES = 5;
const COMBOS = 20;
// A move under two points is noise, as everywhere on Trends
const NEUTRAL_PP = 2;
const GROUP_COLOR: Record<RarityGroup, string> = {
  Silver: "var(--theme-sky)",
  Gold: "var(--theme-gold)",
  Prismatic: "var(--theme-violet)",
  Other: "var(--theme-flint)",
};

// Icon, name, share of games; a narrow list keeps the first two columns
const GRID = "@lg:grid-cols-[42px_minmax(0,1fr)_auto]";
const pct = (value: number) => `${value.toFixed(1)}%`;
const picksText = (picks: number) => `${formatNumber(picks)} ${picks === 1 ? "pick" : "picks"}`;

// "▲ 3.0 pp · was 59.7%": the change and the earlier value; nothing without an earlier value
function Change({ now, before }: { now: number; before: number | null }) {
  if (before == null) return null;
  const change = now - before;
  const quiet = Math.abs(change) < NEUTRAL_PP;
  return (
    <div className="whitespace-nowrap text-body text-lol-text">
      <b className={quiet ? "font-normal" : change > 0 ? "text-lol-win" : "text-lol-loss-text"}>
        {quiet ? "≈" : change > 0 ? "▲" : "▼"} {Math.abs(change).toFixed(1)} pp
      </b>{" "}
      · was {pct(before)}
    </div>
  );
}

function AugmentRow({
  figure,
  name,
  group,
}: {
  figure: AugmentFigure;
  name: string;
  group: RarityGroup;
}) {
  return (
    <Hover
      tip={
        <TipBody
          title={name}
          value={pct(figure.rate)}
          compare={picksText(figure.picks)}
          detail={
            figure.previousRate != null &&
            `Before: ${pct(figure.previousRate)}, ${picksText(figure.previousPicks)}`
          }
        />
      }
    >
      <Link
        to={`/augments/${figure.augmentId}`}
        className={`grid grid-cols-[42px_minmax(0,1fr)] items-center gap-x-3 px-2.5 py-3 transition-colors hover:bg-white/[0.05] ${GRID} ${ROW}`}
      >
        <div className="row-span-2 @lg:row-span-1">
          <AugmentIcon augmentId={figure.augmentId} size={50} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <i
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: GROUP_COLOR[group] }}
              title={group}
            />
            <span className="truncate text-title font-bold text-lol-text-bright">{name}</span>
          </div>
          <div className="truncate text-body text-lol-text">{picksText(figure.picks)}</div>
        </div>
        {/* In a narrow list the share drops under the name */}
        <div className="col-start-2 flex flex-wrap items-baseline gap-x-2 @lg:col-start-auto @lg:block @lg:text-right">
          <b className="font-display text-title tabular-nums text-lol-text-bright">
            {pct(figure.rate)}
          </b>
          <span className="text-body text-lol-text @lg:hidden"> of games</span>
          <Change now={figure.rate} before={figure.previousRate} />
        </div>
      </Link>
    </Hover>
  );
}

function AugmentList({
  figures,
  nameOf,
  groupOf,
}: {
  figures: AugmentFigure[];
  nameOf: (id: number) => string;
  groupOf: (id: number) => RarityGroup;
}) {
  return (
    <div className="@container flex flex-col gap-1.5">
      <div
        className={`hidden gap-x-3 px-2.5 text-right text-caption  text-lol-text @lg:grid ${GRID}`}
      >
        <span className="col-start-3">of games</span>
      </div>
      {figures.map((f) => (
        <AugmentRow
          key={f.augmentId}
          figure={f}
          name={nameOf(f.augmentId)}
          group={groupOf(f.augmentId)}
        />
      ))}
    </div>
  );
}

const periodLabel = (start: Date, unit: ReturnType<typeof unitOf>) =>
  start.toLocaleDateString("en-GB", {
    month: "short",
    ...(unit === "month" ? { year: "2-digit" } : { day: "numeric" }),
  });

function RisingFading({
  data,
  figures,
  range,
  nameOf,
  groupOf,
}: {
  data: TrendsAugments;
  figures: AugmentFigure[];
  range: TrendsRange;
  nameOf: (id: number) => string;
  groupOf: (id: number) => RarityGroup;
}) {
  const recent = comparesRecent(range);
  const compared = recent ? recentFigures(data) : figures;
  const moves = risingFading(compared, MOVES);
  const canCompare = recent
    ? data.recentGames > 0 && data.games > data.recentGames
    : (data.previousGames ?? 0) > 0;
  return (
    <Tile
      title="Rising and fading"
      note={recent ? "last 30 days vs the rest" : "vs the period before"}
      info={
        recent
          ? "Pick rate in the last 30 days against the rest of the range. A move needs at least 5 picks in one of the two."
          : "Pick rate against the same length of time just before the range. A move needs at least 5 picks in one of the two."
      }
    >
      {!canCompare ? (
        <Empty
          text={
            recent
              ? "All games of this range are from the last 30 days, or none are"
              : "No augment games in the period before"
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {(["Rising", "Fading"] as const).map((title) => {
            const list = title === "Rising" ? moves.rising : moves.fading;
            return (
              <div key={title} className="flex flex-col gap-1.5">
                <div className="text-body font-bold  text-lol-text">{title}</div>
                {list.length === 0 ? (
                  <Empty text="Nothing moved much" />
                ) : (
                  <AugmentList figures={list} nameOf={nameOf} groupOf={groupOf} />
                )}
              </div>
            );
          })}
        </div>
      )}
    </Tile>
  );
}

function RarityMix({
  data,
  figures,
  range,
  groupOf,
}: {
  data: TrendsAugments;
  figures: AugmentFigure[];
  range: TrendsRange;
  groupOf: (id: number) => RarityGroup;
}) {
  const unit = unitOf(range);
  const mix = rarityMix(data.daily, groupOf, unit);
  const taken = rarityPicks(figures, groupOf);
  const groups = RARITY_GROUPS.filter((g) => taken[g].picks > 0 || taken[g].previousPicks > 0);
  const totalPicks = RARITY_GROUPS.reduce((sum, g) => sum + taken[g].picks, 0);
  const previousPicks = RARITY_GROUPS.reduce((sum, g) => sum + taken[g].previousPicks, 0);
  const share = (picks: Record<RarityGroup, number>, g: RarityGroup) => {
    const total = RARITY_GROUPS.reduce((sum, k) => sum + picks[k], 0);
    return total > 0 ? (picks[g] / total) * 100 : 0;
  };
  return (
    <Tile
      title="Rarity mix"
      info={`Share of picks per rarity in each ${unit}, and over the whole range. A game counts once for every augment taken in it.`}
    >
      <div className="flex flex-1 flex-col gap-3">
        <div className="flex min-h-[150px] flex-1 items-stretch gap-1">
          {mix.map((period, i) => {
            const before = i > 0 ? mix[i - 1] : null;
            const total = RARITY_GROUPS.reduce((sum, g) => sum + period.picks[g], 0);
            return (
              <Hover
                key={period.start.getTime()}
                tip={
                  <TipBody
                    title={periodLabel(period.start, unit)}
                    value={picksText(total)}
                    detail={
                      <div className="flex flex-col gap-0.5">
                        {RARITY_GROUPS.filter((g) => period.picks[g] || before?.picks[g]).map(
                          (g) => (
                            <div key={g} className="flex items-center gap-1.5">
                              <i
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: GROUP_COLOR[g] }}
                              />
                              <b className="text-lol-text-bright">{g}</b>{" "}
                              {share(period.picks, g).toFixed(0)}% ({period.picks[g]})
                              {before &&
                                ` · was ${share(before.picks, g).toFixed(0)}% in ${periodLabel(before.start, unit)}`}
                            </div>
                          ),
                        )}
                      </div>
                    }
                  />
                }
              >
                <div className="flex min-w-0 flex-1 flex-col-reverse overflow-hidden rounded-tile transition-[filter] hover:brightness-125">
                  {RARITY_GROUPS.map((g) => (
                    <div
                      key={g}
                      style={{
                        height: `${share(period.picks, g)}%`,
                        backgroundColor: GROUP_COLOR[g],
                      }}
                    />
                  ))}
                </div>
              </Hover>
            );
          })}
        </div>
        <div className="text-body text-lol-text">
          {periodLabel(mix[0].start, unit)} – {periodLabel(mix[mix.length - 1].start, unit)}
        </div>
        <div className="@container">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(110px,1fr))] gap-2">
            {groups.map((g) => {
              const r = taken[g];
              const part = rate(r.picks, totalPicks);
              return (
                <div key={g} className={`px-3 py-2 ${ROW}`}>
                  <div className="flex items-center gap-1.5 text-body font-bold text-lol-text-bright">
                    <i
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: GROUP_COLOR[g] }}
                    />
                    {g}
                  </div>
                  <div className="font-display text-section font-bold tabular-nums text-lol-text-bright">
                    {pct(part)}
                  </div>
                  <div className="text-body text-lol-text">{picksText(r.picks)}</div>
                  {previousPicks > 0 && (
                    <Change now={part} before={rate(r.previousPicks, previousPicks)} />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Tile>
  );
}

export function Augments({
  queue,
  account,
  range,
}: {
  queue: number | undefined;
  account: string;
  range: TrendsRange;
}) {
  const augmentData = useAugmentData();
  const { data, error, refetch } = useScopedIpc(
    () => window.api.getTrendsAugments(queue, account, range),
    [queue, account, range],
  );
  const nameOf = (id: number) => getAugmentName(augmentData, id);
  const groupOf = (id: number) => rarityGroup(augmentData[id]?.rarity);
  const figures = useMemo(() => (data ? augmentFigures(data) : []), [data]);

  if (error) return <TrendsState text="Failed to load augments." error={error} onRetry={refetch} />;
  if (!data) return <TrendsState text="Loading augments…" />;
  if (data.games === 0 || figures.every((f) => f.picks === 0))
    return <TrendsState text="No augment games in this range" />;

  const picked = figures.reduce((sum, f) => sum + f.picks, 0);
  const minPicks = MIN_AUGMENT_PICKS[range];
  const top = mostPicked(figures, ROWS);
  const combos = commonCombos(data.combos, range, COMBOS);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-[1fr_1fr_1fr_1.5fr] [&>div:last-child]:bg-lavender/10">
        <Figure label="augment games" value={formatNumber(data.games)} />
        <Figure label="augments taken" value={formatNumber(picked)} />
        <Figure
          label="different augments"
          value={formatNumber(figures.filter((f) => f.picks > 0).length)}
        />
        <Figure
          label="most picked"
          value={<span className="block max-w-[340px] truncate">{nameOf(top[0].augmentId)}</span>}
          note={`${picksText(top[0].picks)} · ${pct(top[0].rate)} of games`}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Tile
          title="Most picked"
          info="Share of augment games with this augment; the change is against the period before."
        >
          <AugmentList figures={top} nameOf={nameOf} groupOf={groupOf} />
        </Tile>
        <RisingFading
          data={data}
          figures={figures}
          range={range}
          nameOf={nameOf}
          groupOf={groupOf}
        />
        <RarityMix data={data} figures={figures} range={range} groupOf={groupOf} />
        <Tile
          title="Augment combos"
          note={`${minPicks}+ games`}
          info={`Two augments taken together in one game, with at least ${minPicks} games in the range; most common first.`}
        >
          {combos.length === 0 ? (
            <Empty text="No pair taken together often enough yet" />
          ) : (
            <div className="@container">
              <div className="scroll-themed grid max-h-[430px] grid-cols-1 gap-1.5 overflow-y-auto pr-1 @4xl:grid-cols-2">
                {combos.map((c) => (
                  <div
                    key={`${c.augmentA}-${c.augmentB}`}
                    className={`grid grid-cols-[76px_minmax(0,1fr)] items-center gap-x-3 px-2.5 py-3 ${ROW}`}
                  >
                    <div className="flex gap-1">
                      <AugmentIcon augmentId={c.augmentA} size={50} />
                      <AugmentIcon augmentId={c.augmentB} size={50} />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-title font-bold text-lol-text-bright">
                        {nameOf(c.augmentA)} + {nameOf(c.augmentB)}
                      </div>
                      <div className="text-body text-lol-text">
                        {formatNumber(c.games)} games · {pct(rate(c.games, data.games))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Tile>
      </div>
    </div>
  );
}
