// The three look switches in Settings (DESIGN.md): AMOLED background, glossy finish, animations
export type Appearance = { amoled: boolean; glossy: boolean; motion: boolean };

export const APPEARANCE_KEYS = [
  "appearance_amoled",
  "appearance_finish",
  "appearance_motion",
] as const;

// Stored values come from the settings table; anything unexpected keeps the default
export function parseAppearance([amoled, finish, motion]: unknown[]): Appearance {
  return { amoled: amoled !== "false", glossy: finish === "glossy", motion: motion !== "false" };
}

export function toStored(a: Appearance): [string, string, string] {
  return [String(a.amoled), a.glossy ? "glossy" : "matte", String(a.motion)];
}

// global.css keys the look off these attributes
export function applyAppearance(a: Appearance): void {
  const html = document.documentElement;
  if (a.amoled) html.removeAttribute("data-amoled");
  else html.setAttribute("data-amoled", "off");
  if (a.glossy) html.setAttribute("data-finish", "glossy");
  else html.removeAttribute("data-finish");
  if (a.motion) html.removeAttribute("data-motion");
  else html.setAttribute("data-motion", "off");
}
