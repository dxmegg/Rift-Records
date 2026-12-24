import { useId } from "react";

// The tier medal Achievements and Challenges share; flat and faded until a tier is earned
export function Medal({
  color,
  earned,
  size = 52,
}: {
  color: string;
  earned: boolean;
  size?: number;
}) {
  const fill = useId();
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity={earned ? 0.45 : 0.14} />
          <stop offset="1" stopColor={color} stopOpacity={0.06} />
        </linearGradient>
      </defs>
      <path
        d="M24 2 43 13v22L24 46 5 35V13Z"
        fill={`url(#${fill})`}
        stroke={color}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* inner rim */}
      <path
        d="M24 7 38.7 15.5v17L24 41 9.3 32.5v-17Z"
        fill="none"
        stroke={color}
        strokeOpacity={earned ? 0.45 : 0.2}
      />
      {/* cut gem: four facets lit from the top left */}
      <g fill={color} opacity={earned ? 1 : 0.35}>
        <path d="M24 11 14 24h10Z" />
        <path d="M24 11 34 24H24Z" fillOpacity={0.8} />
        <path d="M14 24 24 37V24Z" fillOpacity={0.68} />
        <path d="M34 24 24 37V24Z" fillOpacity={0.48} />
      </g>
      {earned && <path d="M24 11 14 24h10Z" fill="white" fillOpacity={0.35} />}
    </svg>
  );
}
