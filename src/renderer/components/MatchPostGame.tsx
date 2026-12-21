import { useState } from "react";
import type { ReactNode } from "react";
import { FilterChip } from "./FilterChip";
import { MatchHeading } from "./MatchHeading";
import type { ParsedParticipant } from "../../shared/api";
import { formatNumber } from "../lib/format";
import { getChampionName, useChampionData } from "../hooks/useChampions";

type Data = Record<string, any>;

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-panel bg-lol-card px-6 py-10 [overflow-wrap:anywhere]">
      <div className="mb-4 text-[clamp(18px,1.1vw,22px)] font-semibold text-lol-text-bright">
        {title}
      </div>
      <div className="space-y-3 text-[clamp(16px,0.93vw,19px)] leading-relaxed tabular-nums text-lol-text-bright">
        {children}
      </div>
    </div>
  );
}

const CHALLENGES_SHOWN = 5;

// What the client only offers after a game: grades, mastery, honor, challenges
export function MatchPostGame({
  data,
  players,
}: {
  data: Record<string, unknown> | undefined;
  players: ParsedParticipant[];
}) {
  const champData = useChampionData();
  const [showAll, setShowAll] = useState(false);
  const post = (data ?? {}) as Data;
  const mastery = post.mastery_updates;
  const honor: Data[] = post.honor ?? [];
  const challenges: Data[] = post.challenge_changes ?? [];
  const counters: Data[] = post.counters ?? [];
  const statstones = Object.entries((post.statstones ?? {}) as Data).filter(
    ([, v]) => Array.isArray(v) && v.length > 0,
  );
  const name = (puuid: string) =>
    players.find((p) => p.puuid === puuid)?.summonerName ?? "Unknown player";
  if (Object.keys(post).length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <MatchHeading title="After the game." />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-5">
        {mastery && (
          <Block title="Grade and mastery">
            <div className="text-section font-semibold text-lavender">
              Grade {mastery.grade || "—"}
            </div>
            <div>+{formatNumber(mastery.pointsGained ?? 0)} points</div>
            <div>Mastery level {mastery.level}</div>
            <div>Marks earned: {mastery.tokensEarned ?? 0}</div>
            <div>Points to next level: {mastery.pointsUntilNextLevelAfterGame}</div>
          </Block>
        )}
        {mastery?.memberGrades?.length > 0 && (
          <Block title="Team grades">
            {mastery.memberGrades.map((g: Data) => (
              <div key={g.puuid}>
                {name(g.puuid)} ({getChampionName(champData, g.championId)}): {g.grade}
              </div>
            ))}
          </Block>
        )}
        {(honor.length > 0 || post.honor_profile) && (
          <Block title="Honor">
            {post.honor_profile && <div>Honor level {post.honor_profile.honorLevel}</div>}
            {honor.map((h) => (
              <div key={h.puuid}>Honored by {name(h.puuid)}</div>
            ))}
          </Block>
        )}
        {challenges.length > 0 && (
          <Block title="Challenges">
            {(showAll ? challenges : challenges.slice(0, CHALLENGES_SHOWN)).map((c) => (
              <div key={c.id}>
                {c.name}: +{formatNumber(c.after - c.before)}
                {c.level !== c.levelBefore ? ` (now ${c.level})` : ""}
              </div>
            ))}
          </Block>
        )}
        {showAll && statstones.length > 0 && (
          <Block title="Statstones">
            {statstones.map(([key, value]) => (
              <div key={key}>
                {key}: {(value as unknown[]).length}
              </div>
            ))}
          </Block>
        )}
        {showAll && counters.length > 0 && (
          <Block title="Mayhem counters after the game">
            {counters.map((c) => (
              <div key={c.name}>
                {c.name.replace("KIWI ", "")}: {formatNumber(c.value)}
              </div>
            ))}
          </Block>
        )}
      </div>
      {(challenges.length > CHALLENGES_SHOWN || statstones.length > 0 || counters.length > 0) && (
        <FilterChip className="w-full !rounded-inner" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show less" : "Show all"}
        </FilterChip>
      )}
    </section>
  );
}
