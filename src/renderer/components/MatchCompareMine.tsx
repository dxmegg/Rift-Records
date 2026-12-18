import { EmptyState } from "./EmptyState";
import { Panel } from "./Panel";
import ScorePartsCard from "./ScorePartsCard";

// Every part of the rating of the picked player against the other games on the same champion
// (per minute, so a short game is not punished). ScorePartsCard shows the game count.
export function MatchCompareMine({
  gameId,
  participantId,
  account,
  remake,
}: {
  gameId: number;
  participantId: number;
  account: string | undefined;
  remake: boolean;
}) {
  return (
    <Panel variant="tile" className="max-w-3xl">
      {remake ? (
        <EmptyState text="Remake: no rating to compare." />
      ) : (
        <ScorePartsCard gameId={gameId} participantId={participantId} account={account} />
      )}
    </Panel>
  );
}
