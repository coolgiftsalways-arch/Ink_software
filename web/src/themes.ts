import type { CSSProperties } from "react";

import type { ThemeId } from "../../server/themes.ts";

// The website looks shown on My page. The ids are in server/themes.ts.
export const FILTERS = ["All", "Minimal", "Dark", "Editorial", "Modern", "Creative"] as const;

export type Layout = "split-left" | "split-right" | "center" | "editorial";

export interface Look {
  id: ThemeId;
  no: number;
  name: string;
  categories: string[];
  bg: string;
  ink: string;
  accent: string;
  layout: Layout;
}

export const THEMES: Look[] = [
  { id: "awwads-wing", no: 1, name: "Awwads Wing", categories: ["Creative"], bg: "#f5efe6", ink: "#1a1a1a", accent: "#7a0f14", layout: "split-left" },
  { id: "dark-luxury", no: 2, name: "Dark Luxury", categories: ["Dark"], bg: "#0b0b0b", ink: "#efe4cf", accent: "#b8892e", layout: "split-left" },
  { id: "minimal-editorial", no: 3, name: "Minimal Editorial", categories: ["Minimal", "Editorial"], bg: "#f5f2ec", ink: "#111111", accent: "#8a8a8a", layout: "split-right" },
  { id: "neo-brutalist", no: 4, name: "Neo Brutalist", categories: ["Modern", "Creative"], bg: "#f2e6d6", ink: "#111111", accent: "#e0262b", layout: "split-right" },
  { id: "modern-studio", no: 5, name: "Modern Studio", categories: ["Modern", "Dark"], bg: "#2a2d33", ink: "#e6e6e6", accent: "#d8d8d8", layout: "split-right" },
  { id: "monochrome", no: 6, name: "Monochrome", categories: ["Minimal", "Dark"], bg: "#101010", ink: "#f2f2f2", accent: "#9a9a9a", layout: "split-right" },
  { id: "vintage-craft", no: 7, name: "Vintage Craft", categories: ["Editorial", "Creative"], bg: "#efe2c6", ink: "#4a2e16", accent: "#8a5a2b", layout: "center" },
  { id: "ink-journal", no: 8, name: "Ink Journal", categories: ["Creative"], bg: "#efe6d6", ink: "#111111", accent: "#d9322b", layout: "split-right" },
  { id: "artistic-collage", no: 9, name: "Artistic Collage", categories: ["Creative"], bg: "#f0e9dd", ink: "#111111", accent: "#e0262b", layout: "split-right" },
  { id: "cinematic-photo", no: 10, name: "Cinematic Photo", categories: ["Dark", "Modern"], bg: "#14223a", ink: "#efe6d6", accent: "#d52b2b", layout: "split-right" },
  { id: "minimal-dark", no: 11, name: "Minimal Dark", categories: ["Minimal", "Dark"], bg: "#111111", ink: "#f2f2f2", accent: "#888888", layout: "split-right" },
  { id: "clean-white", no: 12, name: "Clean White", categories: ["Minimal"], bg: "#f2efe9", ink: "#2b2b2b", accent: "#b8a98f", layout: "center" },
  { id: "split-grid", no: 13, name: "Split Grid", categories: ["Modern"], bg: "#f1ece2", ink: "#111111", accent: "#d9322b", layout: "split-right" },
  { id: "bold-type", no: 14, name: "Bold Type", categories: ["Modern", "Dark"], bg: "#111111", ink: "#ffffff", accent: "#c8202a", layout: "split-right" },
  { id: "modern-neon", no: 15, name: "Modern Neon", categories: ["Modern", "Dark"], bg: "#0d1b2a", ink: "#ffffff", accent: "#c2168a", layout: "split-right" },
  { id: "oriental-ink", no: 16, name: "Oriental Ink", categories: ["Creative"], bg: "#efe6d3", ink: "#111111", accent: "#c6262e", layout: "split-left" },
  { id: "nature-ink", no: 17, name: "Nature Ink", categories: ["Creative", "Editorial"], bg: "#1f3b2a", ink: "#e6dfc5", accent: "#8fa35a", layout: "center" },
  { id: "futuristic", no: 18, name: "Futuristic", categories: ["Modern", "Dark"], bg: "#151b3a", ink: "#ffffff", accent: "#22d3ee", layout: "split-right" },
  { id: "art-gallery", no: 19, name: "Art Gallery", categories: ["Editorial"], bg: "#3f2a1a", ink: "#e8dcc6", accent: "#8a5a2b", layout: "center" },
  { id: "raw-studio", no: 20, name: "Raw Studio", categories: ["Modern"], bg: "#111111", ink: "#f5f5f5", accent: "#d7262e", layout: "split-left" },
];

export const DEFAULT_THEME = THEMES[0]!;

/* An artist who never chose has the first one. */
export const lookOf = (id?: string) => THEMES.find((look) => look.id === id) ?? DEFAULT_THEME;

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
