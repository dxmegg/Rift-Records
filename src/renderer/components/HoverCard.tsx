import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { fadeOut } from "../lib/motion";

// A hover tooltip rich enough to hold markup, for the places a native title=
// attribute can only show a name.
//
// It renders into document.body rather than beside its trigger: every caller
// sits inside a scrolling table or an expanded match row, and an absolutely
// positioned card would be clipped by that container's overflow. Body-level
// means fixed coordinates, so the card is measured after mount and flipped to
// whichever side of the trigger it fits on.

const GAP = 8;
const MARGIN = 8;
// Long enough that skimming a row of items doesn't flash six cards, short
// enough that pausing on one feels immediate.
export const HOVER_CARD_DELAY = 260;

type Position = { top: number; left: number };

export default function HoverCard({
  content,
  children,
  width = 300,
  rich = false,
}: {
  content: ReactNode;
  children: ReactNode;
  width?: number;
  // Own padding and a deeper skin, for content that brings its own header and footer
  rich?: boolean;
}) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const [anchor, setAnchor] = useState<Element | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const show = () => {
    const trigger = triggerRef.current;
    if (!content || !trigger) return;
    cancel();
    timer.current = setTimeout(
      () => setAnchor(trigger.firstElementChild ?? trigger),
      HOVER_CARD_DELAY,
    );
  };

  const hide = useCallback(() => {
    cancel();
    setAnchor(null);
  }, [cancel]);

  return (
    <>
      <span
        ref={triggerRef}
        className="contents"
        onMouseEnter={show}
        onMouseLeave={hide}
        onPointerDown={hide}
      >
        {children}
      </span>
      {anchor && content && (
        <HoverCardPopup
          anchor={anchor}
          content={content}
          width={width}
          rich={rich}
          onClose={hide}
        />
      )}
    </>
  );
}

export function HoverCardPopup({
  anchor,
  content,
  width,
  rich,
  onClose,
}: {
  anchor: Element;
  content: ReactNode;
  width: number;
  rich: boolean;
  onClose: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Position | null>(null);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    return () => fadeOut(card);
  }, []);

  // Measured rather than guessed: the card's height depends on how much text
  // the item has, which decides whether it goes above or below.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    const rect = anchor.getBoundingClientRect();
    const { width: cardW, height: cardH } = card.getBoundingClientRect();

    const below = rect.bottom + GAP;
    const above = rect.top - GAP - cardH;
    // Prefer below, flip up when it would run off the bottom, and give up on
    // flipping if neither side fits — clamping keeps it on screen either way.
    const top = below + cardH <= window.innerHeight - MARGIN || above < MARGIN ? below : above;

    const left = rect.left + rect.width / 2 - cardW / 2;
    const maxLeft = window.innerWidth - cardW - MARGIN;

    setPos({
      top: Math.min(Math.max(top, MARGIN), Math.max(window.innerHeight - cardH - MARGIN, MARGIN)),
      left: Math.min(Math.max(left, MARGIN), Math.max(maxLeft, MARGIN)),
    });
  }, [anchor]);

  // A card pinned to viewport coordinates goes stale the moment the list under
  // it moves, and there's no trigger left under the cursor to close it.
  useEffect(() => {
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={cardRef}
      role="tooltip"
      // Rendered off-screen for the first frame so measuring it doesn't
      // flash the card at the wrong spot.
      style={{
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
        width,
        visibility: pos ? "visible" : "hidden",
      }}
      className={
        rich
          ? "fixed z-50 pointer-events-none overflow-hidden rounded-card border border-lol-border bg-bg-deep shadow-[0_18px_40px_-12px_rgb(0_0_0/0.85)] animate-in fade-in-0 zoom-in-95 duration-150 transition-none"
          : "fixed z-50 pointer-events-none rounded-tile border border-lol-border bg-lol-card px-3 py-2 text-caption leading-relaxed text-lol-text animate-in fade-in-0 duration-150 transition-none"
      }
    >
      {content}
    </div>,
    document.body,
  );
}
