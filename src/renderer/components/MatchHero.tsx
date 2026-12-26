import type { ReactNode } from "react";
import type { MatchDetail, ParsedParticipant } from "../../shared/api";
import { qualityMode } from "../../shared/queues";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { formatMatchLength, formatFullDate, goldTurn, formatPatch, kdaRatio } from "../lib/format";
import { heroSentence, scoreOf, sidesOf, sum, teamOf } from "../lib/matchPlayers";
import { kdaValue, qualityTier } from "../lib/quality";
import { CountUp } from "./CountUp";
import { queueLabel } from "./QueueSelect";
import { QualityValue } from "./QualityValue";
import { SplashHero } from "./SplashHero";
import { ScoreBreakdownTrigger } from "./ScoreBreakdownTooltip";

// Banner of the match page: team score, one sentence on the fight, and the picked player's
// KDA and rating over the splash art. The art sits on the right and fades into the card.
export function MatchHero({
  detail,
  players,
  home,
  focus,
  account,
  onBack,
  children,
}: {
  detail: MatchDetail;
  players: ParsedParticipant[];
  home: ParsedParticipant | undefined;
  focus: ParsedParticipant;
  account: string | undefined;
  onBack: () => void;
  children?: ReactNode;
}) {
  const champData = useChampionData();
  const remake = !!detail.game.is_remake;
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
  return (
    <SplashHero championId={focus.championId}>
      <div className="flex min-w-0 flex-col gap-6 pt-3 lg:col-span-2">
        <button
          type="button"
          onClick={onBack}
          className="w-fit rounded-item border border-line bg-black/45 px-3.5 py-1.5 text-nav font-medium text-lol-text-bright backdrop-blur transition-colors hover:bg-card-active"
        >
          ← Back
        </button>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body text-lol-text-bright">
          <span>{queueLabel(detail.game.queue_id)}</span>
          {detail.game.game_version && <span>· Patch {formatPatch(detail.game.game_version)}</span>}
          <span className="tabular-nums">· {formatMatchLength(detail.game.game_duration)}</span>
          <span>· {formatFullDate(detail.game.game_creation)}</span>
          {detail.surrender && !remake && <span>· Surrender</span>}
          {detail.goldSwing != null && (
            <span className={focus.win ? "text-lol-win" : "text-lol-loss-text"}>
              · {goldTurn(!!focus.win, detail.goldSwing)}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div className="min-w-0">
            <h1 className="text-[length:var(--rr-display)] font-[650] leading-[1.06] tracking-[-0.065em] text-lol-text-bright">
              {result}
            </h1>
            {kills.length === 2 && (
              <div className="mt-5 flex items-baseline gap-4 tabular-nums">
                <span className="text-body font-medium text-lol-text-bright">Team kills</span>
                <span className="text-[clamp(28px,2.1vw,48px)] font-semibold text-lol-assist">
                  <CountUp value={kills[0]} />
                </span>
                <span className="text-lol-text/60">:</span>
                <span className="text-[clamp(28px,2.1vw,48px)] font-semibold text-lol-loss-text">
                  <CountUp value={kills[1]} />
                </span>
              </div>
            )}
            {sentence && (
              <p className="mt-2.5 max-w-[46rem] text-stat-label text-lol-text-bright">
                {sentence}
              </p>
            )}
          </div>
          <div className="flex items-center gap-4 rounded-panel border border-white/10 bg-bg-base/80 px-5 py-4 backdrop-blur-sm">
            <div>
              <div className="text-body font-semibold text-lol-text-bright">
                {champion} ·{" "}
                {focus.skinName && focus.skinName !== champion && `${focus.skinName} · `}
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
              <div className="mt-1 min-w-[12ch] text-[clamp(26px,2.3vw,44px)] font-[615] leading-none tracking-[-0.04em] tabular-nums text-lol-text-bright">
                {focus.kills} / <span className="text-lol-loss-text">{focus.deaths}</span> /{" "}
                {focus.assists}
              </div>
            </div>
            {!remake && score != null && (
              <div
                className="grid size-[58px] place-items-center rounded-full text-[22px] font-bold text-lol-text-bright"
                style={{
                  background: `conic-gradient(var(--theme-assist) ${score}%, rgba(255,255,255,0.1) 0)`,
                }}
              >
                <span className="grid size-[48px] place-items-center rounded-full bg-bg-base">
                  {own ? (
                    <ScoreBreakdownTrigger
                      plain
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
        </div>
        {children}
      </div>
    </SplashHero>
  );
}
