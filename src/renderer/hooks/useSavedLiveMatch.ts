import { useEffect, useState } from "react";
import { isSavedLiveMatch } from "../lib/liveSession";

type SaveStatus = "waiting" | "late" | "saved";

export function useSavedLiveMatch(gameId: number | null): SaveStatus {
  const [result, setResult] = useState<{ gameId: number; status: SaveStatus } | null>(null);

  useEffect(() => {
    if (gameId === null) return;
    let active = true;
    const check = () => {
      void window.api
        .getMatchDetail(gameId)
        .then((detail) => {
          if (active && isSavedLiveMatch(gameId, detail?.game?.game_id)) {
            setResult({ gameId, status: "saved" });
          }
        })
        .catch(() => {
          // The match may not have been written yet. GamesUpdated will trigger another read.
        });
    };
    const unsubscribe = window.api.onGamesUpdated(({ added }) => {
      if (added.length === 0 || added.includes(gameId)) check();
    });
    check();
    const timeout = window.setTimeout(() => {
      setResult((previous) =>
        previous?.gameId === gameId && previous.status === "saved"
          ? previous
          : { gameId, status: "late" },
      );
    }, 60_000);
    return () => {
      active = false;
      unsubscribe();
      window.clearTimeout(timeout);
    };
  }, [gameId]);

  return result && result.gameId === gameId ? result.status : "waiting";
}
