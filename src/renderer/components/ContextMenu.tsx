import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { fadeOut } from "../lib/motion";

export function ContextMenu({
  x,
  y,
  onClose,
  children,
}: {
  x: number;
  y: number;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("click", onClose);
    window.addEventListener("contextmenu", onClose, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("click", onClose);
      window.removeEventListener("contextmenu", onClose, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  useLayoutEffect(() => {
    const menu = ref.current;
    return () => {
      if (menu) fadeOut(menu);
    };
  }, []);

  // Keep the menu inside the viewport
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.right > window.innerWidth) el.style.left = `${x - rect.width}px`;
    if (rect.bottom > window.innerHeight) el.style.top = `${y - rect.height}px`;
  }, [x, y]);

  // In the body: a transformed ancestor would shift a fixed menu away from the cursor
  return createPortal(
    <div
      ref={ref}
      style={{ left: x, top: y }}
      // A modal dialog would take this press as a click outside it
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed z-[1100] min-w-44 py-1 bg-lol-card border border-lol-border rounded-tile animate-in fade-in-0 duration-100"
    >
      {children}
    </div>,
    document.body,
  );
}
