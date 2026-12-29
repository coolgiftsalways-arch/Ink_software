import { WORK_FIRST, type Look } from "../look.ts";

/* 06 Monochrome: black and white. Its design lives in this folder. */
export const meta: Look = {
  id: "monochrome",
  no: 6,
  name: "Monochrome",
  categories: ["Minimal", "Dark"],
  preview: "/looks/look-06.jpg",
  bg: "#101010",
  ink: "#f2f2f2",
  accent: "#9a9a9a",
  layout: "split-right",
  photos: "dense",
  styles: "lines",
  order: WORK_FIRST,
};
