import type { MatchDetail, ParsedParticipant } from "../../shared/api";
import { readRating } from "../../shared/opScore";
import { qualityMode } from "../../shared/queues";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import {
  formatDuration,
  formatFullDate,
  formatTimeAgo,
  gameEndedAt,
  kdaRatio,
} from "../lib/format";
import { kdaValue, qualityTier, scorePillClass } from "../lib/quality";
import ChampionIcon from "./ChampionIcon";
import { CountUp } from "./CountUp";
import { queueLabel } from "./QueueSelect";
import { QualityValue } from "./QualityValue";
import { ScoreBreakdownTrigger } from "./ScoreBreakdownTooltip";
import { HeroTile, SplashHero } from "./SplashHero";

const teamOf = (p: ParsedParticipant) => p.playerSubteamId || p.teamId;

// Best multikill of the player, if any
function multikill(p: ParsedParticipant): { label: string; className: string } | null {
  if (p.pentaKills > 0)
    return { label: "Penta kill", className: "bg-lol-gold/20 text-lol-gold-light" };
  if (p.quadraKills > 0)
    return { label: "Quadra kill", className: "bg-lol-violet/20 text-lol-violet" };
  if (p.tripleKills > 0)
    return { label: "Triple kill", className: "bg-white/10 text-lol-text-bright" };
  if (p.doubleKills > 0)
    return { label: "Double kill", className: "bg-white/[0.06] text-lol-text" };
  return null;
}

// Result, champion, score and KDA of the picked player on the splash art, with a row of
// buttons to switch the whole page to any of the players
export function MatchHero({
  detail,
  players,
  focus,
  onFocus,
  account,
}: {
  detail: MatchDetail;
  players: ParsedParticipant[];
  focus: ParsedParticipant;
  onFocus: (participantId: number) => void;
  account: string | undefined;
}) {
  const champData = useChampionData();
  const remake = !!detail.game.is_remake;
  const rating = readRating(focus.score_breakdown_json);
  const stored = detail.participants.find((p) => p.participantId === focus.participantId);
  const score = rating?.score ?? stored?.score;
  const badge = rating ? rating.badge : stored?.score_badge;
  const own = !!focus.puuid && focus.puuid === (detail.viewPuuid ?? detail.game.puuid);
  const kill = multikill(focus);
  const home =
    players.find((p) => p.puuid === (detail.viewPuuid ?? detail.game.puuid)) ?? players[0];
  const teams = [...new Set(players.map(teamOf))].sort((a, b) =>
    a === teamOf(home) ? -1 : b === teamOf(home) ? 1 : a - b,
  );
  const tone = remake
    ? "border-lol-border/60 bg-white/[0.06] text-lol-text"
    : focus.win
      ? "border-lol-win/40 bg-lol-win/25 text-lol-win"
      : "border-lol-loss/40 bg-lol-loss/25 text-lol-loss-text";

  return (
    <div className="flex flex-col gap-3">
      <SplashHero championId={focus.championId}>
        <div className="view-enter flex flex-col gap-3" key={focus.participantId}>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-tile border px-3 py-1 font-display text-title font-bold uppercase tracking-wider ${tone}`}
            >
              {remake ? "Remake" : focus.win ? "Victory" : "Defeat"}
            </span>
            <span className="font-display text-title font-semibold tabular-nums text-lol-text-bright">
              {formatDuration(detail.game.game_duration)}
            </span>
            {kill && (
              <span className={`rounded-tile px-2.5 py-1 text-caption font-bold ${kill.className}`}>
                {kill.label}
              </span>
            )}
          </div>
          <h1 className="font-display text-display font-bold leading-none text-lol-text-bright">
            {getChampionName(champData, focus.championId)}
          </h1>
          <p className="text-body text-lol-text">
            {focus.summonerName} · {queueLabel(detail.game.queue_id)}
            {detail.game.game_version ? ` · Patch ${detail.game.game_version}` : ""}
            <br />
            {formatFullDate(detail.game.game_creation)} · {formatTimeAgo(gameEndedAt(detail.game))}
          </p>
        </div>
        <div className="view-enter grid grid-cols-2 gap-3" key={`t${focus.participantId}`}>
          <HeroTile
            label="KDA"
            value={`${focus.kills} / ${focus.deaths} / ${focus.assists}`}
            sub={
              <QualityValue
                tier={qualityTier(
                  "kda",
                  kdaValue(focus.kills, focus.deaths, focus.assists),
                  qualityMode(detail.game.queue_id),
                )}
              >
                {kdaRatio(focus.kills, focus.deaths, focus.assists)} KDA
              </QualityValue>
            }
          />
          {!remake && score != null && (
            <div className="min-w-0 rounded-card border border-lol-border/60 bg-black/45 px-4 py-3">
              <div className="font-display text-label font-bold uppercase tracking-widest text-lol-crimson-bright">
                Rift Rating
              </div>
              <div className="mt-1 font-display text-headline font-bold leading-none tabular-nums text-lol-text-bright">
                {own ? (
                  <ScoreBreakdownTrigger
                    score={score}
                    badge={badge ?? null}
                    gameId={detail.game.game_id}
                    account={account}
                  />
                ) : (
                  <span className={`rounded-tile px-2 py-0.5 ${scorePillClass(score)}`}>
                    <CountUp value={score.toFixed(0)} />
                  </span>
                )}
              </div>
              <div className="mt-1.5 min-h-4 text-caption text-lol-text">{badge ?? ""}</div>
            </div>
          )}
        </div>
      </SplashHero>
      <nav aria-label="Players" className="flex flex-wrap items-start gap-x-8 gap-y-3">
        {teams.map((team, i) => {
          const side = players.filter((p) => teamOf(p) === team);
          return (
            <div key={team} className="flex flex-col gap-1.5">
              <span
                className={`text-label font-bold uppercase tracking-widest ${side.some((p) => p.win) ? "text-lol-win" : "text-lol-loss-text"}`}
              >
                {team === teamOf(home)
                  ? "Your team"
                  : teams.length > 2
                    ? `Team ${i + 1}`
                    : "Opponents"}
              </span>
              <div className="flex gap-1.5">
                {side.map((p) => (
                  <button
                    key={p.participantId}
                    type="button"
                    aria-pressed={p.participantId === focus.participantId}
                    aria-label={p.summonerName}
                    title={`${p.summonerName} · ${getChampionName(champData, p.championId)}`}
                    onClick={() => onFocus(p.participantId)}
                    className={`rounded-tile border-2 p-0.5 transition-[opacity,border-color] duration-200 ${
                      p.participantId === focus.participantId
                        ? "border-lol-crimson"
                        : "border-transparent opacity-60 hover:opacity-100"
                    }`}
                  >
                    <ChampionIcon championId={p.championId} size={40} className="rounded-tile" />
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </nav>
    </div>
  );
}
