import { useMemo } from "react";
import { Link } from "react-router-dom";
import type { TrendsRange } from "../../../shared/api";
import { useAugmentData, getAugmentName } from "../../hooks/useChampions";
import { useIpc } from "../../hooks/useIpc";
import { formatNumber } from "../../lib/format";
import {
  augmentFigures,
  bestWinRate,
  mostPicked,
  newInPool,
  rarityGroup,
  rarityMix,
  risingFading,
  MIN_AUGMENT_PICKS,
  RARITY_GROUPS,
  type AugmentFigure,
  type RarityGroup,
} from "../../lib/trendStats";
import { rarityOf } from "../../pages/Augments";
import AugmentIcon from "../AugmentIcon";
import WinRateBar from "../WinRateBar";
import { Figure, unitOf } from "../TrendsView";
import { Empty, Hover, ROW, Tile } from "./shared";

const ROWS = 8;
const MOVES = 4;
// A move under two points is noise, as everywhere on Trends
const NEUTRAL_PP = 2;
const GROUP_COLOR: Record<RarityGroup, string> = {
  Silver: rarityOf("kSilver")?.color ?? "var(--theme-text)",
  Gold: rarityOf("kGold")?.color ?? "var(--theme-gold)",
  Prismatic: rarityOf("kPrismatic")?.color ?? "var(--theme-assist)",
  Other: "var(--theme-border)",
};

function Change({ value }: { value: number | null }) {
  if (value == null) return null;
  if (Math.abs(value) < NEUTRAL_PP)
    return (
      <span className="text-[12px] text-lol-text">
        {Math.abs(value) < 0.05 ? "0.0" : value.toFixed(1)} pp
      </span>
    );
  return (
    <span className={`text-[12px] font-bold ${value > 0 ? "text-lol-win" : "text-lol-loss"}`}>
      {value > 0 ? "▲ +" : "▼ "}
      {Math.abs(value).toFixed(1)} pp
    </span>
  );
}

function AugmentRow({
  figure,
  games,
  name,
  group,
  showWinRate,
}: {
  figure: AugmentFigure;
  games: number;
  name: string;
  group: RarityGroup;
  showWinRate: boolean;
}) {
  return (
    <Hover
      tip={
        <>
          <b>{name}</b>
          <div>
            {figure.picks} picks in {formatNumber(games)} games, {figure.wins}W–
            {figure.picks - figure.wins}L
          </div>
          {figure.previousRate != null && (
            <div>
              Before: {figure.previousRate.toFixed(1)}% ({figure.previousPicks} picks)
            </div>
          )}
        </>
      }
    >
      <Link
        to={`/augments/${figure.augmentId}`}
        className={`grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-2 px-2 py-1 transition-colors hover:bg-white/[0.06] ${ROW} ${
          showWinRate ? "md:grid-cols-[28px_minmax(0,1fr)_auto_minmax(110px,150px)]" : ""
        }`}
      >
        <AugmentIcon augmentId={figure.augmentId} size={28} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <i
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: GROUP_COLOR[group] }}
              title={group}
            />
            <span className="truncate text-[13px] font-bold text-lol-text-bright">{name}</span>
          </div>
          <div className="truncate text-[11px] text-lol-text">
            {figure.picks} picks · {showWinRate ? "in " : ""}
            {figure.rate.toFixed(1)}%{showWinRate ? " of games" : ""}
          </div>
        </div>
        <Change value={figure.change} />
        {showWinRate && (
          <div className="hidden md:block">
            <WinRateBar wins={figure.wins} total={figure.picks} />
          </div>
        )}
      </Link>
    </Hover>
  );
}

function Moves({
  title,
  figures,
  nameOf,
  groupOf,
  games,
}: {
  title: string;
  figures: AugmentFigure[];
  nameOf: (id: number) => string;
  groupOf: (id: number) => RarityGroup;
  games: number;
}) {
  return (
    <div className="flex flex-1 flex-col gap-1">
      <div className="text-[11px] font-bold uppercase tracking-widest text-lol-text">{title}</div>
      {figures.length === 0 ? (
        <Empty text="Nothing moved much" />
      ) : (
        figures.map((f) => (
          <AugmentRow
            key={f.augmentId}
            figure={f}
            games={games}
            name={nameOf(f.augmentId)}
            group={groupOf(f.augmentId)}
            showWinRate={false}
          />
        ))
      )}
    </div>
  );
}

