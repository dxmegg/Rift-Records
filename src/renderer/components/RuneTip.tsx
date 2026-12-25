import { useRuneData } from "../hooks/useChampions";
import GameTooltip from "./GameTooltip";
import HoverCard from "./HoverCard";
import RiotText from "./RiotText";
import RuneIcon from "./RuneIcon";

// A rune's icon with its name and rules text on hover
export default function RuneTip({ runeId, size }: { runeId: number; size: number }) {
  const rune = useRuneData()[runeId];
  return (
    <HoverCard
      rich
      width={360}
      content={
        rune ? (
          <GameTooltip
            title={rune.name}
            chip={rune.category === "keystone" ? "Keystone" : undefined}
          >
            <RiotText markup={rune.longDesc} />
          </GameTooltip>
        ) : null
      }
    >
      <RuneIcon runeId={runeId} path={rune?.icon} size={size} />
    </HoverCard>
  );
}
