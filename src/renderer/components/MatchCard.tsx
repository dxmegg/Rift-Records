import { memo, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { kdaValue, qualityTier } from "../lib/quality";
import { QualityValue } from "./QualityValue";
import { useNavigate } from "react-router-dom";
import type { MatchListItem } from "../../shared/api";
import { isArenaQueue, isAugmentQueue, qualityMode } from "../../shared/queues";
import { useChampionData, useRuneData } from "../hooks/useChampions";
import { CHAMPION_CENTERED_URL } from "../lib/constants";
import { ChevronRightIcon } from "./icons";
import { MatchCardDetails } from "./MatchCardDetails";
import type { MatchSort } from "../lib/types";
import { ScoreBreakdownTrigger } from "./ScoreBreakdownTooltip";
import { formatDuration, formatNumber, formatTimeAgo, gameEndedAt, kdaRatio } from "../lib/format";
import { parseRuneIds, splitRuneSelections } from "../lib/runes";
import { parseAugmentIds } from "./AugmentGrid";
import AugmentIcon from "./AugmentIcon";
import ChampionIcon from "./ChampionIcon";
import ItemIcon from "./ItemIcon";
import { queueLabel } from "./QueueSelect";
import RuneIcon from "./RuneIcon";
import { RuneCompact } from "./RuneSetup";

// Shared by the header row and every card so the columns line up exactly:
// band | champion | score | KDA | damage | healed | tanked | gold | CS | build | augments | multikills
//
// Two layouts, switched by the list's own width (container query, not the window):
// below 1520px the first nine columns form row one and build | augments | multikills
// drop into a second row; from 1520px up everything sits in a single row.
const GRID =
  "grid-cols-[100px_minmax(190px,1.3fr)_84px_minmax(104px,0.8fr)_minmax(96px,1fr)_minmax(84px,0.9fr)_minmax(84px,0.9fr)_minmax(80px,0.7fr)_minmax(56px,0.5fr)] @min-[1520px]:grid-cols-[100px_minmax(170px,1.3fr)_88px_minmax(116px,0.8fr)_minmax(110px,1fr)_minmax(96px,0.9fr)_minmax(96px,0.9fr)_minmax(92px,0.7fr)_minmax(64px,0.5fr)_156px_120px_184px]";

// Container for the list; narrower than this the tab scrolls sideways as a last resort
export const MATCH_LIST_CLASS = "@container min-w-[1000px]";

// Columns whose content sits in the middle of the column: score, augments, multikills
const CENTERED_HEADERS = [2, 10, 11];

const HEADERS = [
  "",
  "Champion",
  "Score",
  "KDA",
  "Damage",
  "Healed",
  "Tanked",
  "Gold",
  "CS",
  "Build",
  "Augments",
  "Multikills",
];

// One hue per tier, rising with rarity: teal, blue, violet, and gold for a penta
const MULTIKILLS = [
  {
    key: "double_kills",
    label: "Double",
    tone: "border-[color-mix(in_srgb,var(--theme-teal)_60%,transparent)] bg-[color-mix(in_srgb,var(--theme-teal)_16%,transparent)] text-[var(--theme-teal)]",
  },
  {
    key: "triple_kills",
    label: "Triple",
    tone: "border-lol-assist/60 bg-lol-assist/15 text-lol-assist",
  },
  {
    key: "quadra_kills",
    label: "Quadra",
    tone: "border-lol-violet/70 bg-lol-violet/20 text-lol-violet",
  },
  {
    key: "penta_kills",
    label: "Penta",
    tone: "border-lol-gold/70 bg-lol-gold/20 text-lol-gold-light",
  },
] as const;

// The column each sort option orders by, so the header can mark it
const SORT_COLUMN: Partial<Record<MatchSort, number>> = {
  score: 2,
  kda: 3,
  kills: 3,
  deaths: 3,
  damageDealt: 4,
  healing: 5,
  damageTaken: 6,
  gold: 7,
  cs: 8,
  doubles: 11,
  triples: 11,
  quadras: 11,
  pentas: 11,
};

export function MatchCardHeader({ sort }: { sort?: MatchSort }) {
  const sorted = sort ? SORT_COLUMN[sort] : undefined;
  return (
    <div
      className={`mb-2 grid items-center gap-x-3 rounded-tile bg-white/[0.04] py-2 pr-10 text-[12px] font-bold uppercase tracking-widest text-lol-text ${GRID}`}
    >
      {HEADERS.map((h, i) => (
        <span
          key={i}
          className={`${CENTERED_HEADERS.includes(i) ? "text-center" : ""} ${i >= 9 ? "hidden @min-[1520px]:block" : ""} ${i === sorted ? "text-lol-crimson-bright" : ""}`}
        >
          {h}
        </span>
      ))}
    </div>
  );
}

// Total on top, a coloured line scaled to the best player in the game, rate underneath
function BarStat({
  total,
  perMin,
  pct,
  unit,
  barClass,
  unitClass,
}: {
  total: number;
  perMin: string;
  pct: number;
  unit: string;
  barClass: string;
  unitClass: string;
}) {
  return (
    <div className="pr-2" title="Bar: share of the highest value among all players in this game">
      <div className="font-display text-[17px] font-bold tabular-nums text-lol-text-bright">
        {formatNumber(total)}
      </div>
      <div className="my-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
        <div className={`h-full rounded-full ${barClass}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="text-[13px] font-mono tabular-nums text-lol-text">
        {perMin}
        <span className={`ml-1 text-[12px] font-semibold uppercase tracking-wide ${unitClass}`}>
          {unit}
        </span>
      </div>
    </div>
  );
}

export const MatchCard = memo(function MatchCard({
  match,
  championName,
  onContextMenu,
  onOpen,
  returned,
  open: expanded = false,
  onToggle,
}: {
  match: MatchListItem;
  championName: string;
  onContextMenu?: (e: MouseEvent, match: MatchListItem) => void;
  onOpen?: (match: MatchListItem) => void;
  // The card the user just came back from
  returned?: boolean;
  // With onToggle the card opens its details in place; without it a click goes to the match page
  open?: boolean;
  onToggle?: (match: MatchListItem) => void;
}) {
  const navigate = useNavigate();
  const runeData = useRuneData();
  const splashKey = useChampionData()[match.champion_id]?.key;
  const isRemake = match.is_remake === 1;
  const isWin = !!match.win;
  const tone = isRemake ? "remake" : isWin ? "win" : "loss";
  const minutes = match.game_duration / 60;
  const perMin = (v: number) => (minutes > 0 ? formatNumber(Math.round(v / minutes)) : "—");
  const pctOf = (v: number, max: number) => (max > 0 ? Math.min(100, (v / max) * 100) : 0);
  const ratio = kdaRatio(match.kills, match.deaths, match.assists);
  const augmentIds = parseAugmentIds(match.augment_ids).slice(0, 6);
  // 1-3 augments sit in one row, 4 in a 2x2 block, 5-6 in two rows of three
  const augmentCols =
    augmentIds.length <= 3 ? Math.max(augmentIds.length, 1) : augmentIds.length === 4 ? 2 : 3;
  const runeIds = parseRuneIds(match.rune_ids);
  const runeSetup = splitRuneSelections(runeIds, match.primary_style, match.secondary_style);
  const items = [match.item0, match.item1, match.item2, match.item3, match.item4, match.item5];

  const openFull = () => {
    onOpen?.(match);
    navigate(`/match/${match.game_id}`, { state: { account: match.puuid } });
  };
  const activate = () => (onToggle ? onToggle(match) : openFull());
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      activate();
    }
  };

  // The result word, the left seam, the icon frame and a gradient from the left carry the result
  const wash = {
    win: "border-lol-win/30 bg-[linear-gradient(90deg,color-mix(in_srgb,var(--theme-win)_30%,var(--theme-card)),color-mix(in_srgb,var(--theme-win)_6%,var(--theme-card))_55%)] hover:border-lol-win/60",
    loss: "border-lol-loss/30 bg-[linear-gradient(90deg,color-mix(in_srgb,var(--theme-loss)_30%,var(--theme-card)),color-mix(in_srgb,var(--theme-loss)_6%,var(--theme-card))_55%)] hover:border-lol-loss/60",
    remake: "border-lol-border bg-lol-card hover:border-line-hover",
  }[tone];
  const band = {
    win: "text-lol-win border-l-lol-win",
    loss: "text-lol-loss-text border-l-lol-loss",
    remake: "text-lol-text border-l-lol-border",
  }[tone];
  const iconFrame = {
    win: "border-2 border-lol-win",
    loss: "border-2 border-lol-loss",
    remake: "border-lol-border-hover",
  }[tone];

  const detailsBorder = {
    win: "border-lol-win/30",
    loss: "border-lol-loss/30",
    remake: "border-lol-border",
  }[tone];

  return (
    <div>
      <article
        role="button"
        aria-expanded={onToggle ? expanded : undefined}
        tabIndex={0}
        onClick={activate}
        onKeyDown={onKeyDown}
        onContextMenu={onContextMenu && ((e) => onContextMenu(e, match))}
        className={`group/card relative isolate grid cursor-pointer [text-shadow:0_1px_8px_rgb(0_0_0/0.55)] items-center gap-x-3 gap-y-3 overflow-hidden rounded-card py-3 @min-[1520px]:min-h-[116px] @min-[1520px]:gap-y-0 @min-[1520px]:py-0 border ${wash}${expanded ? " rounded-b-none border-b-0" : ""}${match.score === 100 ? " record-frame" : ""}${returned ? " card-returned" : ""} pr-10 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-lol-crimson ${GRID}`}
      >
        {splashKey && (
          // A scrim keeps the text readable; on hover it lifts and the art comes forward
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 -z-10 w-[46%] overflow-hidden [mask-image:linear-gradient(90deg,black_30%,transparent)]"
          >
            <img
              src={CHAMPION_CENTERED_URL(splashKey)}
              alt=""
              loading="lazy"
              decoding="async"
              className={`h-full w-full object-cover object-[50%_32%] transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe:group-hover/card:scale-105 ${isRemake ? "opacity-20 grayscale" : "opacity-60 group-hover/card:opacity-90"}`}
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
            <div className="absolute inset-0 bg-black/45 transition-opacity duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/card:opacity-40" />
          </div>
        )}
        {/* Result band: the one strong colour block, full card height */}
        <div
          className={`-my-3 row-span-2 flex flex-col items-center justify-center gap-0.5 self-stretch border-l-2 border-r border-r-lol-border bg-black/40 px-2 text-center @min-[1520px]:m-0 @min-[1520px]:row-span-1 ${band}`}
        >
          <span className="font-display text-section font-bold uppercase tracking-wider">
            {isRemake ? "Remake" : isWin ? "Win" : "Loss"}
          </span>
          <span className="font-display text-[17px] font-semibold tabular-nums text-lol-text-bright">
            {formatDuration(match.game_duration)}
          </span>
          <span className="text-[13px] text-lol-text">{formatTimeAgo(gameEndedAt(match))}</span>
        </div>

        <div className="flex min-w-0 items-center gap-3 py-3">
          <ChampionIcon
            championId={match.champion_id}
            size={68}
            className={`h-[68px] w-[68px] shrink-0 rounded-tile border object-cover ${iconFrame}`}
          />
          <div className="min-w-0">
            <div
              title={championName}
              className="font-display text-[20px] font-extrabold leading-tight text-lol-text-bright [overflow-wrap:anywhere]"
            >
              {championName}
            </div>
            <div className="mt-0.5 text-[13px] leading-tight text-lol-text">
              {queueLabel(match.queue_id)}
            </div>
          </div>
        </div>

        <div className="flex min-w-0 justify-center rounded-card bg-black/60 py-2 ring-1 ring-white/10">
          <ScoreBreakdownTrigger
            score={match.score}
            badge={match.score_badge}
            gameId={match.game_id}
            account={match.puuid ?? undefined}
          />
        </div>

        <div>
          <div className="whitespace-nowrap font-display text-[17px] font-bold tabular-nums text-lol-text-bright">
            {match.kills} / <span className="text-lol-loss-text">{match.deaths}</span> /{" "}
            {match.assists}
          </div>
          <div className="text-[14px] font-semibold text-lol-text">
            <QualityValue
              tier={qualityTier(
                "kda",
                kdaValue(match.kills, match.deaths, match.assists),
                qualityMode(match.queue_id),
              )}
            >
              {ratio}
            </QualityValue>{" "}
            KDA
          </div>
        </div>

        <BarStat
          total={match.total_damage_dealt}
          perMin={perMin(match.total_damage_dealt)}
          pct={pctOf(match.total_damage_dealt, match.game_max_dmg)}
          unit="dpm"
          barClass="bg-lol-loss"
          unitClass="text-lol-loss-text"
        />
        <BarStat
          total={match.total_heal}
          perMin={perMin(match.total_heal)}
          pct={pctOf(match.total_heal, match.game_max_heal)}
          unit="hpm"
          barClass="bg-[var(--theme-teal)]"
          unitClass="text-[var(--theme-teal)]"
        />
        <BarStat
          total={match.total_damage_taken}
          perMin={perMin(match.total_damage_taken)}
          pct={pctOf(match.total_damage_taken, match.game_max_taken)}
          unit="tpm"
          barClass="bg-lol-assist"
          unitClass="text-lol-assist"
        />

        <div>
          <div className="font-display text-[17px] font-bold tabular-nums text-lol-text-bright">
            {formatNumber(match.gold_earned)}
          </div>
          <div className="mt-1 text-[13px] font-mono tabular-nums text-lol-text">
            {perMin(match.gold_earned)}
            <span className="ml-1 text-[12px] font-semibold uppercase tracking-wide">gpm</span>
          </div>
        </div>

        <div>
          {isArenaQueue(match.queue_id) ? (
            <span className="text-lol-text">—</span>
          ) : (
            <>
              <div className="font-display text-[17px] font-bold tabular-nums text-lol-text-bright">
                {match.cs ?? 0}
              </div>
              <div className="mt-1 text-[13px] font-mono tabular-nums text-lol-text">
                {minutes > 0 ? `${((match.cs ?? 0) / minutes).toFixed(1)}/min` : ""}
              </div>
            </>
          )}
        </div>

        {/* Six items in two rows of three, trinket on its own beside them */}
        <div className="col-span-2 flex items-center gap-2 @min-[1520px]:col-span-1">
          <div className="grid grid-cols-3 gap-1">
            {items.map((id, i) => (
              <ItemIcon key={i} itemId={id ?? 0} size={34} patch={match.game_version} />
            ))}
          </div>
          <ItemIcon itemId={match.item6 ?? 0} size={34} patch={match.game_version} />
        </div>

        <div className="col-span-3 flex items-center justify-start @min-[1520px]:col-span-1 @min-[1520px]:justify-center">
          {isAugmentQueue(match.queue_id) ? (
            <div
              // One row in the compact layout, the balanced block in the wide one
              className="grid gap-1 [grid-template-columns:repeat(var(--all),36px)] @min-[1520px]:[grid-template-columns:repeat(var(--cols),36px)]"
              style={
                {
                  "--all": Math.max(augmentIds.length, 1),
                  "--cols": augmentCols,
                } as CSSProperties
              }
            >
              {augmentIds.map((id, i) => (
                <div
                  key={i}
                  className="h-9 w-9 overflow-hidden rounded-tile border border-lol-border"
                >
                  <AugmentIcon augmentId={id} size={36} patch={match.game_version} />
                </div>
              ))}
            </div>
          ) : (
            <RuneCompact
              runeIds={runeIds}
              primaryStyle={match.primary_style}
              secondaryStyle={match.secondary_style}
              statShardIds={parseRuneIds(match.stat_shard_ids)}
              runeData={runeData}
              version={match.game_version}
            >
              <span className="flex items-center gap-1 rounded-tile border border-lol-border bg-white/[0.02] p-1">
                <RuneIcon
                  runeId={runeSetup.keystone}
                  path={runeData[runeSetup.keystone ?? 0]?.icon}
                  version={match.game_version}
                  size={32}
                />
                <RuneIcon
                  runeId={match.secondary_style}
                  path={runeData[match.secondary_style ?? 0]?.icon}
                  version={match.game_version}
                  size={22}
                />
              </span>
            </RuneCompact>
          )}
        </div>

        <div className="col-span-3 flex flex-wrap content-center gap-1 @min-[1520px]:col-span-1 @min-[1520px]:grid @min-[1520px]:grid-cols-2 @min-[1520px]:justify-center @min-[1520px]:py-2">
          {MULTIKILLS.map(({ key, label, tone: pill }) =>
            match[key] > 0 ? (
              <span
                key={key}
                className={`w-[84px] rounded-item border py-0.5 text-center font-display text-[13px] font-bold ${pill}`}
              >
                {label} ×{match[key]}
              </span>
            ) : null,
          )}
        </div>
        {onToggle && (
          <ChevronRightIcon
            aria-hidden="true"
            className={`absolute right-3 top-1/2 size-4 -translate-y-1/2 text-lol-text transition-transform ${expanded ? "rotate-90" : ""}`}
          />
        )}
      </article>
      {onToggle && expanded && (
        <div className={`rounded-b-card border border-t-0 bg-lol-card ${detailsBorder}`}>
          <MatchCardDetails match={match} onOpenFull={openFull} />
        </div>
      )}
    </div>
  );
});
