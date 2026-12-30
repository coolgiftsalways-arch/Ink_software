import { ARTIST_FIRST, type Look } from "../look.ts";

/* 08 Ink Journal: light marble with red ink, one long page. Its design lives in this folder. */
export const meta: Look = {
  id: "ink-journal",
  no: 8,
  name: "Ink Journal",
  categories: ["Creative"],
  preview: "/looks/look-08.jpg",
  bg: "#f1f0ee",
  ink: "#161616",
  accent: "#b00012",
  isOnePage: true,
  layout: "cover",
  photos: "tape",
  styles: "lines",
  order: ARTIST_FIRST,
};
