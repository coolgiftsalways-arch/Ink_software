import type { CSSProperties } from "react";

import type { Look } from "./themes/look.ts";
import { THEMES } from "./themes/registry.ts";

// The website looks shown on My page. Each one has its own folder in web/src/themes.
export { THEMES };

export const FILTERS = ["All", "Minimal", "Dark", "Editorial", "Modern", "Creative"] as const;

export const DEFAULT_THEME = THEMES.find((look) => look.id === "awwads-wing")!;

/* An artist who never chose has the default one. */
export const lookOf = (id?: string) => THEMES.find((look) => look.id === id) ?? DEFAULT_THEME;

/* The look of an artist's page. ?look=clean-white shows it in another one. */
export const lookFor = (search: string, theme?: string) => lookOf(THEMES.find(({ id }) => id === new URLSearchParams(search).get("look"))?.id ?? theme);

/* How well two colours stand apart, from 1 to 21. Text needs 4.5. */
export function contrast(a: string, b: string) {
  const light = (color: string) =>
    [1, 3, 5]
      .map((at) => parseInt(color.slice(at, at + 2), 16) / 255)
      .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
      .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index]!, 0.05);
  const [x, y] = [light(a), light(b)];
  return Math.max(x, y) / Math.min(x, y);
}

/* The colours of the artist's page. Text in the accent colour, and text on it,
   must be readable in every look. */
export function themeStyle({ bg, ink, accent }: Look): CSSProperties {
  const isDark = contrast(bg, "#ffffff") > 4.5;
  return {
    "--t-bg": bg,
    "--t-ink": ink,
    "--t-accent": accent,
    "--t-accent-text": contrast(accent, bg) >= 4.5 ? accent : `color-mix(in srgb, ${accent} 45%, ${ink})`,
    "--t-on-accent": contrast(accent, "#ffffff") >= 4.5 ? "#ffffff" : "#111111",
    "--t-lift": isDark ? "#ffffff" : "#fffefb", // Cards are a little lighter than the page
    colorScheme: isDark ? "dark" : "light",
  } as CSSProperties;
}
