import { useState } from "react";
import type { MatchDetail } from "../../shared/api";
import type { TradeOffer } from "../../shared/match-extras";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { FilterChip } from "./FilterChip";
import { MatchHeading } from "./MatchHeading";

function Clips({ gameId, clips }: { gameId: number; clips: string[] }) {
  const [error, setError] = useState("");
  return (
    <section className="flex flex-col gap-3">
      <MatchHeading title="Clips." note="Opens in your video player" />
      <div className="flex flex-wrap gap-2">
        {clips.map((name, i) => (
          <FilterChip
            key={name}
            title={name}
            onClick={async () => setError(await window.api.openClip(gameId, name))}
          >
            Clip {i + 1}
          </FilterChip>
        ))}
      </div>
      {error && <p className="text-caption text-warning">{error}</p>}
    </section>
  );
}

function Trades({ offers }: { offers: TradeOffer[] }) {
  const champData = useChampionData();
  return (
    <section className="flex flex-col gap-3">
      <MatchHeading title="Champion select." note="Trade offers to and from you" />
      <ul className="flex flex-col gap-1 rounded-panel bg-lol-card px-6 py-4 text-body text-lol-text-bright">
        {offers.map((offer, i) => {
          const mine = getChampionName(champData, offer.myChampionId);
          const theirs = getChampionName(champData, offer.theirChampionId);
          const what = offer.kind === "champion" ? "a champion trade" : "a pick order swap";
          return (
            <li key={i}>
              {offer.sentByMe
                ? `You (${mine}) offered ${what} to ${theirs}`
                : `${theirs} offered you (${mine}) ${what}`}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// Renders nothing for a game without clips or trade offers
export function MatchExtras({ detail }: { detail: MatchDetail }) {
  return (
    <>
      {!!detail.clips?.length && <Clips gameId={detail.game.game_id} clips={detail.clips} />}
      {!!detail.trades?.length && <Trades offers={detail.trades} />}
    </>
  );
}
