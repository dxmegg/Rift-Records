// The look switches in Settings > Appearance (DESIGN.md)
export const ACCENTS = ["violet", "blue", "amber", "pink"] as const;
export const DENSITIES = ["normal", "compact"] as const;
export const SCALES = [90, 100, 110] as const;
export const THEMES = ["dark", "light", "system"] as const;
export const BRIGHTNESS_MIN = 30;
export const BRIGHTNESS_MAX = 150;

export type Appearance = {
  motion: boolean;
  art: boolean;
  // Splash art brightness in %
  brightness: number;
  accent: (typeof ACCENTS)[number];
  density: (typeof DENSITIES)[number];
  // Interface size in %
  scale: (typeof SCALES)[number];
  theme: (typeof THEMES)[number];
};

export const APPEARANCE_KEYS = [
  "appearance_motion",
  "appearance_art",
  "appearance_brightness",
  "appearance_accent",
  "appearance_density",
  "appearance_scale",
  "appearance_theme",
] as const;

const oneOf = <T>(list: readonly T[], stored: unknown, fallback: T): T =>
  list.find((item) => String(item) === stored) ?? fallback;

// Stored values come from the settings table; anything unexpected keeps the default
export function parseAppearance([
  motion,
  art,
  brightness,
  accent,
  density,
  scale,
  theme,
]: unknown[]): Appearance {
  const level = typeof brightness === "string" ? Number(brightness) : NaN;
  return {
    motion: motion !== "false",
    art: art !== "false",
    brightness: level >= BRIGHTNESS_MIN && level <= BRIGHTNESS_MAX ? level : 100,
    accent: oneOf(ACCENTS, accent, "violet"),
    density: oneOf(DENSITIES, density, "normal"),
    scale: oneOf(SCALES, scale, 100),
    theme: oneOf(THEMES, theme, "dark"),
  };
}

// In APPEARANCE_KEYS order
export function toStored(a: Appearance): string[] {
  return [a.motion, a.art, a.brightness, a.accent, a.density, a.scale, a.theme].map(String);
}

// global.css keys the look off these attributes; a default leaves no trace
export function applyAppearance(a: Appearance): void {
  const html = document.documentElement;
  const set = (name: string, value: string | null) => {
    if (value === null) html.removeAttribute(name);
    else html.setAttribute(name, value);
  };
  const light =
    a.theme === "light" ||
    (a.theme === "system" && window.matchMedia("(prefers-color-scheme: light)").matches);
  set("data-theme", light ? "light" : null);
  set("data-motion", a.motion ? null : "off");
  set("data-art", a.art ? null : "off");
  set("data-accent", a.accent === "violet" ? null : a.accent);
  set("data-density", a.density === "normal" ? null : a.density);
  if (a.brightness === 100) html.style.removeProperty("--rr-art-brightness");
  else html.style.setProperty("--rr-art-brightness", `${a.brightness}%`);
}
