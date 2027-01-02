import { memo, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { kdaValue, qualityTier } from "../lib/quality";
import { QualityValue } from "./QualityValue";
import { useNavigate } from "react-router-dom";
import type { MatchListItem } from "../../shared/api";
import { isArenaQueue, isAugmentQueue, qualityMode } from "../../shared/queues";
import { useAugmentData, useChampionData, useItemData, useRuneData } from "../hooks/useChampions";
import { useSplashArtEnabled } from "../hooks/useAppearance";
import { CHAMPION_CENTERED_URL } from "../lib/constants";
import { ChevronRightIcon } from "./icons";
import { MatchCardDetails } from "./MatchCardDetails";
import type { MatchSort } from "../lib/types";
import { ScoreBreakdownTrigger } from "./ScoreBreakdownTooltip";
import {
  formatMatchLength,
  formatNumber,
  formatTimeAgo,
  goldTurn,
  gameEndedAt,
  kdaRatio,
} from "../lib/format";
import { parseRuneIds, splitRuneSelections } from "../lib/runes";
import { parseAugmentIds } from "./AugmentGrid";
import { AugmentIconView } from "./AugmentIcon";
import ChampionIcon from "./ChampionIcon";
import { ItemIconView } from "./ItemIcon";
import { queueLabel } from "./QueueSelect";
import RuneIcon from "./RuneIcon";
import { RuneCompact } from "./RuneSetup";

// Shared by the header row and every card so the columns line up exactly:
// band | champion | score | KDA | damage | healed | tanked | gold | CS | build | augments | multikills
//
// Keep loadouts in the row at desktop widths. At narrower list widths they wrap below
// the metrics without shifting the column labels.
const GRID =
  "grid-cols-[66px_minmax(116px,1.3fr)_52px_minmax(78px,0.8fr)_minmax(62px,1fr)_repeat(2,minmax(48px,0.75fr))_minmax(55px,0.7fr)_minmax(40px,0.5fr)] @min-[1100px]:grid-cols-[70px_minmax(124px,1.3fr)_60px_minmax(82px,0.8fr)_minmax(72px,1fr)_minmax(68px,0.9fr)_minmax(68px,0.9fr)_minmax(65px,0.7fr)_minmax(46px,0.5fr)_152px_84px_minmax(80px,0.9fr)] @min-[1400px]:grid-cols-[86px_minmax(160px,1.4fr)_72px_minmax(110px,1fr)_repeat(3,minmax(95px,1fr))_minmax(87px,0.85fr)_64px_180px_100px_minmax(122px,1.1fr)]";

export const MATCH_LIST_CLASS = "@container min-w-[790px]";

// Columns whose content sits in the middle of the column: score, augments, multikills
const CENTERED_HEADERS = [2, 10, 11];

const HEADERS = [
  "",
  "Champion",
  "Rating",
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
      className={`mb-1.5 grid items-center gap-x-2 rounded-inner border-l-4 border-transparent bg-lol-card py-1.5 pr-8 text-stat-label font-semibold text-lol-text ${GRID}`}
    >
      {HEADERS.map((h, i) => (
        <span
          key={i}
          className={`${CENTERED_HEADERS.includes(i) ? "text-center" : ""} ${i >= 9 ? "hidden @min-[1100px]:block" : ""} ${i === sorted ? "text-lol-crimson-bright" : ""}`}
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
      <div className="font-display text-body @min-[1400px]:text-[17px] font-bold tabular-nums text-lol-text-bright">
        {formatNumber(total)}
      </div>
      <div className="my-1 h-1 overflow-hidden rounded-full bg-white/[0.08]">
        <div
          className={`grow-x h-full origin-left rounded-item ${barClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="text-caption tabular-nums text-lol-text">
        {perMin}
        <span className={`ml-1 text-caption font-semibold ${unitClass}`}>{unit}</span>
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
  skipOffscreenLayout = false,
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
  skipOffscreenLayout?: boolean;
}) {
  const navigate = useNavigate();
  const itemData = useItemData(match.game_version);
  const runeData = useRuneData();
  const splashKey = useChampionData()[match.champion_id]?.key;
  const splashArtEnabled = useSplashArtEnabled();
  const isRemake = match.is_remake === 1;
  const isWin = !!match.win;
  const tone = isRemake ? "remake" : isWin ? "win" : "loss";
  const minutes = match.game_duration / 60;
  const perMin = (v: number) => (minutes > 0 ? formatNumber(Math.round(v / minutes)) : "—");
  const pctOf = (v: number, max: number) => (max > 0 ? Math.min(100, (v / max) * 100) : 0);
  const ratio = kdaRatio(match.kills, match.deaths, match.assists);
  const augmentIds = parseAugmentIds(match.augment_ids).slice(0, 6);
  const runeIds = parseRuneIds(match.rune_ids);
  const runeSetup = splitRuneSelections(runeIds, match.primary_style, match.secondary_style);
  const items = [match.item0, match.item1, match.item2, match.item3, match.item4, match.item5];

  const openFull = () => {
    onOpen?.(match);
    navigate(`/match/${match.game_id}`, { state: { account: match.puuid } });
  };
  const activate = () => (onToggle ? onToggle(match) : openFull());
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      activate();
    }
  };

  // The tinted row, its left edge and the result label mark the result
  const band = {
    win: "text-lol-win",
    loss: "text-lol-loss-text",
    remake: "text-lol-text",
  }[tone];
  const rowTone = {
    win: "border-l-lol-win hover:border-l-lol-win bg-[color-mix(in_srgb,var(--theme-win)_13%,var(--theme-card))] hover:bg-[color-mix(in_srgb,var(--theme-win)_19%,var(--theme-card))] group-[.history-list]:bg-lol-card group-[.history-list]:bg-[linear-gradient(90deg,color-mix(in_srgb,var(--theme-win)_15%,transparent),transparent_58%)] group-[.history-list]:hover:bg-card-active",
    loss: "border-l-lol-loss hover:border-l-lol-loss bg-[color-mix(in_srgb,var(--theme-loss)_13%,var(--theme-card))] hover:bg-[color-mix(in_srgb,var(--theme-loss)_19%,var(--theme-card))] group-[.history-list]:bg-lol-card group-[.history-list]:bg-[linear-gradient(90deg,color-mix(in_srgb,var(--theme-loss)_15%,transparent),transparent_58%)] group-[.history-list]:hover:bg-card-active",
    remake: "border-l-lol-border-hover bg-lol-card",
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
    <div
      className={
        skipOffscreenLayout && !expanded
          ? "[content-visibility:auto] [contain-intrinsic-block-size:auto_112px] @min-[1100px]:[contain-intrinsic-block-size:auto_80px] @min-[1400px]:[contain-intrinsic-block-size:auto_92px]"
          : undefined
      }
    >
      <article
        data-surface="operate"
        role="button"
        aria-expanded={onToggle ? expanded : undefined}
        tabIndex={0}
        onClick={activate}
        onKeyDown={onKeyDown}
        onContextMenu={onContextMenu && ((e) => onContextMenu(e, match))}
        className={`relative isolate grid cursor-pointer [text-shadow:0_1px_8px_rgb(0_0_0/0.55)] items-center gap-x-2 gap-y-2 overflow-hidden rounded-inner border border-l-4 border-line py-2 hover:border-line-hover ${rowTone} @min-[1100px]:min-h-[80px] @min-[1400px]:min-h-[92px] @min-[1100px]:gap-y-0 @min-[1100px]:py-0 compact:gap-y-1 compact:py-1 compact:@min-[1100px]:min-h-[64px] compact:@min-[1400px]:min-h-[72px] compact:@min-[1100px]:py-0${expanded ? " rounded-b-none border-b-0" : ""}${match.score === 100 ? " record-frame" : ""}${returned ? " card-returned" : ""} pr-8 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-lol-crimson ${GRID}`}
      >
        {splashArtEnabled && splashKey && (
          // A scrim keeps the text readable
          <div
            key={splashKey}
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-12 -z-10 w-[40%] overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_30%,black_45%,transparent)]"
          >
            <img
              src={CHAMPION_CENTERED_URL(splashKey)}
              alt=""
              loading="lazy"
              decoding="async"
              className={`h-full w-full object-cover object-[50%_32%] ${isRemake ? "opacity-20 grayscale" : "opacity-60 group-[.history-list]:opacity-45"}`}
              onError={(e) => {
                e.currentTarget.parentElement?.setAttribute("hidden", "");
              }}
            />
            <div className="absolute inset-0 bg-black/25" />
          </div>
        )}
        {/* The result remains aligned with both rows in the compact layout. */}
        <div className="-my-2 compact:-my-1 compact:@min-[1100px]:my-0 row-span-2 flex flex-col items-center justify-center gap-0.5 self-stretch px-2 text-center @min-[1100px]:m-0 @min-[1100px]:row-span-1">
          <span className={`text-body font-bold ${band}`}>
            {isRemake ? "Remake" : isWin ? "Win" : "Loss"}
          </span>
          <span className="whitespace-nowrap font-display text-caption font-semibold tabular-nums text-lol-text-bright">
            {formatMatchLength(match.game_duration)}
          </span>
          <span className="text-[13px] text-lol-text">{formatTimeAgo(gameEndedAt(match))}</span>
        </div>

        <div className="flex min-w-0 items-center gap-2.5 py-1 compact:py-0.5">
          <ChampionIcon
            championId={match.champion_id}
            size={56}
            className={`size-[46px]! @min-[1400px]:size-[56px]! compact:size-[42px]! compact:@min-[1400px]:size-[48px]! shrink-0 rounded-full group-[.history-list]:rounded-tile border object-cover ${iconFrame}`}
          />
          <div className="min-w-0">
            <div
              title={championName}
              className="font-display text-title font-bold leading-tight text-lol-text-bright [overflow-wrap:anywhere] @min-[1400px]:text-name"
            >
              {championName}
            </div>
            <div className="mt-0.5 text-[13px] leading-tight text-lol-text">
              {queueLabel(match.queue_id)}
              {!!match.has_annotations && <span> · Notes/tags</span>}
            </div>
            {match.gold_swing != null && (
              <div
                className={`mt-0.5 whitespace-nowrap text-[13px] font-semibold leading-tight ${band}`}
                data-tip={goldTurn(isWin, match.gold_swing) ?? undefined}
              >
                {isWin ? "Comeback" : "Thrown lead"}
              </div>
            )}
          </div>
        </div>

        <div className="flex min-w-0 justify-center py-1">
          <ScoreBreakdownTrigger
            score={match.score}
            compact
            badge={match.score_badge}
            gameId={match.game_id}
            account={match.puuid ?? undefined}
          />
        </div>

        <div>
          <div className="whitespace-nowrap font-display text-body @min-[1400px]:text-[17px] font-bold tabular-nums text-lol-text-bright">
            {match.kills} / <span className="text-lol-loss-text">{match.deaths}</span> /{" "}
            {match.assists}
          </div>
          <div className="text-caption font-semibold text-lol-text">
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
          <div className="font-display text-body @min-[1400px]:text-[17px] font-bold tabular-nums text-lol-text-bright">
            {formatNumber(match.gold_earned)}
          </div>
          <div className="mt-1 text-caption tabular-nums text-lol-text">
            {perMin(match.gold_earned)}
            <span className="ml-1 text-caption font-semibold">gpm</span>
          </div>
        </div>

        <div>
          {isArenaQueue(match.queue_id) ? (
            <span className="text-lol-text">—</span>
          ) : (
            <>
              <div className="font-display text-body @min-[1400px]:text-[17px] font-bold tabular-nums text-lol-text-bright">
                {match.cs ?? 0}
              </div>
              <div className="mt-1 text-caption tabular-nums text-lol-text">
                {minutes > 0 ? `${((match.cs ?? 0) / minutes).toFixed(1)}/min` : ""}
              </div>
            </>
          )}
        </div>

        {/* Six items in two rows of three, trinket on its own beside them */}
        <div className="col-span-2 flex items-center gap-2 @min-[1100px]:col-span-1">
          <div className="grid grid-cols-3 gap-1 @min-[1400px]:[zoom:1.2]">
            {items.map((id, i) => (
              <ItemIconView key={i} itemId={id ?? 0} size={34} item={itemData[id ?? 0]} />
            ))}
          </div>
          <ItemIconView itemId={match.item6 ?? 0} size={34} item={itemData[match.item6 ?? 0]} />
        </div>

        <div className="col-span-3 flex items-center justify-start @min-[1100px]:col-span-1 @min-[1100px]:justify-center">
          {isAugmentQueue(match.queue_id) ? (
            <MatchAugments ids={augmentIds} patch={match.game_version} />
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
                  size={40}
                />
                <RuneIcon
                  runeId={match.secondary_style}
                  path={runeData[match.secondary_style ?? 0]?.icon}
                  version={match.game_version}
                  size={30}
                />
              </span>
            </RuneCompact>
          )}
        </div>

        <div className="col-span-3 flex flex-wrap content-center gap-1 @min-[1100px]:col-span-1 @min-[1100px]:justify-center @min-[1100px]:py-2 compact:@min-[1100px]:py-1">
          {MULTIKILLS.map(({ key, label, tone: pill }) =>
            match[key] > 0 ? (
              <span
                key={key}
                className={`whitespace-nowrap rounded-item px-1.5 py-0.5 text-center text-caption font-semibold ${pill}`}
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

function MatchAugments({ ids, patch }: { ids: number[]; patch?: string | null }) {
  const data = useAugmentData(patch);
  return (
    <div
      // One row in the compact layout, two columns in the wide one.
      className={`grid gap-1 ${ids.length > 4 ? "@min-[1100px]:[zoom:0.76] @min-[1400px]:[zoom:0.92]" : "@min-[1400px]:[zoom:1.2]"} [grid-template-columns:repeat(var(--all),34px)] @min-[1100px]:[grid-template-columns:repeat(var(--cols),34px)]`}
      style={
        {
          "--all": Math.max(ids.length, 1),
          "--cols": Math.min(Math.max(ids.length, 1), 2),
        } as CSSProperties
      }
    >
      {ids.map((id, index) => (
        <div
          key={index}
          className="size-[34px] overflow-hidden rounded-tile border border-lol-border"
        >
          <AugmentIconView augmentId={id} size={34} patch={patch} aug={data[id]} />
        </div>
      ))}
    </div>
  );
}
