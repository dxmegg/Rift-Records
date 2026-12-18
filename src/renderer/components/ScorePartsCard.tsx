import { useIpc } from "../hooks/useIpc";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { formatNumber } from "../lib/format";
import { scopeLabel } from "./QueueSelect";
import type { ScoreParts } from "../../shared/api";

// Hover card of the score pill: each part of the rating as a slider among the same champion's
// other games. The line in the middle is the usual game; the dot is where this game stands.
const LABELS: Record<string, string> = {
  kda: "KDA",
  kp: "In on kills",
  dmg: "Damage a minute",
  taken: "Damage taken a minute",
  heal: "Healing a minute",
  gold: "Gold a minute",
  cc: "Crowd control",
  cs: "CS a minute",
  vision: "Vision a minute",
  obj: "Objectives",
};

const one = (v: number) => Number(v.toFixed(1)).toString();

function valueText(key: string, value: number): string {
  if (key === "kp" || key === "obj") return `${Math.round(value * 100)}%`;
  if (key === "cc") return `${one(value)}s`;
  if (key === "kda" || key === "cs" || key === "vision") return one(value);
  return formatNumber(Math.round(value));
}

// Near the middle the game is just usual, so it stays grey instead of claiming good or bad
const tone = (percent: number) =>
  percent >= 65 ? "bg-lol-win" : percent <= 35 ? "bg-lol-loss" : "bg-lol-text";

function Slider({ percent }: { percent: number }) {
  const color = tone(percent);
  return (
    <div className="relative mt-3 h-2 rounded-full bg-white/[0.08]">
      <div className="absolute -top-1.5 -bottom-1.5 left-1/2 w-px bg-lol-text/60" />
      <div
        className={`absolute inset-y-0 rounded-full ${color}`}
        style={{ left: `${Math.min(percent, 50)}%`, width: `${Math.abs(percent - 50)}%` }}
      />
      <div
        className={`absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full ${color}`}
        style={{ left: `${percent}%` }}
      />
    </div>
  );
}

export default function ScorePartsCard({
  gameId,
  participantId,
  account,
}: {
  gameId: number;
  participantId?: number;
  account?: string;
}) {
  const { data, error } = useIpc<ScoreParts | null>(
    () => window.api.getScoreParts(gameId, participantId, account),
    [gameId, participantId, account],
  );
  const champions = useChampionData();
  if (!data) return <p className="p-1">{error ? "Comparison unavailable." : "Loading…"}</p>;
  const champion = getChampionName(champions, data.champion);
  // Named only when clearly better or worse than the usual game; the middle stays unjudged
  const byBelow = [...data.parts].sort((a, b) => b.below - a.below);
  const first = byBelow[0];
  const last = byBelow[byBelow.length - 1];
  const strongest = first && first.below >= 0.65 ? first : undefined;
  const weakest = last && last !== first && last.below <= 0.35 ? last : undefined;
  if (data.parts.length === 0)
    return <p className="p-1">Not enough {champion} games to compare yet.</p>;

  return (
    <div className="p-1 text-[14px]">
      <p className="text-[13px] font-semibold uppercase tracking-wide text-lol-text">
        Next to {formatNumber(data.games)} {champion} games
      </p>
      {(strongest || weakest) && (
        <p className="mt-2 text-[15px] leading-snug text-lol-text-bright">
          {strongest && (
            <>
              Strongest: <b className="text-lol-win">{LABELS[strongest.key] ?? strongest.key}</b>
              .{" "}
            </>
          )}
          {weakest && (
            <>
              Weakest: <b className="text-lol-loss-text">{LABELS[weakest.key] ?? weakest.key}</b>.
            </>
          )}
        </p>
      )}
      <ul className="mt-1">
        {data.parts.map((part) => {
          const percent = Math.round(part.below * 100);
          return (
            <li key={part.key} className="border-b border-lol-border/60 py-3 last:border-b-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[15px] font-medium text-lol-text-bright">
                  {LABELS[part.key] ?? part.key}
                </span>
                <span className="font-display text-[17px] font-extrabold tabular-nums text-lol-text-bright">
                  {valueText(part.key, part.value)}
                </span>
              </div>
              <Slider percent={percent} />
              <p className="mt-1.5 text-right text-[13px] tabular-nums">more than {percent}%</p>
            </li>
          );
        })}
      </ul>
      <p className="mt-1 text-[13px]">
        The line is the usual game. Everyone's recent {scopeLabel(data.queue)} games, measured per
        minute so game length does not matter.
      </p>
    </div>
  );
}
