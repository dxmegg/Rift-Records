import { useMemo, type CSSProperties, type ReactNode } from "react";
import { type QualityMode, kdaValue, qualityTier, scoreClass } from "../lib/quality";
import { QualityValue } from "./QualityValue";
import type { MatchDetail, ParsedParticipant } from "../lib/types";
import { parseParticipants, groupByTeam } from "../lib/participants";
import { getChampionName, useRuneData } from "../hooks/useChampions";
import { formatKDA, formatNumber, kdaRatio } from "../lib/format";
import { isArenaQueue, isAugmentQueue, qualityMode } from "../../shared/queues";
import {
  arenaVictory,
  completeArenaLobby,
  readRating,
  type ScoreBreakdown,
} from "../../shared/opScore";
import { ScoreBreakdownTrigger } from "./ScoreBreakdownTooltip";
import ChampionIcon from "./ChampionIcon";
import AugmentIcon from "./AugmentIcon";
import ItemIcon from "./ItemIcon";
import { RuneSetupGrid } from "./RuneSetup";
import SummonerSpellIcon from "./SummonerSpellIcon";

type MatchRating = {
  value: number;
  gameId: number;
  participantId: number;
  badge: ScoreBreakdown["badge"];
};

function MatchRatingCell({ score }: { score?: MatchRating }) {
  if (!score) return <span className="text-center text-lol-text">—</span>;
  return (
    <ScoreBreakdownTrigger
      score={score.value}
      badge={score.badge}
      gameId={score.gameId}
      participantId={score.participantId}
    />
  );
}

// player | score | KDA | damage | healed | tanked | gold | CS | build | augments or runes
const GRID_COLS =
  "grid-cols-[minmax(230px,1.5fr)_64px_minmax(110px,0.8fr)_minmax(100px,1fr)_minmax(90px,0.9fr)_minmax(90px,0.9fr)_minmax(80px,0.7fr)_minmax(56px,0.5fr)_150px_minmax(120px,0.8fr)]";

