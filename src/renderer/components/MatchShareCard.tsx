import {
  getAugmentName,
  getChampionName,
  getItemName,
  useAugmentData,
  useChampionData,
  useItemData,
} from "../hooks/useChampions";
import { formatKDA, formatMatchLength, formatPatch } from "../lib/format";
import AugmentIcon from "./AugmentIcon";
import ChampionIcon from "./ChampionIcon";
import ItemIcon from "./ItemIcon";
import { queueLabel } from "./QueueSelect";
import { ShareStats } from "./ShareImage";

export function MatchShareCard({
  championId,
  queueId,
  patch,
  duration,
  result,
  kda,
  items,
  augments,
}: {
  championId: number;
  queueId: number;
  patch: string | null | undefined;
  duration: number;
  result: "Remake" | "Victory" | "Defeat";
  kda: [number, number, number];
  items: number[];
  augments: number[];
}) {
  const champions = useChampionData();
  const itemData = useItemData(patch);
  const augmentData = useAugmentData(patch);
  return (
    <>
      <div className="flex items-center gap-3">
        <ChampionIcon championId={championId} size={48} />
        <div className="min-w-0">
          <div className="text-caption text-lol-text">
            {queueLabel(queueId)}
            {patch && ` · Patch ${formatPatch(patch)}`}
          </div>
          <div className="text-section font-bold text-lol-text-bright">
            {getChampionName(champions, championId)}
          </div>
        </div>
      </div>
      <ShareStats
        stats={[
          { label: "Result", value: result },
          { label: "K / D / A", value: formatKDA(...kda) },
          { label: "Duration", value: formatMatchLength(duration) },
        ]}
      />
      {items.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-caption text-lol-text">Final items</div>
          <ul className="grid grid-cols-2 gap-1">
            {items.map((id, slot) => (
              <li key={slot} className="flex min-w-0 items-center gap-2 text-caption">
                <ItemIcon itemId={id} patch={patch} size={22} tip={false} />
                <span className="min-w-0">{getItemName(itemData, id)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {augments.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-caption text-lol-text">Augments</div>
          <ul className="grid grid-cols-2 gap-1">
            {augments.map((id, slot) => (
              <li key={slot} className="flex min-w-0 items-center gap-2 text-caption">
                <AugmentIcon augmentId={id} patch={patch} size={22} tip={false} />
                <span className="min-w-0">{getAugmentName(augmentData, id)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
