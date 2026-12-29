import { WORK_FIRST, type Look } from "../look.ts";

/* 11 Minimal Dark: thin map lines and one framed photo. Its design lives in this folder. */
export const meta: Look = {
  id: "minimal-dark",
  no: 11,
  name: "Minimal Dark",
  categories: ["Minimal", "Dark"],
  preview: "/looks/look-11.jpg",
  bg: "#0b0b0b",
  ink: "#f2f2f2",
  accent: "#f2f2f2",
  layout: "cover",
  coverPhotos: 1,
  photos: "columns",
  styles: "lines",
  order: WORK_FIRST,
};
