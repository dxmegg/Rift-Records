// The Animations switch or system reduced motion
export const motionOff = () =>
  document.documentElement.dataset.motion === "off" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
