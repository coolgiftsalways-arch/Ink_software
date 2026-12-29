import { WORK_FIRST, type Look } from "../look.ts";

/* 06 Monochrome: black with amber, one long page. Its design lives in this folder. */
export const meta: Look = {
  id: "monochrome",
  no: 6,
  name: "Monochrome",
  categories: ["Dark", "Creative"],
  preview: "/looks/look-06.jpg",
  bg: "#0b0b0b",
  ink: "#f5f1ea",
  accent: "#f59a23",
  isOnePage: true,
  layout: "cover",
  photos: "dense",
  styles: "lines",
  order: WORK_FIRST,
};
