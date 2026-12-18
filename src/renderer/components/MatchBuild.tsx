import type { ParsedParticipant, TimelineData } from "../../shared/api";
import { skillOrder } from "../../shared/match-build";
import { useRuneData } from "../hooks/useChampions";
import AugmentIcon from "./AugmentIcon";
import { EmptyState } from "./EmptyState";
import ItemIcon from "./ItemIcon";
import { Panel } from "./Panel";
import { RuneSetupGrid } from "./RuneSetup";
import SummonerSpellIcon from "./SummonerSpellIcon";
import { Title } from "./live/shared";

// Items, augments, runes, spells and skill order of the picked player
export function MatchBuild({
  focus,
  patch,
  timeline,
  showAugments,
}: {
  focus: ParsedParticipant;
  patch: string | null | undefined;
  timeline: TimelineData | null | undefined;
  showAugments: boolean;
}) {
  const runeData = useRuneData();
  const items = focus.items.filter((id) => id > 0);
  const skills = timeline ? skillOrder(timeline.events, focus.participantId) : [];
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <Panel variant="tile">
        <Title>Items</Title>
        {items.length === 0 ? (
          <EmptyState text="No items stored for this player." />
        ) : (
          <div className="flex flex-wrap gap-2">
            {items.map((id, i) => (
              <ItemIcon key={`${id}-${i}`} itemId={id} size={52} patch={patch} />
            ))}
          </div>
        )}
        <div className="mt-4 flex gap-2">
          {[focus.spell1Id, focus.spell2Id].map((spell, i) => (
            <SummonerSpellIcon key={i} spellId={spell} size={36} />
          ))}
        </div>
      </Panel>
      {showAugments ? (
        <Panel variant="tile">
          <Title>Augments</Title>
          {focus.augments.length === 0 ? (
            <EmptyState text="No augments stored for this player." />
          ) : (
            <div className="flex flex-col gap-2">
              {focus.augments.map((id) => (
                <AugmentIcon key={id} augmentId={id} size={44} showName patch={patch} />
              ))}
            </div>
          )}
        </Panel>
      ) : (
        <Panel variant="tile">
          <Title>Runes</Title>
          <RuneSetupGrid
            runeIds={focus.runeIds}
            primaryStyle={focus.primaryStyle}
            secondaryStyle={focus.secondaryStyle}
            statShardIds={focus.statShardIds}
            runeData={runeData}
            version={patch}
          />
        </Panel>
      )}
      {skills.length > 0 && (
        <Panel variant="tile" className="xl:col-span-2">
          <Title>Skill order</Title>
          <div className="flex flex-wrap gap-1">
            {skills.map((key, i) => (
              <span
                key={i}
                className="flex size-7 items-center justify-center rounded-tile bg-white/[0.06] font-display text-body font-bold text-lol-text-bright"
              >
                {key}
              </span>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}
