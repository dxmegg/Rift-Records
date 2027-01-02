import { useLayoutEffect, useRef, useState } from "react";
import { useNavigationType } from "react-router-dom";
import { SCROLL_PAGE } from "../components/ScrollMore";
import { restoreScrollEnabled } from "../lib/restoreScroll";

type Place = { filters: string; shown: number; top: number };

// Where each long list was left, so Back from a details page returns to the same row
const places = new Map<string, Place>();

// `filters` names what the list shows; a change starts it again from the first page
export function useListPlace(name: string, filters: string, ready: boolean) {
  const goingBack = useNavigationType() === "POP";
  const [left] = useState(() =>
    goingBack && restoreScrollEnabled() ? places.get(name) : undefined,
  );
  const [page, setPage] = useState({
    filters,
    shown: left?.filters === filters ? left.shown : SCROLL_PAGE,
  });
  if (page.filters !== filters) setPage({ filters, shown: SCROLL_PAGE });

  const ref = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  useLayoutEffect(() => {
    const scroller = ref.current?.closest("main");
    if (!scroller || !ready) return;
    if (!restored.current) {
      restored.current = true;
      if (left?.filters === filters) scroller.scrollTop = left.top;
    }
    const save = () => places.set(name, { filters, shown: page.shown, top: scroller.scrollTop });
    // Also without scrolling, or an older, deeper position would be restored
    save();
    scroller.addEventListener("scroll", save, { passive: true });
    return () => {
      save();
      scroller.removeEventListener("scroll", save);
    };
  }, [name, filters, ready, page.shown, left]);

  return {
    ref,
    shown: page.shown,
    showMore: () => setPage((p) => ({ ...p, shown: p.shown + SCROLL_PAGE })),
  };
}
