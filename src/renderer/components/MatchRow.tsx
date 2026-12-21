import type { MouseEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ChampionData, MatchDetail, MatchListItem } from "../../shared/api";
import { kdaValue, qualityTier, scorePillClass } from "../lib/quality";
import { QualityValue } from "./QualityValue";
import { isArenaQueue, isAugmentQueue, qualityMode } from "../../shared/queues";
import { queueLabel } from "./QueueSelect";
import { AugmentGrid, parseAugmentIds } from "./AugmentGrid";
import ChampionIcon from "./ChampionIcon";
import ItemIcon from "./ItemIcon";
import MatchScoreboard from "./MatchScoreboard";
import { RuneCompact } from "./RuneSetup";
import RuneIcon from "./RuneIcon";
import { useRuneData } from "../hooks/useChampions";
import {
  formatDuration,
  formatKDA,
  formatNumber,
  formatTimeAgo,
  gameEndedAt,
  kdaRatio,
} from "../lib/format";
import { parseRuneIds, splitRuneSelections } from "../lib/runes";

const STYLE = `
.match-row-box { container-type: inline-size; }
.match-row {
  display: grid;
  align-items: center;
  gap: 8px 14px;
  padding: 12px 16px 12px 18px;
  border: 1px solid var(--theme-border);
  border-radius: var(--theme-radius-card);
  transition: background-color 80ms, border-color 80ms;
  --edge: var(--theme-win);
  grid-template-columns: 76px minmax(170px, 1.1fr) 106px 58px 62px 172px 172px minmax(0, 1fr) 68px;
  grid-template-areas: "res champ kda cs score bars items multi time";
  background: var(--theme-card);
}
.match-row[data-win="false"] { --edge: var(--theme-loss); }
.match-row[data-win="true"],
.match-row[data-win="false"] {
  border-color: color-mix(in srgb, var(--edge) 30%, var(--theme-border));
  background: linear-gradient(90deg, color-mix(in srgb, var(--edge) 24%, var(--theme-card)), color-mix(in srgb, var(--edge) 5%, var(--theme-card)) 55%);
}
.match-row:hover {
  border-color: color-mix(in srgb, var(--edge) 55%, var(--theme-border));
  background: linear-gradient(90deg, color-mix(in srgb, var(--edge) 30%, var(--theme-card-hover)), color-mix(in srgb, var(--edge) 7%, var(--theme-card-hover)) 55%);
}
.match-row[data-polish="matches"] {
  padding-top: 2px;
  padding-bottom: 2px;
}
.match-row[data-polish="matches"] .m-res {
  padding-left: 8px;
}
.match-row[data-polish="matches"]:hover {
  background: rgba(255,255,255,0.03);
}
.match-row[data-remake="true"] {
  --edge: rgba(255,255,255,0.08);
  background: var(--theme-card);
}
.match-row.has-open-link, .match-row-head {
  grid-template-columns: minmax(150px, 1.2fr) minmax(74px, 0.7fr) minmax(98px, 1fr) minmax(60px, 0.7fr) minmax(58px, 0.75fr) minmax(186px, 2fr) 174px minmax(88px, 1.6fr) 58px;
  grid-template-areas: "champ res kda cs score bars items multi time";
  gap: 8px 10px;
}
.match-row.has-open-link {
  --edge: var(--theme-positive);
  border-color: transparent;
  border-bottom-color: var(--theme-border);
  border-radius: var(--theme-radius-inner);
  background: transparent;
  padding: 10px 4px;
}
.match-row.has-open-link[data-win="false"] { --edge: var(--theme-negative); }
.match-row.has-open-link[data-remake="true"] { --edge: var(--theme-foreground-subtle); }
.match-row.has-open-link:hover { border-color: transparent; border-bottom-color: var(--theme-border); background: rgba(255,255,255,0.03); }
.match-row.has-open-link .m-champ .champ-icon-wrap { box-shadow: none; width: 32px; height: 32px; border-radius: 9px; }
.match-row.has-open-link .m-bars { gap: 3px; }
.match-row.has-open-link .bar { line-height: 1.12; }
.match-row.has-open-link .m-items { gap: 9px; justify-content: center; }
.match-row.has-open-link .m-items > .flex { width: auto !important; }
.match-row.has-open-link .m-items > .flex > .grid { grid-template-columns: repeat(2, 30px) !important; gap: 4px; }
.match-row.has-open-link .m-items > .flex > .grid:has(> div:nth-child(5)) { grid-template-columns: repeat(3, 30px) !important; }
.match-row.has-open-link .m-items .itg { padding: 0; border: 0; background: none; gap: 4px; }
.match-row.has-open-link .m-items :is(.itg img, .itg > div, .flex > .grid > div, .flex > .grid img) { width: 30px !important; height: 30px !important; border-radius: 6px; }
.match-row.has-open-link .m-items .flex > .grid > div { border: 0; }
.match-row.has-open-link .m-champ { gap: 10px; }
.match-row.has-open-link .m-champ a { display: block; min-width: 0; }
.match-row.has-open-link .m-champ strong { font-size: 14px; }
.match-row.has-open-link .m-mode { display: block; margin-top: 1px; color: var(--theme-foreground-muted); font-size: 11px; white-space: nowrap; }
.match-row.has-open-link .m-res b {
  display: inline-block; font-size: 13px; font-weight: 600; padding: 4px 10px; border-radius: 9999px;
  background: color-mix(in srgb, var(--edge) 16%, transparent);
}
.match-row.has-open-link .m-res span { display: none; }
.match-row.has-open-link .m-kda b, .match-row.has-open-link .m-cs { font-size: 14px; }
.match-row.has-open-link .m-score { text-align: left; }
.match-row.has-open-link .m-score b { display: inline-block; background: none; padding: 0; font-size: 20px; }
.match-row.has-open-link .badge { display: block; width: fit-content; margin-top: 2px; font-size: 9px; padding: 3px 6px; letter-spacing: 0.5px; border: 0; color: var(--theme-violet); background: color-mix(in srgb, var(--theme-violet) 18%, transparent); }
.match-row.has-open-link .bar { grid-template-columns: 42px 1fr 46px; gap: 7px; font-size: 11px; }
.match-row.has-open-link .bar.d .track i { background: var(--theme-violet); }
.match-row.has-open-link .m-multi { max-width: none; padding-left: 0; }
.match-row.has-open-link .pill { font-size: 11px; font-weight: 500; padding: 4px 8px; border: 0; border-radius: 6px; }
.match-row.has-open-link .pill.d, .match-row.has-open-link .pill.t { color: var(--theme-foreground); background: rgba(255,255,255,0.07); }
.match-row.has-open-link .m-time b { font-size: 14px; }
.match-row-head {
  display: grid; align-items: end; padding: 0 4px 10px; border-bottom: 1px solid var(--theme-border);
  color: var(--theme-foreground-muted); font-size: 12px; font-weight: 500;
}
.match-row-head .h-champ { grid-area: champ; } .match-row-head .h-res { grid-area: res; }
.match-row-head .h-kda { grid-area: kda; } .match-row-head .h-cs { grid-area: cs; }
.match-row-head .h-score { grid-area: score; } .match-row-head .h-bars { grid-area: bars; }
.match-row-head .h-items { grid-area: items; } .match-row-head .h-multi { grid-area: multi; }
.match-row-head .h-time { grid-area: time; text-align: right; }
.match-row .m-res { grid-area: res; }
.match-row .m-res b { display: block; font-family: var(--theme-font-display); font-size: 20px; line-height: 1.1; font-weight: 700; }
.match-row .m-res span { color: var(--theme-foreground-muted); font-size: 13px; }
.match-row .m-champ { grid-area: champ; display: flex; align-items: center; gap: 12px; min-width: 0; }
.match-row .m-champ.dual { gap: 6px; }
.match-row .m-champ-player { display: flex; align-items: center; gap: 5px; min-width: 0; flex: 1; }
.match-row .m-champ .champ-icon-wrap {
  width: 52px; height: 52px; border-radius: 9999px; overflow: hidden; flex: none;
  box-shadow: 0 0 0 2px var(--edge), 0 0 0 4px var(--theme-card);
}
.match-row .m-champ.dual .champ-icon-wrap { width: 36px; height: 36px; }
.match-row .m-champ strong { display: block; font-family: var(--theme-font-display); font-size: 15px; line-height: 1.2; font-weight: 600; }
.match-row .m-champ.dual strong { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.match-row .m-vs { flex: none; color: var(--theme-foreground-muted); font-size: 11px; font-weight: 700; }
.match-row .m-kda { grid-area: kda; }
.match-row .m-kda b { display: block; white-space: nowrap; font-family: var(--theme-font-display); font-size: 15px; font-weight: 600; }
.match-row .m-kda > span { font-size: 13px; color: var(--theme-foreground-muted); }
.match-row .m-cs { grid-area: cs; font-family: var(--theme-font-display); font-size: 15px; font-weight: 600; }
.match-row .m-cs span { display: block; font-family: var(--theme-font-body); font-size: 13px; color: var(--theme-foreground-muted); }
.match-row .m-score { grid-area: score; text-align: center; }
.match-row .m-score b { display: block; font-family: var(--theme-font-display); font-size: 20px; line-height: 1.1; font-weight: 700; }
.match-row .badge { display: inline-block; margin-top: 3px; font-family: var(--theme-font-display); font-size: 11px; line-height: 1; font-weight: 700; padding: 3px 7px; border-radius: var(--theme-radius-item); letter-spacing: 0.4px; }
.match-row .badge.ace { border: 1px solid var(--theme-crimson); color: var(--theme-crimson-bright); }
.match-row .m-bars { grid-area: bars; display: grid; gap: 5px; }
.match-row .bar { display: grid; grid-template-columns: 44px 1fr 44px; gap: 8px; align-items: center; font-size: 12px; color: var(--theme-foreground-muted); }
.match-row .bar .track { height: 4px; border-radius: 3px; background: var(--theme-card-hover); overflow: hidden; }
.match-row .bar .track i { display: block; height: 100%; border-radius: 3px; }
.match-row .bar.d .track i { background: var(--theme-crimson); }
.match-row .bar.t .track i { background: var(--theme-assist); }
.match-row .bar.h .track i { background: var(--theme-win); }
.match-row .bar em { font-style: normal; text-align: right; font-variant-numeric: tabular-nums; }
.match-row .m-items { grid-area: items; display: flex; align-items: center; gap: 8px; min-width: 0; }
.match-row .m-items .itg { display: grid; grid-template-columns: repeat(3, 30px); gap: 3px; }
.match-row .m-multi {
  grid-area: multi;
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 5px;
  min-width: 0;
  max-width: 120px;
  overflow: hidden;
  padding-left: 12px;
}
.match-row .pill { font-family: var(--theme-font-display); font-size: 12px; line-height: 1; font-weight: 600; padding: 5px 10px; border-radius: var(--theme-radius-item); border: 1px solid; }
.match-row .pill.d { color: var(--theme-assist); border-color: color-mix(in srgb, var(--theme-assist) 50%, transparent); background: color-mix(in srgb, var(--theme-assist) 10%, transparent); }
.match-row .pill.t { color: var(--theme-gold); border-color: color-mix(in srgb, var(--theme-gold) 50%, transparent); background: color-mix(in srgb, var(--theme-gold) 10%, transparent); }
.match-row .pill.q { color: var(--theme-violet); border-color: color-mix(in srgb, var(--theme-violet) 50%, transparent); background: color-mix(in srgb, var(--theme-violet) 10%, transparent); }
.match-row .pill.p { color: var(--theme-loss-text); border-color: color-mix(in srgb, var(--theme-loss) 50%, transparent); background: color-mix(in srgb, var(--theme-loss) 10%, transparent); }
.match-row .m-time { grid-area: time; text-align: right; }
.match-row .m-time b { display: block; font-family: var(--theme-font-display); font-size: 15px; font-weight: 600; }
.match-row .m-time span { color: var(--theme-foreground-muted); font-size: 13px; }

@container (max-width: 1180px) {
  /* Two compact rows with the same column widths as the full layout, so nothing
     stretches edge to edge; the spare width goes to the last column */
  .match-row {
    grid-template-columns: 72px minmax(172px, 260px) 106px 58px 62px minmax(68px, 1fr);
    grid-template-areas:
      "res champ kda cs score time"
      "res bars items items multi multi";
  }
  .match-row .m-multi { max-width: none; padding-left: 0; }
}

@container (max-width: 1040px) {
  .match-row-head { display: none; }
  .match-row.has-open-link {
    grid-template-columns: minmax(150px, 1.2fr) 66px 98px 62px 62px minmax(58px, 1fr);
    grid-template-areas:
      "champ res kda cs score time"
      "bars bars items items multi multi";
  }
}

@container (max-width: 640px) {
  .match-row.has-open-link {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      "champ time"
      "res score"
      "kda cs"
      "bars bars"
      "items items"
      "multi multi";
  }
  .match-row {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      "res time"
      "champ score"
      "kda cs"
      "bars bars"
      "items items"
      "multi multi";
  }
  .match-row .m-cs { text-align: right; }
}
`;

