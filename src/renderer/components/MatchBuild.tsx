import type { ReactNode } from "react";
import type { ParsedParticipant, TimelineData } from "../../shared/api";
import {
  levelTimes,
  purchaseOrder,
  runeStatLines,
  skillOrder,
  usedItems,
} from "../../shared/match-build";
import { getItemName, useAugmentData, useItemData, useRuneData } from "../hooks/useChampions";
import { formatDuration, formatNumber } from "../lib/format";
import AugmentIcon, { getAugmentRarityLabel } from "./AugmentIcon";
import { EmptyState } from "./EmptyState";
import ItemIcon from "./ItemIcon";
import { MatchHeading } from "./MatchHeading";
import RiotText from "./RiotText";
import { RuneSetupGrid } from "./RuneSetup";
import RuneTip from "./RuneTip";
import SummonerSpellIcon from "./SummonerSpellIcon";

const RARITY_TEXT: Record<string, string> = {
  kSilver: "text-lol-text",
  kGold: "text-lol-gold-light",
  kPrismatic: "text-lol-violet",
};

function Section({
  title,
  note,
  grow,
  children,
}: {
  title: string;
  note?: string;
  // Takes the height left in its column, so both columns end together
  grow?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`flex min-w-0 flex-col gap-3 ${grow ? "flex-1" : ""}`}>
      <MatchHeading title={title} note={note} />
      <div className="flex-1 rounded-card border border-lol-border bg-lol-card p-5">{children}</div>
    </section>
  );
}

function AugmentCard({
  augmentId,
  patch,
}: {
  augmentId: number;
  patch: string | null | undefined;
}) {
  const aug = useAugmentData(patch)[augmentId];
  const rarity = getAugmentRarityLabel(aug?.rarity ?? "");
  return (
    <div className="flex gap-3 rounded-tile border border-lol-border/60 bg-black/20 p-3">
      <AugmentIcon augmentId={augmentId} size={48} patch={patch} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-body font-semibold text-lol-text-bright">
            {aug?.name || `Augment ${augmentId}`}
          </span>
          {rarity && (
            <span className={`text-caption ${RARITY_TEXT[aug?.rarity ?? ""] ?? "text-lol-text"}`}>
              {rarity}
            </span>
          )}
        </div>
        <div className="mt-0.5 line-clamp-3 text-caption text-lol-text">
          {aug?.desc ? <RiotText markup={aug.desc} /> : "No description available."}
        </div>
      </div>
    </div>
  );
}

