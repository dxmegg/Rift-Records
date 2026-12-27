import { useEffect, useRef, useState, type ReactNode } from "react";

const pending = new WeakMap<Element, () => void>();
const observers = new WeakMap<HTMLElement, IntersectionObserver>();

function observeIcon(element: Element, reveal: () => void) {
  const root = element.closest("main");
  if (!root) {
    reveal();
    return;
  }
  let observer = observers.get(root);
  if (!observer) {
    observer = new IntersectionObserver(
      (entries, source) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          source.unobserve(entry.target);
          pending.get(entry.target)?.();
          pending.delete(entry.target);
        }
      },
      { root, rootMargin: "250px" },
    );
    observers.set(root, observer);
  }
  const source = observer;
  pending.set(element, reveal);
  source.observe(element);
  return () => {
    pending.delete(element);
    source.unobserve(element);
  };
}

// Reserve the icon's box now and start asset IPC only near the scrollport.
export function TierIcon({ size, children }: { size: number; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (ref.current) return observeIcon(ref.current, () => setVisible(true));
  }, []);

  return (
    <span
      ref={ref}
      data-tier-icon
      className="inline-grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
    >
      {visible ? (
        children
      ) : (
        <span className="size-full rounded-tile border border-white/10 bg-white/5" />
      )}
    </span>
  );
}
