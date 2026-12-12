import { qualityColor, qualityTier, scoreClass } from "../lib/quality";
import { CountUp } from "./CountUp";

// The ring around a large Rift Rating (not for table cells): filled to the score in its step's colour
export function ScoreRing({ score }: { score: number }) {
  const color = qualityColor(qualityTier("score", score, null));
  return (
    <span
      className={`flex size-20 shrink-0 items-center justify-center rounded-full font-display text-display font-bold leading-none tabular-nums ${score >= 100 ? "record-frame-ring" : ""}`}
      style={{
        background: `radial-gradient(closest-side, var(--theme-card) 80%, transparent 82%), conic-gradient(${color} ${score}%, var(--theme-border) 0)`,
      }}
    >
      <span className={scoreClass(score)}>
        <CountUp value={score.toFixed(0)} />
      </span>
    </span>
  );
}
