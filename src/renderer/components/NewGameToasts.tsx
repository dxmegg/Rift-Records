import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Toaster } from "./ui/sonner";
import { notify } from "../lib/notifications";
import { queueLabel } from "./QueueSelect";
import { getChampionName, useChampionData } from "../hooks/useChampions";

// How long a note stays once the window is in front of the user
const SEEN_MS = 8_000;

// A window in the tray or behind the game has not been seen, however long ago the note came
const inFront = () => document.visibilityState === "visible" && document.hasFocus();

// A small corner note when a game arrives on its own (after a game or by the poll). It waits,
// however long, until the window is in front, and only then goes away by itself.
export function NewGameToasts() {
  // Read through refs: the note's lifetime must not restart with every page change
  const navigateNow = useNavigate();
  const championsNow = useChampionData();
  const navigate = useRef(navigateNow);
  const champions = useRef(championsNow);
  useEffect(() => {
    navigate.current = navigateNow;
    champions.current = championsNow;
  });

  useEffect(() => {
    const unseen = new Set<string | number>();
    const timers = new Set<ReturnType<typeof setTimeout>>();

    const leaveSoon = () => {
      if (!inFront() || unseen.size === 0) return;
      const ids = [...unseen];
      unseen.clear();
      const timer = setTimeout(() => {
        timers.delete(timer);
        for (const id of ids) toast.dismiss(id);
      }, SEEN_MS);
      timers.add(timer);
    };

    const show = (
      title: string,
      description: string | undefined,
      path: string,
      championId?: number,
    ) => {
      // Its own corner note below, which waits until the window is in front
      notify({ title, description, path, championId }, false);
      const id = toast(title, {
        description,
        duration: Infinity,
        closeButton: true,
        action: { label: "Open", onClick: () => navigate.current(path) },
      });
      unseen.add(id);
      leaveSoon();
    };

    const off = window.api.onGamesUpdated(({ added }) => {
      if (added.length > 1) {
        show(`${added.length} new games added`, undefined, "/match-history");
        return;
      }
      if (added.length === 0) return;
      const gameId = added[0];
      window.api
        .getMatchDetail(gameId)
        .then((detail) => {
          if (!detail) return;
          const { game, stats } = detail;
          if (!stats) {
            show("New game added", undefined, `/match/${gameId}`);
            return;
          }
          const parts = [
            queueLabel(game.queue_id),
            getChampionName(champions.current, stats.champion_id),
            game.is_remake ? "Remake" : stats.win ? "Win" : "Loss",
          ];
          show("New game added", parts.join(" · "), `/match/${gameId}`, stats.champion_id);
        })
        .catch((err: unknown) => {
          // The game is stored either way; the note just goes without its details
          console.warn("New game toast: no details for", gameId, err);
          show("New game added", undefined, `/match/${gameId}`);
        });
    });

    window.addEventListener("focus", leaveSoon);
    document.addEventListener("visibilitychange", leaveSoon);
    return () => {
      off();
      window.removeEventListener("focus", leaveSoon);
      document.removeEventListener("visibilitychange", leaveSoon);
      for (const timer of timers) clearTimeout(timer);
    };
  }, []);

  return <Toaster />;
}