export default function MatchScoreboard({
  detail,
  champData,
  puuids,
  onPlayerClick,
}: {
  detail: MatchDetail;
  champData: any;
  puuids: string[] | null;
  onPlayerClick?: (player: {
    puuid: string | null;
    gameName: string | null;
    tagLine: string | null;
  }) => void;
}) {
  const participants = useMemo(
    () => parseParticipants(detail.participants, puuids),
    [detail, puuids],
  );
  const teams = useMemo(() => groupByTeam(participants), [participants]);
  const scores = useMemo(() => {
    const result = new Map<number, MatchRating>();
    if (detail.game.is_remake) return result;
    for (const player of detail.participants) {
      const breakdown = readRating(player.score_breakdown_json);
      const value = breakdown?.score ?? player.score;
      const badge = breakdown ? breakdown.badge : (player.score_badge ?? null);
      if (value != null) {
        const { participantId } = player;
        result.set(participantId, { value, badge, gameId: detail.game.game_id, participantId });
      }
    }
    return result;
  }, [detail.game.game_id, detail.game.is_remake, detail.participants]);

  const gameMaxStats = useMemo(() => {
    let dmg = 0,
      taken = 0,
      gold = 0,
      heal = 0;
    for (const p of participants) {
      if (p.totalDamageDealtToChampions > dmg) dmg = p.totalDamageDealtToChampions;
      if (p.totalDamageTaken > taken) taken = p.totalDamageTaken;
      if (p.goldEarned > gold) gold = p.goldEarned;
      if (p.totalHeal > heal) heal = p.totalHeal;
    }
    return { dmg: dmg || 1, taken: taken || 1, gold: gold || 1, heal: heal || 1 };
  }, [participants]);

  if (participants.length === 0) {
    return (
      <div className="text-body text-lol-text text-center py-4">Full game data not available.</div>
    );
  }

  if (isArenaQueue(detail.game.queue_id)) {
    return (
      <div className="@container">
        <div className={FIT_ZOOM}>
          <ArenaScoreboard
            participants={participants}
            scores={scores}
            champData={champData}
            patch={detail.game.game_version}
            gameDuration={detail.game.game_duration}
            onPlayerClick={onPlayerClick}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="@container">
      <div className={`space-y-3 ${FIT_ZOOM}`}>
        {Array.from(teams.entries()).map(([teamId, players]) => (
          <TeamScoreboard
            key={teamId}
            teamId={teamId}
            players={players}
            maxStats={gameMaxStats}
            champData={champData}
            scores={scores}
            patch={detail.game.game_version}
            gameDuration={detail.game.game_duration}
            queueId={detail.game.queue_id}
            remake={detail.game.is_remake === 1}
            onPlayerClick={onPlayerClick}
          />
        ))}
      </div>
    </div>
  );
}

// The rows need ~1260px; narrower than that the whole table scales down instead of being clipped.
// shortcut: fixed steps that fit down to ~910px, add a stacked layout if the window can get narrower.
const FIT_ZOOM = "@max-[1260px]:[zoom:0.9] @max-[1134px]:[zoom:0.8] @max-[1008px]:[zoom:0.72]";

const ARENA_GRID_COLS =
  "grid-cols-[28px_minmax(140px,184px)_56px_64px_minmax(140px,220px)_minmax(140px,220px)_56px_56px_240px_220px_1fr]";

function ArenaScoreboard({
  participants,
  scores,
  champData,
  patch,
  gameDuration,
  onPlayerClick,
}: {
  participants: ParsedParticipant[];
  scores: ReadonlyMap<number, MatchRating>;
  champData: any;
  patch?: string | null;
  gameDuration: number;
  onPlayerClick?: (player: {
    puuid: string | null;
    gameName: string | null;
    tagLine: string | null;
  }) => void;
}) {
  const lobby = useMemo(
    () =>
      completeArenaLobby(
        participants.map((p) => ({
          participantId: p.participantId,
          subteamId: p.playerSubteamId,
          placement: p.playerSubteamPlacement,
        })),
      ),
    [participants],
  );
  const subteams = useMemo(() => {
    const hasSubteams = participants.some((p) => p.playerSubteamId != null);

    if (!hasSubteams) {
      // Payload has no subteam ids: the game predates the v10 migration, or
      // Riot simply did not include them. Fall back to one row per player so
      // the layout is still informative rather than a single 3x3 block.
      return participants.map((p) => ({
        subteamId: p.participantId,
        players: [p],
        placement: p.playerSubteamPlacement ?? null,
      }));
    }

    const map = new Map<number, ParsedParticipant[]>();
    for (const p of participants) {
      const key = p.playerSubteamId ?? p.teamId;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    }
    return [...map.entries()]
      .map(([subteamId, players]) => {
        const placement = players[0]?.playerSubteamPlacement ?? null;
        return { subteamId, players, placement };
      })
      .sort((a, b) => {
        if (a.placement == null && b.placement == null) return a.subteamId - b.subteamId;
        if (a.placement == null) return 1;
        if (b.placement == null) return -1;
        return a.placement - b.placement;
      });
  }, [participants]);

  return (
    <div className="space-y-3">
      {subteams.map(({ subteamId, players, placement }) => (
        <ArenaTeamBlock
          key={subteamId}
          subteamId={subteamId}
          placement={placement}
          victory={arenaVictory(lobby, placement) ?? players[0]?.win ?? null}
          players={players}
          scores={scores}
          champData={champData}
          patch={patch}
          gameDuration={gameDuration}
          onPlayerClick={onPlayerClick}
        />
      ))}
    </div>
  );
}

const PLACEMENT_ORDINALS: Record<number, string> = {
  1: "First place",
  2: "Second place",
  3: "Third place",
  4: "Fourth place",
  5: "Fifth place",
  6: "Sixth place",
};

function placementLabel(placement: number | null, subteamId: number): string {
  if (placement == null) return `Team ${subteamId}`;
  return PLACEMENT_ORDINALS[placement] ?? `Placement ${placement}`;
}

function ArenaTeamBlock({
  subteamId,
  placement,
  victory,
  players,
  scores,
  champData,
  patch,
  gameDuration,
  onPlayerClick,
}: {
  subteamId: number;
  placement: number | null;
  victory: boolean | null;
  players: ParsedParticipant[];
  scores: ReadonlyMap<number, MatchRating>;
  champData: any;
  patch?: string | null;
  gameDuration: number;
  onPlayerClick?: (player: {
    puuid: string | null;
    gameName: string | null;
    tagLine: string | null;
  }) => void;
}) {
  const totals = players.reduce(
    (acc, p) => {
      acc.kills += p.kills;
      acc.deaths += p.deaths;
      acc.assists += p.assists;
      acc.dmg += p.totalDamageDealtToChampions;
      acc.taken += p.totalDamageTaken;
      acc.gold += p.goldEarned;
      acc.heal += p.totalHeal;
      return acc;
    },
    { kills: 0, deaths: 0, assists: 0, dmg: 0, taken: 0, gold: 0, heal: 0 },
  );

  return (
    <div className="app-tile overflow-hidden p-0">
      <div
        className={`px-4 py-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 ${
          victory == null
            ? ""
            : victory
              ? "bg-gradient-to-r from-lol-win/15 via-lol-win/5 to-transparent"
              : "bg-gradient-to-r from-lol-loss/15 via-lol-loss/5 to-transparent"
        }`}
      >
        <span
          className={`text-body font-display font-bold uppercase tracking-wider ${
            victory == null
              ? "text-lol-text-bright"
              : victory
                ? "text-lol-win"
                : "text-lol-loss-text"
          }`}
        >
          {placementLabel(placement, subteamId)}
          {victory == null ? null : victory ? " — Victory" : " — Defeat"}
        </span>
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <div className="flex items-baseline rounded-tile bg-black/25 px-2.5 py-1">
            <TeamStat label="KDA">
              <span className="text-lol-text-bright">
                {formatKDA(totals.kills, totals.deaths, totals.assists)}
              </span>
            </TeamStat>
          </div>
          <div className="flex items-baseline rounded-tile bg-black/25 px-2.5 py-1">
            <TeamStat label="Damage">
              <span className="text-red-400">{compact(totals.dmg)}</span>
            </TeamStat>
          </div>
          <div className="flex items-baseline rounded-tile bg-black/25 px-2.5 py-1">
            <TeamStat label="Taken">
              <span className="text-sky-400">{compact(totals.taken)}</span>
            </TeamStat>
          </div>
          <div className="flex items-baseline rounded-tile bg-black/25 px-2.5 py-1">
            <TeamStat label="Gold">
              <span className="text-lol-text-bright">{compact(totals.gold)}</span>
            </TeamStat>
          </div>
          <div className="flex items-baseline rounded-tile bg-black/25 px-2.5 py-1">
            <TeamStat label="Heal">
              <span className="text-emerald-400">{compact(totals.heal)}</span>
            </TeamStat>
          </div>
        </div>
      </div>
      <div
        className={`h-0.5 bg-gradient-to-r ${
          victory == null
            ? ""
            : victory
              ? "from-lol-win/40 via-lol-win/15 to-transparent"
              : "from-lol-loss/40 via-lol-loss/15 to-transparent"
        }`}
      />

      <div
        className={`px-4 py-1.5 border-b border-lol-border/40 grid ${ARENA_GRID_COLS} gap-2 items-center text-label font-bold text-lol-text uppercase tracking-wider bg-white/[0.015]`}
      >
        <span></span>
        <span className="text-left">Player</span>
        <span className="text-center">Score</span>
        <span className="text-center">KDA</span>
        <span className="text-right">Damage</span>
        <span className="text-right">Taken</span>
        <span className="text-right">Gold</span>
        <span className="text-right">Heal</span>
        <span className="text-center">Items</span>
        <span className="text-center">Augments</span>
        <span aria-hidden="true" />
      </div>

      {players.map((p) => (
        <ArenaPlayerRow
          key={p.participantId}
          player={p}
          score={scores.get(p.participantId)}
          placement={placement}
          maxStats={{
            dmg: Math.max(1, ...players.map((x) => x.totalDamageDealtToChampions)),
            taken: Math.max(1, ...players.map((x) => x.totalDamageTaken)),
          }}
          champData={champData}
          patch={patch}
          gameDuration={gameDuration}
          onPlayerClick={onPlayerClick}
        />
      ))}
    </div>
  );
}

function ArenaPlayerRow({
  player: p,
  score,
  placement,
  maxStats,
  champData,
  patch,
  gameDuration: _gameDuration,
  onPlayerClick,
}: {
  player: ParsedParticipant;
  score?: MatchRating;
  placement: number | null;
  maxStats: { dmg: number; taken: number };
  champData: any;
  patch?: string | null;
  gameDuration: number;
  onPlayerClick?: (player: {
    puuid: string | null;
    gameName: string | null;
    tagLine: string | null;
  }) => void;
}) {
  const kda = kdaRatio(p.kills, p.deaths, p.assists);
  return (
    <div
      className={`px-4 py-2 border-b border-lol-border/20 last:border-b-0 grid ${ARENA_GRID_COLS} gap-2 items-center transition-colors hover:bg-white/[0.03] ${
        p.isSelf ? "bg-card-active" : ""
      }`}
    >
      <div className="relative flex items-center gap-0.5">
        <ChampionIcon
          championId={p.championId}
          size={34}
          className="rounded-tile ring-1 ring-lol-border"
        />
        <div className="flex flex-col gap-0.5">
          <div className="rounded-tile border border-lol-border/50 bg-black/30 p-0.5">
            <SummonerSpellIcon spellId={p.spell1Id} size={15} />
          </div>
          <div className="rounded-tile border border-lol-border/50 bg-black/30 p-0.5">
            <SummonerSpellIcon spellId={p.spell2Id} size={15} />
          </div>
        </div>
        <span className="absolute -left-1 -top-1 text-caption font-semibold text-lol-text-bright">
          {placement != null ? placement : "—"}
        </span>
      </div>

      <div className="min-w-0">
        <button
          type="button"
          onClick={() => {
            if (!onPlayerClick) return;
            onPlayerClick({
              puuid: p.puuid,
              gameName: p.gameName ?? null,
              tagLine: p.tagLine ?? null,
            });
          }}
          disabled={!onPlayerClick || !p.puuid}
          className={`text-caption font-display truncate text-left max-w-full transition-colors ${
            p.isSelf ? "text-lol-crimson-bright font-semibold" : "text-lol-text-bright"
          } ${onPlayerClick && p.puuid ? "cursor-pointer hover:text-lol-crimson-bright" : "cursor-default"}`}
          title={p.gameName && p.tagLine ? `${p.gameName}#${p.tagLine}` : undefined}
        >
          {p.summonerName}
        </button>
        <div className="text-caption font-display text-lol-text truncate transition-colors hover:text-lol-crimson-bright">
          {getChampionName(champData, p.championId)}
          {p.premadeGroup ? (
            <span className="ml-1 text-lol-text">· premade {p.premadeGroup}</span>
          ) : null}
        </div>
      </div>

      <MatchRatingCell score={score} />

      <div className="text-center">
        <div className="whitespace-nowrap font-display text-body font-semibold text-lol-text-bright">
          {formatKDA(p.kills, p.deaths, p.assists)}
        </div>
        <QualityValue
          tier={qualityTier("kda", kdaValue(p.kills, p.deaths, p.assists), "arena")}
          className="block text-caption text-lol-text"
        >
          {kda}
        </QualityValue>
      </div>

      <ScoreboardBar value={p.totalDamageDealtToChampions} max={maxStats.dmg} color="bg-lol-loss" />
      <ScoreboardBar value={p.totalDamageTaken} max={maxStats.taken} color="bg-lol-assist" />

      <div className="text-right font-display text-body font-semibold text-lol-text-bright">
        {formatNumber(p.goldEarned)}
      </div>
      <div className="text-right font-display text-body font-semibold text-lol-win">
        {formatNumber(p.totalHeal)}
      </div>

      <div className="flex gap-0.5 justify-center">
        {p.items.slice(0, 6).map((itemId, i) => (
          <div key={i} className="rounded-tile border border-lol-border/50 bg-black/30 p-0.5">
            <ItemIcon itemId={itemId} size={22} patch={patch} />
          </div>
        ))}
        <div className="ml-0.5 rounded-tile border border-lol-border/50 bg-black/30 p-0.5">
          <ItemIcon itemId={p.items[6] ?? 0} size={22} patch={patch} />
        </div>
      </div>

      <div className="flex items-center gap-1 justify-center">
        {p.augments.map((augId, i) => (
          <div key={i} className="rounded-tile border border-lol-border/50 bg-black/30 p-0.5">
            <AugmentIcon augmentId={augId} size={22} patch={patch} />
          </div>
        ))}
      </div>
      <div aria-hidden="true" />
    </div>
  );
}

function TeamScoreboard({
  teamId,
  players,
  maxStats,
  champData,
  scores,
  patch,
  gameDuration,
  queueId,
  remake,
  onPlayerClick,
}: {
  teamId: number;
  players: ParsedParticipant[];
  maxStats: { dmg: number; taken: number; gold: number; heal: number };
  champData: any;
  scores: Map<number, MatchRating>;
  patch?: string | null;
  gameDuration: number;
  queueId: number;
  remake?: boolean;
  onPlayerClick?: (player: {
    puuid: string | null;
    gameName: string | null;
    tagLine: string | null;
  }) => void;
}) {
  const showAugments = isAugmentQueue(queueId);
  const isWin = players[0]?.win ?? false;
  const totals = useMemo(() => computeTeamTotals(players, scores), [players, scores]);

  return (
    <div
      className="app-tile app-tile-featured overflow-hidden p-0"
      style={{ "--tile-accent": isWin ? "var(--theme-win)" : "var(--theme-loss)" } as CSSProperties}
    >
      {/* Team header: name on the left, team totals filling the rest of the bar */}
      <div
        className={`px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2 ${isWin ? "bg-gradient-to-r from-lol-win/30 via-lol-win/10 to-transparent" : "bg-gradient-to-r from-lol-loss/30 via-lol-loss/10 to-transparent"}`}
      >
        <span
          className={`text-title font-display font-bold uppercase tracking-wider ${isWin ? "text-lol-win" : "text-lol-loss-text"}`}
        >
          Team {teamId === 100 ? "1" : "2"} — {remake ? "Remake" : isWin ? "Victory" : "Defeat"}
        </span>
        <div className="ml-auto flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <div className="flex items-baseline rounded-tile bg-black/25 px-2.5 py-1">
            <TeamStat label="Avg score">
              <span
                className={totals.avgScore != null ? scoreClass(totals.avgScore) : "text-lol-text"}
              >
                {totals.avgScore != null ? totals.avgScore.toFixed(0) : "-"}
              </span>
            </TeamStat>
          </div>
          <div className="flex items-baseline rounded-tile bg-black/25 px-2.5 py-1">
            <TeamStat label="KDA">
              <span className="text-lol-text-bright">
                {formatKDA(totals.kills, totals.deaths, totals.assists)}
              </span>
            </TeamStat>
          </div>
          <div className="flex items-baseline rounded-tile bg-black/25 px-2.5 py-1">
            <TeamStat label="Damage">
              <span className="text-red-400">{compact(totals.dmg)}</span>
            </TeamStat>
          </div>
          <div className="flex items-baseline rounded-tile bg-black/25 px-2.5 py-1">
            <TeamStat label="Taken">
              <span className="text-sky-400">{compact(totals.taken)}</span>
            </TeamStat>
          </div>
          <div className="flex items-baseline rounded-tile bg-black/25 px-2.5 py-1">
            <TeamStat label="CS">
              <span className="text-lol-text-bright">{formatNumber(totals.cs)}</span>
            </TeamStat>
          </div>
          <div className="flex items-baseline rounded-tile bg-black/25 px-2.5 py-1">
            <TeamStat label="Gold">
              <span className="text-lol-text-bright">{compact(totals.gold)}</span>
            </TeamStat>
          </div>
          <div className="flex items-baseline rounded-tile bg-black/25 px-2.5 py-1">
            <TeamStat label="Heal">
              <span className="text-emerald-400">{compact(totals.heal)}</span>
            </TeamStat>
          </div>
        </div>
      </div>
      <div
        className={`h-0.5 bg-gradient-to-r ${
          isWin
            ? "from-lol-win/40 via-lol-win/15 to-transparent"
            : "from-lol-loss/40 via-lol-loss/15 to-transparent"
        }`}
      />

      {/* Column headers */}
      <div className="p-3 pt-2">
        <div
          className={`mb-2 grid ${GRID_COLS} items-center gap-x-3 px-3 text-label font-bold uppercase tracking-widest text-lol-text`}
        >
          <span>Player</span>
          <span className="text-center">Score</span>
          <span>KDA</span>
          <span>Damage</span>
          <span>Healed</span>
          <span>Tanked</span>
          <span>Gold</span>
          <span>CS</span>
          <span>Build</span>
          <span>{showAugments ? "Augments" : "Runes"}</span>
        </div>

        <div className="flex flex-col gap-2">
          {players.map((p) => (
            <PlayerRow
              key={p.participantId}
              player={p}
              maxStats={maxStats}
              champData={champData}
              score={scores.get(p.participantId)}
              patch={patch}
              gameDuration={gameDuration}
              showAugments={showAugments}
              mode={qualityMode(queueId)}
              onPlayerClick={onPlayerClick}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function computeTeamTotals(players: ParsedParticipant[], scores: Map<number, MatchRating>) {
  const t = {
    kills: 0,
    deaths: 0,
    assists: 0,
    dmg: 0,
    taken: 0,
    cs: 0,
    gold: 0,
    heal: 0,
    avgScore: null as number | null,
  };
  let scoreSum = 0,
    scored = 0;

  for (const p of players) {
    t.kills += p.kills;
    t.deaths += p.deaths;
    t.assists += p.assists;
    t.dmg += p.totalDamageDealtToChampions;
    t.taken += p.totalDamageTaken;
    t.cs += p.cs;
    t.gold += p.goldEarned;
    t.heal += p.totalHeal;
    const s = scores.get(p.participantId);
    if (s) {
      scoreSum += s.value;
      scored++;
    }
  }
  if (scored > 0) t.avgScore = scoreSum / scored;
  return t;
}

function TeamStat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span className="text-label font-bold uppercase tracking-wider text-lol-text">{label}</span>
      <span className="font-display text-body font-semibold tabular-nums">{children}</span>
    </div>
  );
}

// Value on top, a thin bar under it: the number stays readable at any fill and the columns line up.
function ScoreboardBar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-right font-display text-caption font-semibold tabular-nums text-lol-text-bright">
        {formatNumber(value)}
      </span>
      <div className="h-1 overflow-hidden rounded-full bg-white/[0.07]">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// Same card look as the Match History list: dark card, value on top, a coloured line scaled to the
// best player in the game, per-minute rate underneath.
const CARD_CLASS =
  "grid items-center gap-x-3 rounded-card border border-lol-border bg-lol-card px-3 py-2.5 transition-colors hover:border-lol-border-hover";

function BarStat({
  total,
  max,
  perMin,
  unit,
  color,
}: {
  total: number;
  max: number;
  perMin: string;
  unit: string;
  color: string;
}) {
  const pct = max > 0 ? Math.min(100, (total / max) * 100) : 0;
  return (
    <div className="pr-2">
      <div className="font-display text-title font-bold tabular-nums text-lol-text-bright">
        {formatNumber(total)}
      </div>
      <div className="my-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="text-caption font-mono tabular-nums text-lol-text">
        {perMin}
        <span className="ml-1 text-label font-semibold uppercase tracking-wide">{unit}</span>
      </div>
    </div>
  );
}

function PlayerRow({
  player: p,
  maxStats,
  champData,
  score,
  patch,
  gameDuration,
  showAugments,
  mode,
  onPlayerClick,
}: {
  player: ParsedParticipant;
  maxStats: { dmg: number; taken: number; gold: number; heal: number };
  champData: any;
  score?: MatchRating;
  patch?: string | null;
  gameDuration: number;
  showAugments: boolean;
  mode: QualityMode | null;
  onPlayerClick?: (player: {
    puuid: string | null;
    gameName: string | null;
    tagLine: string | null;
  }) => void;
}) {
  const kda = kdaRatio(p.kills, p.deaths, p.assists);
  const runeData = useRuneData();
  const minutes = Math.max(gameDuration / 60, 1 / 60);
  const perMin = (v: number) => formatNumber(Math.round(v / minutes));

  return (
    <div className={`${CARD_CLASS} ${GRID_COLS} ${p.isSelf ? "bg-card-active" : ""}`}>
      {/* Champion, summoner spells and names */}
      <div className="flex min-w-0 items-center gap-3">
        <ChampionIcon
          championId={p.championId}
          size={56}
          className="h-14 w-14 shrink-0 rounded-tile border border-lol-border-hover object-cover"
        />
        <div className="flex shrink-0 flex-col gap-1">
          {[p.spell1Id, p.spell2Id].map((spell, i) => (
            <div key={i} className="rounded-tile border border-lol-border/50 bg-black/30 p-0.5">
              <SummonerSpellIcon spellId={spell} size={22} />
            </div>
          ))}
        </div>
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => {
              if (!onPlayerClick) return;
              onPlayerClick({
                puuid: p.puuid,
                gameName: p.gameName ?? null,
                tagLine: p.tagLine ?? null,
              });
            }}
            disabled={!onPlayerClick || !p.puuid}
            className={`block max-w-full truncate text-left font-display text-title font-semibold transition-colors ${
              p.isSelf
                ? "text-lol-crimson-bright"
                : "text-lol-text-bright hover:text-lol-crimson-bright"
            } ${onPlayerClick && p.puuid ? "cursor-pointer" : "cursor-default"}`}
            title={p.gameName && p.tagLine ? `${p.gameName}#${p.tagLine}` : undefined}
          >
            {p.summonerName}
          </button>
          <div className="truncate text-caption text-lol-text">
            {getChampionName(champData, p.championId)}
            {p.premadeGroup ? (
              <span className="ml-1 text-lol-text">· premade {p.premadeGroup}</span>
            ) : null}
          </div>
        </div>
      </div>

      <MatchRatingCell score={score} />

      <div>
        <div className="whitespace-nowrap font-display text-section font-bold tabular-nums text-lol-text-bright">
          {p.kills} / <span className="text-lol-loss-text">{p.deaths}</span> / {p.assists}
        </div>
        <div className="text-body font-semibold text-lol-text">
          <QualityValue tier={qualityTier("kda", kdaValue(p.kills, p.deaths, p.assists), mode)}>
            {kda}
          </QualityValue>{" "}
          KDA
        </div>
      </div>

      <BarStat
        total={p.totalDamageDealtToChampions}
        max={maxStats.dmg}
        perMin={perMin(p.totalDamageDealtToChampions)}
        unit="dpm"
        color="bg-red-500"
      />
      <BarStat
        total={p.totalHeal}
        max={maxStats.heal}
        perMin={perMin(p.totalHeal)}
        unit="hpm"
        color="bg-emerald-400"
      />
      <BarStat
        total={p.totalDamageTaken}
        max={maxStats.taken}
        perMin={perMin(p.totalDamageTaken)}
        unit="tpm"
        color="bg-sky-400"
      />

      <div>
        <div className="font-display text-title font-bold tabular-nums text-lol-text-bright">
          {formatNumber(p.goldEarned)}
        </div>
        <div className="mt-1 text-caption font-mono tabular-nums text-lol-text">
          {perMin(p.goldEarned)}
          <span className="ml-1 text-label font-semibold uppercase tracking-wide">gpm</span>
        </div>
      </div>

      <div>
        <div className="font-display text-title font-bold tabular-nums text-lol-text-bright">
          {p.cs}
        </div>
        <div className="mt-1 text-caption font-mono tabular-nums text-lol-text">
          {(p.cs / minutes).toFixed(1)}/min
        </div>
      </div>

      {/* Six items in two rows of three, trinket on its own beside them */}
      <div className="flex items-center gap-2">
        <div className="grid grid-cols-3 gap-1">
          {p.items.slice(0, 6).map((itemId, i) => (
            <ItemIcon key={i} itemId={itemId} size={30} patch={patch} />
          ))}
        </div>
        <ItemIcon itemId={p.items[6] ?? 0} size={30} patch={patch} />
      </div>

      {/* Runes for standard queues; Arena/Mayhem show Augments instead — those
          modes have no rune page at all, so falling back to "runes present?"
          per player would silently show an empty grid for the whole lobby. */}
      <div className="flex items-center gap-1">
        {showAugments ? (
          <div className="grid grid-cols-[repeat(3,36px)] gap-1">
            {p.augments.map((augId, i) => (
              <div
                key={i}
                className="h-9 w-9 overflow-hidden rounded-tile border border-lol-border"
              >
                <AugmentIcon augmentId={augId} size={36} patch={patch} />
              </div>
            ))}
          </div>
        ) : (
          <RuneSetupGrid
            runeIds={p.runeIds}
            primaryStyle={p.primaryStyle}
            secondaryStyle={p.secondaryStyle}
            statShardIds={p.statShardIds}
            runeData={runeData}
            version={patch}
          />
        )}
      </div>
    </div>
  );
}

const compact = formatNumber;