const periodLabel = (start: Date, unit: ReturnType<typeof unitOf>) =>
  start.toLocaleDateString("en-US", {
    month: "short",
    ...(unit === "month" ? { year: "2-digit" } : { day: "numeric" }),
  });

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
  const { data, error, refetch } = useIpc(
    () => window.api.getTrendsAugments(queue, account, range),
    [queue, account, range],
  );
  const nameOf = (id: number) => getAugmentName(augmentData, id);
  const groupOf = (id: number) => rarityGroup(augmentData[id]?.rarity);
  const figures = useMemo(() => (data ? augmentFigures(data) : []), [data]);

  if (error)
    return (
      <div className="app-tile text-center">
        <p className="text-sm font-semibold text-lol-text-bright">Failed to load augments.</p>
        <button type="button" onClick={refetch} className="mt-2 text-[13px] text-lol-gold">
          Try again
        </button>
      </div>
    );
  if (!data) return <div className="app-tile text-center text-sm text-lol-text">Loading…</div>;
  if (data.games === 0 || figures.every((f) => f.picks === 0))
    return <Empty text="No augment games in this range" />;

  const picked = figures.reduce((sum, f) => sum + f.picks, 0);
  const fresh = newInPool(data);
  const minPicks = MIN_AUGMENT_PICKS[range];
  const best = bestWinRate(figures, range, ROWS);
  const moves = risingFading(figures, MOVES);
  const unit = unitOf(range);
  const mix = rarityMix(data.daily, groupOf, unit);
  const rowFor = (f: AugmentFigure, showWinRate: boolean) => (
    <AugmentRow
      key={f.augmentId}
      figure={f}
      games={data.games}
      name={nameOf(f.augmentId)}
      group={groupOf(f.augmentId)}
      showWinRate={showWinRate}
    />
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="app-tile flex flex-wrap items-center gap-x-6 gap-y-2 !px-3 !py-2">
        <Figure label="augment games" value={formatNumber(data.games)} />
        <Figure label="augments taken" value={formatNumber(picked)} />
        <Figure
          label="different augments"
          value={formatNumber(figures.filter((f) => f.picks > 0).length)}
        />
        <Figure
          label="new in your pool"
          value={fresh == null ? "—" : formatNumber(fresh)}
          note={fresh == null ? "needs a range" : "first taken in this range"}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Tile title="Most picked" note="share of games, change against the period before">
          <div className="flex flex-col gap-1">
            {mostPicked(figures, ROWS).map((f) => rowFor(f, true))}
          </div>
        </Tile>
        <Tile title="Best win rate" note={`at least ${minPicks} picks`}>
          {best.length === 0 ? (
            <Empty text="Not enough picks yet" />
          ) : (
            <div className="flex flex-col gap-1">{best.map((f) => rowFor(f, true))}</div>
          )}
        </Tile>
        <Tile title="Rising and fading" note="pick rate against the period before">
          {data.previousGames == null ? (
            <Empty text="Pick a shorter range to compare" />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <Moves
                title="Rising"
                figures={moves.rising}
                nameOf={nameOf}
                groupOf={groupOf}
                games={data.games}
              />
              <Moves
                title="Fading"
                figures={moves.fading}
                nameOf={nameOf}
                groupOf={groupOf}
                games={data.games}
              />
            </div>
          )}
        </Tile>
        <Tile title="Rarity mix" note={`share of picks per ${unit}`}>
          <div className="flex flex-col gap-2">
            <div className="flex h-[150px] items-stretch gap-1">
              {mix.map((period) => {
                const total = RARITY_GROUPS.reduce((sum, g) => sum + period.picks[g], 0);
                return (
                  <Hover
                    key={period.start.getTime()}
                    tip={
                      <>
                        <b>{periodLabel(period.start, unit)}</b>
                        {RARITY_GROUPS.map((g) => (
                          <div key={g}>
                            {g}: {period.picks[g]} ({((period.picks[g] / total) * 100).toFixed(0)}
                            %)
                          </div>
                        ))}
                        <div>{total} picks</div>
                      </>
                    }
                  >
                    <div className="flex min-w-0 flex-1 flex-col-reverse overflow-hidden rounded">
                      {RARITY_GROUPS.map((g) => (
                        <div
                          key={g}
                          style={{
                            height: `${(period.picks[g] / total) * 100}%`,
                            backgroundColor: GROUP_COLOR[g],
                          }}
                        />
                      ))}
                    </div>
                  </Hover>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-lol-text">
              <span>
                {periodLabel(mix[0].start, unit)} – {periodLabel(mix[mix.length - 1].start, unit)}
              </span>
              {RARITY_GROUPS.map((g) => (
                <span key={g} className="inline-flex items-center gap-1.5">
                  <i className="h-2 w-2 rounded-full" style={{ backgroundColor: GROUP_COLOR[g] }} />
                  {g}
                </span>
              ))}
            </div>
          </div>
        </Tile>
      </div>
    </div>
  );
}
