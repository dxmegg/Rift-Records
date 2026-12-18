import type { CSSProperties } from "react";
import type { MatchDetail, ParsedParticipant } from "../../shared/api";
import { qualityMode } from "../../shared/queues";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { CHAMPION_CENTERED_URL } from "../lib/constants";
import { formatDuration, formatFullDate, kdaRatio } from "../lib/format";
import { heroSentence, scoreOf, sidesOf, sum, teamOf } from "../lib/matchPlayers";
import { kdaValue, qualityTier } from "../lib/quality";
import { CountUp } from "./CountUp";
import { queueLabel } from "./QueueSelect";
import { QualityValue } from "./QualityValue";
import { ScoreBreakdownTrigger } from "./ScoreBreakdownTooltip";

// Banner of the match page: team score, one sentence on the fight, and the picked player's
// KDA and rating over the splash art. The art sits on the right and fades into the card.
export function MatchHero({
  detail,
  players,
  home,
  focus,
  account,
}: {
  detail: MatchDetail;
  players: ParsedParticipant[];
  home: ParsedParticipant | undefined;
  focus: ParsedParticipant;
  account: string | undefined;
}) {
  const champData = useChampionData();
  const remake = !!detail.game.is_remake;
  const key = champData[focus.championId]?.key;
  const sides = sidesOf(players, home);
  const kills = sides.map((side) =>
    sum(
      players.filter((p) => teamOf(p) === side),
      (p) => p.kills,
    ),
  );
  const champion = getChampionName(champData, focus.championId);
  const sentence = heroSentence(players, home, focus, champion);
  const score = scoreOf(focus);
  const own = !!home && focus.participantId === home.participantId;
  const result = remake ? "Remake" : focus.win ? "Victory" : "Defeat";
  const fade: CSSProperties = {
    maskImage: "linear-gradient(to left, #000 45%, transparent)",
    WebkitMaskImage: "linear-gradient(to left, #000 45%, transparent)",
  };

  return (
    <section className="relative isolate h-[190px] shrink-0 overflow-hidden rounded-card border border-lol-border bg-lol-card">
      {key && (
        <img
          key={key}
          src={CHAMPION_CENTERED_URL(key)}
          alt=""
          style={fade}
          className="page-enter absolute right-0 top-0 -z-10 h-full w-[68%] object-cover object-[50%_18%] opacity-90"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
      <div className="flex h-full flex-col justify-between p-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-lol-text">
          <span
            className={`rounded-tile px-2.5 py-1 font-semibold ${
              remake
                ? "bg-white/[0.08] text-lol-text-bright"
                : focus.win
                  ? "bg-lol-win/20 text-lol-win"
                  : "bg-lol-loss/20 text-lol-loss-text"
            }`}
          >
            {result}
          </span>
          <span>{queueLabel(detail.game.queue_id)}</span>
          {detail.game.game_version && <span>· Patch {detail.game.game_version}</span>}
          <span className="tabular-nums">· {formatDuration(detail.game.game_duration)}</span>
          <span>· {formatFullDate(detail.game.game_creation)}</span>
        </div>
        <div>
          {kills.length === 2 ? (
            <div className="flex items-baseline gap-4 font-display text-[76px] font-bold leading-none tabular-nums">
              <span className="text-lol-assist">
                <CountUp value={kills[0]} />
              </span>
              <span className="text-[44px] text-lol-text/60">:</span>
              <span className="text-lol-loss-text">
                <CountUp value={kills[1]} />
              </span>
            </div>
          ) : (
            <div className="font-display text-display font-bold leading-none text-lol-text-bright">
              {champion}
            </div>
          )}
          {sentence && (
            <p className="mt-2.5 max-w-[34rem] text-body text-lol-text-bright">{sentence}</p>
          )}
        </div>
      </div>
      <div className="absolute bottom-5 right-6 flex items-center gap-4 rounded-card border border-white/10 bg-black/60 px-4 py-3 backdrop-blur-sm">
        <div>
          <div className="font-display text-[30px] font-bold leading-none tabular-nums text-lol-text-bright">
            {focus.kills} / <span className="text-lol-loss-text">{focus.deaths}</span> /{" "}
            {focus.assists}
          </div>
          <div className="mt-1 text-caption text-lol-text">
            {champion} ·{" "}
            <QualityValue
              tier={qualityTier(
                "kda",
                kdaValue(focus.kills, focus.deaths, focus.assists),
                qualityMode(detail.game.queue_id),
              )}
            >
              {kdaRatio(focus.kills, focus.deaths, focus.assists)} KDA
            </QualityValue>
          </div>
        </div>
        {!remake && score != null && (
          <div
            className="grid size-[58px] place-items-center rounded-full font-display text-[22px] font-bold text-lol-text-bright"
            style={{
              background: `conic-gradient(var(--theme-assist) ${score}%, rgba(255,255,255,0.1) 0)`,
            }}
          >
            <span className="grid size-[48px] place-items-center rounded-full bg-bg-base">
              {own ? (
                <ScoreBreakdownTrigger
                  score={score}
                  badge={focus.score_badge ?? null}
                  gameId={detail.game.game_id}
                  account={account}
                />
              ) : (
                <CountUp value={score.toFixed(0)} />
              )}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
