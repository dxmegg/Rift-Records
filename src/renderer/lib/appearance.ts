// The one look switch in Settings (DESIGN.md): animations
export type Appearance = { motion: boolean };

export const APPEARANCE_KEYS = ["appearance_motion"] as const;

// Stored values come from the settings table; anything unexpected keeps the default
export function parseAppearance([motion]: unknown[]): Appearance {
  return { motion: motion !== "false" };
}

export function toStored(a: Appearance): [string] {
  return [String(a.motion)];
}

// global.css keys the look off this attribute
export function applyAppearance(a: Appearance): void {
  const html = document.documentElement;
  if (a.motion) html.removeAttribute("data-motion");
  else html.setAttribute("data-motion", "off");
}
