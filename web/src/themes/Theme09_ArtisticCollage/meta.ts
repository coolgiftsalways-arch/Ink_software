import { WORK_FIRST, type Look } from "../look.ts";

/* 09 Artistic Collage: black and red with silver letters, one long page. Its design lives in this folder. */
export const meta: Look = {
  id: "artistic-collage",
  no: 9,
  name: "Artistic Collage",
  categories: ["Dark", "Creative"],
  preview: "/looks/look-09.jpg",
  bg: "#0b0b0c",
  ink: "#f2f2f2",
  accent: "#d71920",
  isOnePage: true,
  layout: "cover",
  photos: "tape",
  styles: "big",
  order: WORK_FIRST,
};
