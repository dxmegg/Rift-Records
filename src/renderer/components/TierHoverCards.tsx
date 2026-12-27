import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { HOVER_CARD_DELAY, HoverCardPopup } from "./HoverCard";
import { useHoverTips } from "./HoverTips";

// The grids share one timer and portal. Hover targets the icon, while keyboard
// focus targets the button that owns it.
export function TierHoverCards({
  children,
  renderTip,
  scope,
}: {
  children: ReactNode;
  renderTip?: (id: number, src?: string) => ReactNode;
  scope: string;
}) {
  const enabled = useHoverTips() && Boolean(renderTip);
  const target = useRef<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [active, setActive] = useState<{ anchor: HTMLElement; id: number; scope: string }>();

  const close = useCallback(() => {
    target.current = null;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    setActive(undefined);
  }, []);

  useEffect(() => {
    setActive(undefined);
    if (!enabled) return;
    const closeActive = () => {
      if (target.current) close();
    };
    window.addEventListener("scroll", closeActive, true);
    window.addEventListener("resize", closeActive);
    return () => {
      window.removeEventListener("scroll", closeActive, true);
      window.removeEventListener("resize", closeActive);
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      target.current = null;
    };
  }, [enabled, scope, close]);

  function show(anchor: HTMLElement) {
    if (!enabled || target.current === anchor) return;
    const owner = anchor.closest<HTMLElement>("[data-tier-tooltip]");
    if (!owner) return;
    close();
    target.current = anchor;
    timer.current = setTimeout(() => {
      timer.current = null;
      if (anchor.isConnected) setActive({ anchor, id: Number(owner.dataset.tierTooltip), scope });
    }, HOVER_CARD_DELAY);
  }

  const anchor = enabled && active?.scope === scope ? active.anchor : undefined;
  const content =
    anchor && active
      ? renderTip?.(
          active.id,
          anchor.querySelector<HTMLImageElement>("img")?.getAttribute("src") ?? undefined,
        )
      : null;

  if (!renderTip) return children;

  return (
    <div
      className="contents"
      onMouseOver={(event) => {
        if (!enabled || !(event.target instanceof Element)) return;
        const icon = event.target.closest<HTMLElement>("[data-tier-icon]");
        if (icon) show(icon);
      }}
      onMouseOut={(event) => {
        const anchor = target.current;
        if (
          anchor?.hasAttribute("data-tier-icon") &&
          event.target instanceof Node &&
          anchor.contains(event.target) &&
          (!(event.relatedTarget instanceof Node) || !anchor.contains(event.relatedTarget))
        )
          close();
      }}
      onFocus={(event) => {
        if (event.target.matches("[data-tier-tooltip]")) show(event.target);
      }}
      onBlur={(event) => {
        if (target.current === event.target) close();
      }}
      onPointerDown={close}
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      {children}
      {anchor && content && (
        <HoverCardPopup anchor={anchor} content={content} width={360} rich onClose={close} />
      )}
    </div>
  );
}
