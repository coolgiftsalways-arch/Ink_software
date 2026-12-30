import { ARTIST_FIRST, type Look } from "../look.ts";

/* 01 Dark Luxury: black and violet, one long page. Its design lives in this folder. */
export const meta: Look = {
  id: "dark-luxury",
  no: 1,
  name: "Dark Luxury",
  categories: ["Dark"],
  preview: "/looks/look-01.jpg",
  bg: "#0a0a0a",
  ink: "#f2f2f2",
  accent: "#7c3aed",
  layout: "split-right",
  isOnePage: true,
  photos: "even",
  styles: "cards",
  order: ARTIST_FIRST,
};
