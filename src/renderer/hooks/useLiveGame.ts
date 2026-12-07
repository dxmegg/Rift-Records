import { useEffect, useState } from "react";
import type { LiveGameData, LiveSessionData } from "../../shared/api";
import { useLcuStatus } from "./useLcuStatus";

const POLL_MS = 2_000;

export function useLiveGame(
  includeScoreboard = true,
  enabled = true,
): {
  game: LiveGameData | null;
  session: LiveSessionData | null;
} {
  const status = useLcuStatus();
  const [data, setData] = useState<{
    game: LiveGameData | null;
    session: LiveSessionData | null;
  }>({ game: null, session: null });

  useEffect(() => {
    if (!enabled || status === "disconnected" || status === "connecting") {
      setData({ game: null, session: null });
      return;
    }

    let cancelled = false;
    const tick = async () => {
      try {
        const [game, session] = await Promise.all([
          includeScoreboard ? window.api.getLiveGame() : null,
          window.api.getLiveSession(),
        ]);
        if (!cancelled) setData({ game, session });
      } catch {
        // The client can leave a phase while its endpoint is still in flight.
        if (!cancelled) setData({ game: null, session: null });
      }
    };

    void tick();
    const handle = window.setInterval(tick, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(handle);
    };
  }, [status, includeScoreboard, enabled]);

  return data;
}
