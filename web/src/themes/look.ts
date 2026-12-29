import type { ThemeId } from "../../../server/themes.ts";

/* The parts of the home page below the top (pages/SiteSections.tsx). */
export type Part = "numbers" | "work" | "about" | "styles" | "steps" | "reviews" | "questions" | "visit" | "ask";

export const WORK_FIRST: Part[] = ["numbers", "work", "styles", "about", "steps", "reviews", "questions", "visit", "ask"];
export const ARTIST_FIRST: Part[] = ["about", "numbers", "work", "styles", "reviews", "steps", "questions", "visit", "ask"];
export const STYLES_FIRST: Part[] = ["numbers", "styles", "work", "steps", "about", "reviews", "questions", "visit", "ask"];

/* What the meta.ts of a theme says. */
export interface Look {
  id: ThemeId; // From server/themes.ts
  no: number;
  name: string;
  categories: string[]; // The filters on My page
  preview: string; // The small picture on My page
  bg: string;
  ink: string;
  accent: string;
  layout: "split-left" | "split-right" | "center" | "editorial" | "cover"; // The top of the home page
  coverPhotos?: number; // How many photos a "cover" shows, 1 if left out
  isOnePage?: true; // Has a home page of its own, with only some of the parts below it
  isWhole?: true; // That home page has every part itself
  photos: "columns" | "even" | "dense" | "blocks" | "frames" | "tape" | "strip" | "slant" | "scrolls" | "arches" | "cut";
  styles: "cards" | "lines" | "big";
  order: Part[];
}
