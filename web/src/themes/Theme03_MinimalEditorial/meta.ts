import { ARTIST_FIRST, type Look } from "../look.ts";

/* 03 Minimal Editorial: quiet, serif letters. Its design lives in this folder. */
export const meta: Look = {
  id: "minimal-editorial",
  no: 3,
  name: "Minimal Editorial",
  categories: ["Minimal", "Editorial"],
  preview: "/looks/look-03.jpg",
  bg: "#f5f2ec",
  ink: "#111111",
  accent: "#8a8a8a",
  layout: "split-right",
  photos: "columns",
  styles: "lines",
  order: ARTIST_FIRST,
};
