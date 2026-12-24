import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { EditMenuRequest } from "../../shared/api";
import { ContextMenu } from "./ContextMenu";
import { TIP_CLASS } from "./TimeSeriesChart";

// Draws the app's own hover box for every title (or data-tip) attribute, and the app's own
// cut/copy/paste menu, so Windows never draws either
export function NativeUiReplacements() {
  const [tip, setTip] = useState<{ text: string; rect: DOMRect } | null>(null);
  const [menu, setMenu] = useState<EditMenuRequest | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setMenu(null), []);

  useEffect(() => window.api.onEditMenu(setMenu), []);

  useEffect(() => {
    let target: Element | null = null;
    let title: string | null = null;
    const hide = () => {
      rewritten.disconnect();
      // Put the attribute back, unless React wrote a new one meanwhile
      if (target && title !== null && !target.hasAttribute("title"))
        target.setAttribute("title", title);
      target = title = null;
      setTip(null);
    };
    // A title React rewrites under the pointer (e.g. a status) must not reach Windows either
    const rewritten = new MutationObserver(() => {
      const text = target?.getAttribute("title");
      if (!target || text === null || text === undefined) return;
      title = text;
      target.removeAttribute("title");
      setTip(text ? { text, rect: target.getBoundingClientRect() } : null);
    });
    const show = (event: Event) => {
      const el = event.target as Element;
      const next = el.closest("[title],[data-tip]");
      // The held element has no title for now, so closest() skips past it: moving onto its
      // icon must not count as leaving it
      if (target?.contains(el) && (!next || next === target || !target.contains(next))) return;
      hide();
      if (!next) return;
      title = next.getAttribute("title");
      const text = title || next.getAttribute("data-tip");
      target = next;
      // Removed while hovered: this is what keeps the Windows box away
      next.removeAttribute("title");
      rewritten.observe(next, { attributeFilter: ["title"] });
      if (text) setTip({ text, rect: next.getBoundingClientRect() });
    };
    const leave = (event: PointerEvent) => {
      if (!target?.contains(event.relatedTarget as Node | null)) hide();
    };
    // Only the box goes away: giving the title back under a resting pointer would let Windows draw it
    const dismiss = () => setTip(null);
    document.addEventListener("pointerover", show);
    document.addEventListener("pointerout", leave);
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("scroll", dismiss, true);
    return () => {
      hide();
      document.removeEventListener("pointerover", show);
      document.removeEventListener("pointerout", leave);
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("scroll", dismiss, true);
    };
  }, []);

  // Above the element, below it when there is no room, always inside the window
  useLayoutEffect(() => {
    const box = tipRef.current;
    if (!box || !tip) return;
    const { rect } = tip;
    const left = rect.left + rect.width / 2 - box.offsetWidth / 2;
    const above = rect.top - box.offsetHeight - 6;
    box.style.left = `${Math.max(8, Math.min(left, window.innerWidth - box.offsetWidth - 8))}px`;
    box.style.top = `${above < 8 ? rect.bottom + 6 : above}px`;
  }, [tip]);

  const item = (label: string, command: Parameters<typeof window.api.runEdit>[0], on: boolean) => (
    <button
      type="button"
      role="menuitem"
      disabled={!on}
      // Keeps the focus and the selection in the field being edited
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => void window.api.runEdit(command)}
      className="block w-full px-3 py-1.5 text-left text-body text-lol-text-bright disabled:opacity-40"
    >
      {label}
    </button>
  );

  return (
    <>
      {tip &&
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            className={`${TIP_CLASS} pointer-events-none fixed z-[2000] max-w-xs whitespace-pre-line text-body leading-snug text-lol-text-bright`}
          >
            {tip.text}
          </div>,
          document.body,
        )}
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} onClose={closeMenu}>
          {menu.editable && item("Cut", "cut", menu.canCut)}
          {item("Copy", "copy", menu.canCopy)}
          {menu.editable && item("Paste", "paste", menu.canPaste)}
          {item("Select all", "selectAll", true)}
        </ContextMenu>
      )}
    </>
  );
}
