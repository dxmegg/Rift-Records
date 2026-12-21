import type { ParsedParticipant } from "../../shared/api";
import { EmptyState } from "./EmptyState";
import { MatchHeading } from "./MatchHeading";
import { Verdict, verdictParts } from "./MatchVerdict";
import ScorePartsCard from "./ScorePartsCard";

// Every part of the rating of the picked player against the other games on the same champion
// (per minute, so a short game is not punished). ScorePartsCard shows the game count.
export function MatchCompareMine({
  gameId,
  focus,
  lobby,
  account,
  remake,
}: {
  gameId: number;
  focus: ParsedParticipant;
  lobby: number;
  account: string | undefined;
  remake: boolean;
}) {
  if (remake) return <EmptyState text="Remake: no rating to compare." />;
  return (
    <div className="flex flex-col gap-8">
      {verdictParts(focus, lobby) && (
        <section className="flex flex-col gap-3">
          <MatchHeading title="In short." />
          <Verdict wide owner={focus} lobby={lobby} />
        </section>
      )}
      <ScorePartsCard page gameId={gameId} participantId={focus.participantId} account={account} />
    </div>
  );
}