// Final items, the order they were bought in, augments or runes, spells and skill order
export function MatchBuild({
  focus,
  patch,
  timeline,
  timelineLoading,
  showAugments,
}: {
  focus: ParsedParticipant;
  patch: string | null | undefined;
  timeline: TimelineData | null | undefined;
  timelineLoading: boolean;
  showAugments: boolean;
}) {
  const runeData = useRuneData();
  const itemData = useItemData(patch);
  const items = focus.items.filter((id) => id > 0);
  const buys = timeline ? purchaseOrder(timeline.events, focus.participantId) : [];
  const skills = timeline ? skillOrder(timeline.events, focus.participantId) : [];
  const levels = timeline ? levelTimes(timeline.events, focus.participantId) : new Map();
  // Items the game data does not name are hidden internals
  const used = timeline
    ? usedItems(timeline.events, focus.participantId).filter((u) => itemData[u.itemId])
    : [];
  const transforms =
    timeline?.events.filter(
      (e) => e.event_type === "CHAMPION_TRANSFORM" && e.participant_id === focus.participantId,
    ) ?? [];
  const runeLines = focus.runeIds.flatMap((id) => {
    const values = focus.runeStats?.[id];
    const texts = runeData[id]?.statTexts;
    if (!values || !texts) return [];
    const lines = runeStatLines(texts, values, formatNumber);
    return lines.length > 0 ? [{ id, lines }] : [];
  });
  // Purchases a minute apart or less belong to one visit to the shop
  const visits: (typeof buys)[] = [];
  for (const buy of buys) {
    const visit = visits.at(-1);
    if (visit && buy.ms - visit[0].ms < 60_000) visit.push(buy);
    else visits.push([buy]);
  }
  const noTimeline = timelineLoading
    ? "Loading timeline..."
    : "No timeline saved for this game, so there is no purchase or skill order.";

  return (
    <div className="grid grid-cols-1 items-stretch gap-x-5 gap-y-8 @min-[1000px]:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-8">
        <Section title="Items." note="At the end of the game">
          {items.length === 0 ? (
            <EmptyState text="No items stored for this player." />
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              {items.map((id, i) => (
                <ItemIcon key={`${id}-${i}`} itemId={id} size={56} patch={patch} />
              ))}
              <span className="mx-2 h-10 w-px bg-lol-border" />
              {[focus.spell1Id, focus.spell2Id].map((spell, i) => (
                <SummonerSpellIcon key={i} spellId={spell} size={48} />
              ))}
              {!!focus.roleItem && itemData[focus.roleItem] && (
                <>
                  <span className="mx-2 h-10 w-px bg-lol-border" />
                  <ItemIcon itemId={focus.roleItem} size={48} patch={patch} />
                  <span className="text-caption text-lol-text">Role item</span>
                </>
              )}
            </div>
          )}
        </Section>
        <Section title="Purchase order." note="Faded items were sold" grow>
          {visits.length === 0 ? (
            <EmptyState text={noTimeline} />
          ) : (
            <ol className="flex flex-wrap gap-3">
              {visits.map((visit, i) => (
                <li
                  key={i}
                  className="rounded-tile border border-lol-border/60 bg-black/20 px-2.5 py-2"
                >
                  <div className="mb-1.5 font-mono text-caption tabular-nums text-lol-text">
                    {formatDuration(Math.round(visit[0].ms / 1000))}
                  </div>
                  <div className="flex gap-1.5">
                    {visit.map((buy, j) => (
                      <span
                        key={j}
                        title={`${buy.sold ? "Sold: " : ""}${getItemName(itemData, buy.itemId)}`}
                        className={buy.sold ? "opacity-35 grayscale" : ""}
                      >
                        <ItemIcon itemId={buy.itemId} size={44} patch={patch} />
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Section>
        {used.length > 0 && (
          <Section title="Used up or changed." note="Left the inventory without a purchase">
            <ol className="flex flex-wrap gap-2.5">
              {used.map((u, i) => (
                <li
                  key={i}
                  title={getItemName(itemData, u.itemId)}
                  className="flex flex-col items-center gap-1"
                >
                  <ItemIcon itemId={u.itemId} size={36} patch={patch} />
                  <span className="font-mono text-caption tabular-nums text-lol-text">
                    {formatDuration(Math.round(u.ms / 1000))}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-8">
        {showAugments ? (
          <Section title="Augments." note={`${focus.augments.length} picked`}>
            {focus.augments.length === 0 ? (
              <EmptyState text="No augments stored for this player." />
            ) : (
              <div className="grid grid-cols-1 gap-3 @min-[1400px]:grid-cols-2">
                {focus.augments.map((id) => (
                  <AugmentCard key={id} augmentId={id} patch={patch} />
                ))}
              </div>
            )}
          </Section>
        ) : (
          <Section title="Runes.">
            <RuneSetupGrid
              runeIds={focus.runeIds}
              primaryStyle={focus.primaryStyle}
              secondaryStyle={focus.secondaryStyle}
              statShardIds={focus.statShardIds}
              runeData={runeData}
              version={patch}
            />
            {runeLines.length > 0 && (
              <ul className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
                {runeLines.map(({ id, lines }) => (
                  <li key={id} className="flex items-center gap-2.5 text-caption text-lol-text">
                    <RuneTip runeId={id} size={28} />
                    <span className="w-36 shrink-0 font-semibold text-lol-text-bright">
                      {runeData[id].name}
                    </span>
                    <span className="tabular-nums">{lines.join(" · ")}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}
        <Section
          title="Skill order."
          note="One letter per level, with the time it was reached"
          grow
        >
          {skills.length === 0 ? (
            <EmptyState text={noTimeline} />
          ) : (
            <ol className="flex flex-wrap gap-1.5">
              {skills.map((key, i) => (
                <li
                  key={i}
                  title={`Level ${i + 1}`}
                  className={`flex w-9 flex-col items-center rounded-tile border border-lol-border/60 py-1 ${
                    key === "R"
                      ? "bg-lol-gold/15 text-lol-gold"
                      : "bg-white/[0.04] text-lol-text-bright"
                  }`}
                >
                  <span className="text-caption tabular-nums text-lol-text">{i + 1}</span>
                  <span className="font-display text-title font-bold">{key}</span>
                  {levels.has(i + 1) && (
                    <span className="font-mono text-caption tabular-nums text-lol-text">
                      {formatDuration(Math.round(levels.get(i + 1) / 1000))}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}
          {transforms.map((e) => (
            <p key={e.event_index} className="mt-3 text-body text-lol-text">
              Transformed ({e.transform_type?.toLowerCase() ?? "unknown form"}) at{" "}
              {formatDuration(Math.round(e.timestamp_ms / 1000))}
            </p>
          ))}
        </Section>
      </div>
    </div>
  );
}
