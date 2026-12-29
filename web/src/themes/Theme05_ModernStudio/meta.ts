import { STYLES_FIRST, type Look } from "../look.ts";

/* 05 Modern Studio: dark grey, round corners. Its design lives in this folder. */
export const meta: Look = {
  id: "modern-studio",
  no: 5,
  name: "Modern Studio",
  categories: ["Modern", "Dark"],
  preview: "/looks/look-05.jpg",
  bg: "#2a2d33",
  ink: "#e6e6e6",
  accent: "#d8d8d8",
  layout: "split-right",
  photos: "even",
  styles: "cards",
  order: STYLES_FIRST,
};
