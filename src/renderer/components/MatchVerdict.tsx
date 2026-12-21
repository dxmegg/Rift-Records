import { readRating } from "../../shared/opScore";
import { COMPONENT_LABELS, ordinal } from "./ScoreBreakdownTooltip";

export interface VerdictParts {
  good?: { label: string; rank: number; size: number };
  bad?: { label: string; lost: number };
}

// What went well and what cost points, from the stored rating
export function verdictParts(
  owner: { score_breakdown_json?: string | null },
  lobby: number,
): VerdictParts | null {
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
  return {
    good: good && { label: COMPONENT_LABELS[good.key], rank: good.rank ?? 1, size },
    bad: worst && lost > 0 ? { label: COMPONENT_LABELS[worst.key], lost } : undefined,
  };
}

// Plain sentences on what went well and what cost points
export function Verdict({
  owner,
  lobby,
  wide,
}: {
  owner: { score_breakdown_json?: string | null };
  lobby: number;
  // Tiles side by side with room to breathe, for the match page
  wide?: boolean;
}) {
  const parts = verdictParts(owner, lobby);
  if (!parts) return null;
  const { good, bad } = parts;
  return (
    <div
      className={`flex flex-col leading-snug ${wide ? "@min-[700px]:grid @min-[700px]:grid-cols-2 gap-3 text-title" : "gap-2 text-[15px]"}`}
    >
      {good && (
        <p
          className={`rounded-card border border-lol-win/40 bg-lol-win/10 text-lol-text-bright ${wide ? "px-5 py-4" : "px-3 py-2"}`}
        >
          <b className="text-lol-win">Went well:</b> {good.label}, {ordinal(good.rank)} of{" "}
          {good.size} in this match.
        </p>
      )}
      {bad && (
        <p
          className={`rounded-card border border-lol-loss/40 bg-lol-loss/10 text-lol-text-bright ${wide ? "px-5 py-4" : "px-3 py-2"}`}
        >
          <b className="text-lol-loss-text">Cost the most:</b> {bad.label}, {bad.lost} points short
          of full credit.
        </p>
      )}
    </div>
  );
}
