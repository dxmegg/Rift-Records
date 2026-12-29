import { cn } from "@/lib/utils";
import { useAltPortraits } from "../hooks/useAltPortraits";
import { CHAMPION_ICON_URL } from "../lib/constants";
import { usesAltPortrait } from "../lib/portraits";
import altPortrait from "./ui/avatar-fallback.gif";

interface ChampionIconProps {
  championId: number;
  size?: number;
  className?: string;
}

export default function ChampionIcon({ championId, size = 40, className = "" }: ChampionIconProps) {
  const [alt] = useAltPortraits();
  const src = usesAltPortrait(championId, alt) ? altPortrait : CHAMPION_ICON_URL(championId);
  return (
    <span
      data-slot="avatar"
      style={{ width: size, height: size }}
      className={cn("relative inline-flex shrink-0 overflow-hidden rounded-full", className)}
    >
      <img
        key={src}
        src={src}
        alt=""
        decoding="async"
        className="size-full object-cover"
        onError={(event) => {
          event.currentTarget.style.visibility = "hidden";
        }}
      />
    </span>
  );
}