// Column titles for a list of rows opened with `openMatch`
export function MatchRowHead() {
  return (
    <div className="match-row-box">
      <style>{STYLE}</style>
      <div className="match-row-head" aria-hidden="true">
        <span className="h-champ">Champion</span>
        <span className="h-res">Result</span>
        <span className="h-kda">K / D / A</span>
        <span className="h-cs">CS</span>
        <span className="h-score">Rating</span>
        <span className="h-bars">Performance</span>
        <span className="h-items">Loadout</span>
        <span className="h-multi">Multikills</span>
        <span className="h-time">Time</span>
      </div>
    </div>
  );
}

export function MatchRow({
  match,
  championName,
  secondaryParticipant,
  champData,
  expanded = false,
  detail = null,
  detailLoading = false,
  puuids = null,
  onToggle,
  onPlayerClick,
  polishRows = false,
  openMatch = false,
}: {
  match: MatchListItem;
  championName: string;
  secondaryParticipant?: {
    championId: number;
    championName: string;
  };
  champData?: ChampionData;
  expanded?: boolean;
  detail?: MatchDetail | null;
  detailLoading?: boolean;
  puuids?: string[] | null;
  onToggle?: () => void;
  onPlayerClick?: (player: {
    puuid: string | null;
    gameName: string | null;
    tagLine: string | null;
  }) => void;
  polishRows?: boolean;
  // Click or Enter on the row opens this match with the row's own account selected
  openMatch?: boolean;
}) {
  const navigate = useNavigate();
  const isWin = !!match.win;
  const isRemake = match.is_remake === 1;
  const runeData = useRuneData();
  const augmentIds = parseAugmentIds(match.augment_ids);
  const runeIds = parseRuneIds(match.rune_ids);
  const statShardIds = parseRuneIds(match.stat_shard_ids);
  const runeSetup = splitRuneSelections(runeIds, match.primary_style, match.secondary_style);

  const matchPath = `/match/${match.game_id}`;
  const matchState = { account: match.puuid };
  const openRow = (e: MouseEvent<HTMLElement>) => {
    // Links, buttons and other controls inside the row keep their own action
    if ((e.target as HTMLElement).closest("a,button,input,select,[role=button]")) return;
    navigate(matchPath, { state: matchState });
  };

  return (
    <div className="match-row-box">
      <style>{STYLE}</style>
      <article
        className={`match-row${onToggle || openMatch ? " cursor-pointer" : ""}${openMatch ? " has-open-link focus-within:ring-2 focus-within:ring-lavender/60" : ""}${match.score === 100 ? " record-frame" : ""}`}
        data-win={isWin}
        data-remake={isRemake}
        data-polish={polishRows ? "matches" : undefined}
        {...(onToggle ? { onClick: onToggle } : openMatch ? { onClick: openRow } : {})}
      >
        <div className="m-res">
          <b className={isRemake ? "text-lol-text" : isWin ? "text-lol-win" : "text-lol-loss-text"}>
            {isRemake ? "Remake" : isWin ? "Win" : "Loss"}
          </b>
          <span>{queueLabel(match.queue_id)}</span>
        </div>

        <div className={`m-champ${secondaryParticipant ? " dual" : ""}`}>
          <div className="m-champ-player">
            <div className="champ-icon-wrap">
              <ChampionIcon
                championId={match.champion_id}
                size={secondaryParticipant ? 44 : 52}
                className="h-full w-full rounded-full object-cover"
              />
            </div>
            <div className="min-w-0">
              {openMatch ? (
                <Link
                  to={matchPath}
                  state={matchState}
                  className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-lavender"
                >
                  <strong>{championName}</strong>
                  <span className="m-mode">{queueLabel(match.queue_id)}</span>
                </Link>
              ) : (
                <strong>{championName}</strong>
              )}
            </div>
          </div>
          {secondaryParticipant && (
            <>
              <span className="m-vs">vs</span>
              <div className="m-champ-player">
                <div className="champ-icon-wrap">
                  <ChampionIcon
                    championId={secondaryParticipant.championId}
                    size={44}
                    className="h-full w-full rounded-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <strong>{secondaryParticipant.championName}</strong>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="m-kda">
          <b>{formatKDA(match.kills, match.deaths, match.assists)}</b>
          <span>
            <QualityValue
              tier={qualityTier(
                "kda",
                kdaValue(match.kills, match.deaths, match.assists),
                qualityMode(match.queue_id),
              )}
            >
              {kdaRatio(match.kills, match.deaths, match.assists)}
            </QualityValue>{" "}
            KDA
          </span>
        </div>

        <div className="m-cs">
          {isArenaQueue(match.queue_id) ? (
            <>
              —<span>N/A (no minions)</span>
            </>
          ) : (
            <>
              {match.cs ?? 0}
              {!isRemake && match.game_duration > 0 && (
                <span>{((match.cs ?? 0) / (match.game_duration / 60)).toFixed(1)}/min</span>
              )}
            </>
          )}
        </div>

        <div className="m-score">
          {match.score != null ? (
            <>
              <b
                className={`rounded-tile px-1.5 py-0.5 ${scorePillClass(match.score)}`}
                title={qualityTier("score", match.score, null) ?? undefined}
              >
                {match.score.toFixed(0)}
              </b>
              {match.score_badge === "MVP" && <span className="badge prestige-badge">MVP</span>}
              {match.score_badge === "ACE" && <span className="badge ace">ACE</span>}
            </>
          ) : (
            <div />
          )}
        </div>

        <div className="m-bars">
          {[
            ["Damage", match.total_damage_dealt, match.game_max_dmg, "d"],
            ["Taken", match.total_damage_taken, match.game_max_taken, "t"],
            ["Healed", match.total_heal, match.game_max_heal, "h"],
          ].map(([label, value, max, cls]) => {
            const v = value as number;
            const m = max as number;
            const pct = m > 0 ? Math.min(100, (v / m) * 100) : 0;
            return (
              <div key={label as string} className={`bar ${cls}`}>
                <span>{label}</span>
                <div className="track">
                  <i style={{ width: `${pct}%` }} />
                </div>
                <em>{v > 0 ? formatNumber(v) : ""}</em>
              </div>
            );
          })}
        </div>

        <div className="m-items">
          <div className="flex w-[104px] shrink-0 items-center justify-center">
            {isAugmentQueue(match.queue_id) ? (
              <AugmentGrid augmentIds={augmentIds} patch={match.game_version} />
            ) : (
              <RuneCompact
                runeIds={runeIds}
                primaryStyle={match.primary_style}
                secondaryStyle={match.secondary_style}
                statShardIds={statShardIds}
                runeData={runeData}
                version={match.game_version}
              >
                <span className="flex items-center gap-1 p-1 rounded-tile border border-lol-border bg-white/[0.02]">
                  <RuneIcon
                    runeId={runeSetup.keystone}
                    path={runeData[runeSetup.keystone ?? 0]?.icon}
                    version={match.game_version}
                    size={30}
                  />
                  <RuneIcon
                    runeId={match.secondary_style}
                    path={runeData[match.secondary_style ?? 0]?.icon}
                    version={match.game_version}
                    size={24}
                  />
                </span>
              </RuneCompact>
            )}
          </div>
          <span className="text-fg-subtle text-caption select-none">+</span>
          <div
            className={`itg rounded-tile border p-1 ${
              isWin ? "border-lol-win/35" : "border-lol-loss/35"
            }`}
          >
            {[match.item0, match.item1, match.item2, match.item3, match.item4, match.item5].map(
              (id, i) => (
                <ItemIcon key={i} itemId={id ?? 0} size={30} patch={match.game_version} />
              ),
            )}
          </div>
        </div>

        <div className="m-multi">
          {match.double_kills > 0 && <span className="pill d">Double ×{match.double_kills}</span>}
          {match.triple_kills > 0 && <span className="pill t">Triple ×{match.triple_kills}</span>}
          {match.quadra_kills > 0 && <span className="pill q">Quadra ×{match.quadra_kills}</span>}
          {match.penta_kills > 0 && <span className="pill p">Penta ×{match.penta_kills}</span>}
        </div>

        <div className="m-time">
          <b>{formatDuration(match.game_duration)}</b>
          <span>{formatTimeAgo(gameEndedAt(match))}</span>
        </div>
      </article>

      {expanded && (
        <div className="mb-2 rounded-b-card border border-t-0 border-lol-border/60 bg-lol-card p-3">
          {detailLoading ? (
            <div className="py-4 text-center text-body text-lol-text">Loading...</div>
          ) : detail ? (
            <MatchScoreboard
              detail={detail}
              champData={champData ?? {}}
              puuids={puuids ?? null}
              onPlayerClick={onPlayerClick}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
