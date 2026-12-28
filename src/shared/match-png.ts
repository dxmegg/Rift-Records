export const MATCH_PNG_BORDER = 6;

export interface MatchPngCapture {
  x: number;
  y: number;
  width: number;
  height: number;
  color: number;
}

// Electron returns BGRA pixels. A painted border proves this is the current card.
export function hasMatchPngBorder(
  bitmap: Uint8Array,
  width: number,
  height: number,
  inset: number,
  color: number,
): boolean {
  if (bitmap.length !== width * height * 4) return false;
  const red = color >>> 16;
  const green = (color >>> 8) & 255;
  const blue = color & 255;
  return [inset, height - 1 - inset].every((y) =>
    [inset, width - 1 - inset].every((x) => {
      const offset = (y * width + x) * 4;
      return (
        bitmap[offset + 3] === 255 &&
        Math.abs(bitmap[offset] - blue) <= 3 &&
        Math.abs(bitmap[offset + 1] - green) <= 3 &&
        Math.abs(bitmap[offset + 2] - red) <= 3
      );
    }),
  );
}
