import { readRating } from "../../shared/opScore";
import { COMPONENT_LABELS, ordinal } from "./ScoreBreakdownTooltip";

// Plain sentences on what went well and what cost points, from the stored rating
export function Verdict({
  owner,
  lobby,
}: {
  owner: { score_breakdown_json?: string | null };
  lobby: number;
}) {
  const breakdown = readRating(owner.score_breakdown_json);
  if (!breakdown) return null;
  const rows = breakdown.components.filter((c) => c.weight >= 0.5);
  const size = breakdown.lobbyRank?.size ?? lobby;
  const best = rows.filter((c) => c.rank != null).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))[0];
  const worst = [...rows].sort((a, b) => b.weight - b.points - (a.weight - a.points))[0];
  const lost = worst ? Math.round(worst.weight - worst.points) : 0;
  // Praise only a top 30% place, and blame only a real loss of points
  const good = best?.rank != null && best.rank <= Math.ceil(size * 0.3) ? best : undefined;
  if (!good && lost <= 0) return null;
  return (
    <div className="flex flex-col gap-2 text-[15px] leading-snug">
      {good && (
        <p className="rounded-card border border-lol-win/40 bg-lol-win/10 px-3 py-2 text-lol-text-bright">
          <b className="text-lol-win">Went well:</b> {COMPONENT_LABELS[good.key]},{" "}
          {ordinal(good.rank ?? 1)} of {size} in this match.
        </p>
      )}
      {worst && lost > 0 && (
        <p className="rounded-card border border-lol-loss/40 bg-lol-loss/10 px-3 py-2 text-lol-text-bright">
          <b className="text-lol-loss-text">Cost the most:</b> {COMPONENT_LABELS[worst.key]}, {lost}{" "}
          points short of full credit.
        </p>
      )}
    </div>
  );
}
