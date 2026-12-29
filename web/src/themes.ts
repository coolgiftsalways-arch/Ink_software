import type { CSSProperties } from "react";

import type { ThemeId } from "../../server/themes.ts";

// The website looks shown on My page. The ids are in server/themes.ts.
export const FILTERS = ["All", "Minimal", "Dark", "Editorial", "Modern", "Creative"] as const;

export type Layout = "split-left" | "split-right" | "center" | "editorial" | "cover";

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
  { id: "dark-luxury", no: 1, name: "Dark Luxury", categories: ["Dark"], bg: "#0a0a0a", ink: "#f2f2f2", accent: "#c8161d", layout: "split-right" },
  { id: "awwads-wing", no: 2, name: "Awwads Wing", categories: ["Creative"], bg: "#f5efe6", ink: "#1a1a1a", accent: "#6b1d1d", layout: "split-left" },
  { id: "minimal-editorial", no: 3, name: "Minimal Editorial", categories: ["Minimal", "Editorial"], bg: "#f5f2ec", ink: "#111111", accent: "#8a8a8a", layout: "split-right" },
  { id: "neo-brutalist", no: 4, name: "Neo Brutalist", categories: ["Modern", "Creative"], bg: "#f2e6d6", ink: "#111111", accent: "#e0262b", layout: "split-right" },
  { id: "modern-studio", no: 5, name: "Modern Studio", categories: ["Modern", "Dark"], bg: "#2a2d33", ink: "#e6e6e6", accent: "#d8d8d8", layout: "split-right" },
  { id: "monochrome", no: 6, name: "Monochrome", categories: ["Minimal", "Dark"], bg: "#101010", ink: "#f2f2f2", accent: "#9a9a9a", layout: "split-right" },
  { id: "vintage-craft", no: 7, name: "Vintage Craft", categories: ["Editorial", "Creative"], bg: "#efe2c6", ink: "#4a2e16", accent: "#8a5a2b", layout: "center" },
  { id: "ink-journal", no: 8, name: "Ink Journal", categories: ["Creative"], bg: "#efe6d6", ink: "#111111", accent: "#d9322b", layout: "split-right" },
  { id: "artistic-collage", no: 9, name: "Artistic Collage", categories: ["Creative"], bg: "#f0e9dd", ink: "#111111", accent: "#e0262b", layout: "split-right" },
  { id: "cinematic-photo", no: 10, name: "Cinematic Photo", categories: ["Dark", "Modern"], bg: "#14223a", ink: "#efe6d6", accent: "#d52b2b", layout: "split-right" },
  { id: "minimal-dark", no: 11, name: "Minimal Dark", categories: ["Minimal", "Dark"], bg: "#0b0b0b", ink: "#f2f2f2", accent: "#f2f2f2", layout: "cover" },
  { id: "clean-white", no: 12, name: "Clean White", categories: ["Minimal"], bg: "#f3f3f1", ink: "#161616", accent: "#161616", layout: "cover" },
  { id: "split-grid", no: 13, name: "Split Grid", categories: ["Modern"], bg: "#f4efe5", ink: "#111111", accent: "#d9322b", layout: "cover" },
  { id: "bold-type", no: 14, name: "Bold Type", categories: ["Modern", "Dark"], bg: "#0b0b0b", ink: "#ffffff", accent: "#d9262c", layout: "cover" },
  { id: "modern-neon", no: 15, name: "Modern Neon", categories: ["Modern", "Dark"], bg: "#070b1c", ink: "#ffffff", accent: "#f07ad6", layout: "cover" },
  { id: "oriental-ink", no: 16, name: "Oriental Ink", categories: ["Creative"], bg: "#efe6d3", ink: "#16161a", accent: "#c6262e", layout: "cover" },
  { id: "nature-ink", no: 17, name: "Nature Ink", categories: ["Creative", "Editorial"], bg: "#0f1d16", ink: "#f1e9d4", accent: "#efdfc0", layout: "cover" },
  { id: "futuristic", no: 18, name: "Futuristic", categories: ["Modern", "Dark"], bg: "#080b1a", ink: "#f4f7ff", accent: "#2fd8c8", layout: "cover" },
  { id: "art-gallery", no: 19, name: "Art Gallery", categories: ["Editorial"], bg: "#120d0a", ink: "#f0e3cb", accent: "#ecdcbf", layout: "cover" },
  { id: "raw-studio", no: 20, name: "Raw Studio", categories: ["Modern"], bg: "#161616", ink: "#f5f5f5", accent: "#d7262e", layout: "cover" },
];

export const DEFAULT_THEME = THEMES.find((look) => look.id === "awwads-wing")!;

/* Dark Luxury and Awwads Wing are one long page with a design of their own (web/src/themes). */
export const isOnePage = (look: Look) => look.id === "dark-luxury" || look.id === "awwads-wing";

/* An artist who never chose has the default one. */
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
