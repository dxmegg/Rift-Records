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
    // Layout size: the opening animation scales the box while this runs
    const { offsetWidth: width, offsetHeight: height } = el;
    if (x + width > window.innerWidth) el.style.left = `${x - width}px`;
    if (y + height > window.innerHeight) el.style.top = `${y - height}px`;
  }, [x, y]);

  // In the body: a transformed ancestor would shift a fixed menu away from the cursor
  return createPortal(
    <div
      ref={ref}
      style={{ left: x, top: y }}
      // A modal dialog would take this press as a click outside it
      onPointerDown={(e) => e.stopPropagation()}
      className="rr-menu rr-menu-in pointer-events-auto fixed z-[1100] min-w-44 p-1.5"
    >
      {children}
    </div>,
    document.body,
  );
}
