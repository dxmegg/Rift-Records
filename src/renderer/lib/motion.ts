// The Animations switch or system reduced motion
export const motionOff = () =>
  document.documentElement.dataset.motion === "off" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Fades out a popup React is about to remove: a copy stays behind just long enough to disappear
export function fadeOut(element: HTMLElement) {
  if (motionOff()) return;
  const ghost = element.cloneNode(true) as HTMLElement;
  ghost.removeAttribute("role");
  ghost.style.pointerEvents = "none";
  // Or the copy would replay the opening animation while it fades
  ghost.style.animation = "none";
  document.body.append(ghost);
  ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-out" }).onfinish =
    () => ghost.remove();
}

// Large pictures (splash art, card covers) appear gradually instead of popping in once loaded
export function fadeInImages() {
  const seen = new Set<string>();
  document.addEventListener(
    "load",
    ({ target }) => {
      if (
        !(target instanceof HTMLImageElement) ||
        target.naturalWidth < 200 ||
        target.hasAttribute("data-no-image-fade") ||
        document.hidden
      )
        return;
      const source = target.currentSrc;
      if (!source || seen.has(source)) return;
      seen.add(source);
      if (seen.size > 128) {
        const oldest = seen.values().next();
        if (!oldest.done) seen.delete(oldest.value);
      }
      if (!motionOff())
        target.animate([{ opacity: 0.8, offset: 0 }], { duration: 150, easing: "ease-out" });
    },
    true, // load does not bubble
  );
}

const NUMBER = /\d[\d,]*(\.\d+)?/g;

// The text with its number scaled to progress (0 to 1), in the same format.
// Text with no single number (times, "3 / 4") comes back unchanged.
export function countText(text: string, progress: number): string {
  const numbers = text.match(NUMBER);
  if (progress >= 1 || numbers?.length !== 1) return text;
  const [found] = numbers;
  const decimals = found.split(".")[1]?.length ?? 0;
  const shown = (Number(found.replaceAll(",", "")) * progress).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: found.includes(","),
  });
  return text.replace(found, shown);
}
