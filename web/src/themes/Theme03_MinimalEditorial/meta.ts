import { ARTIST_FIRST, type Look } from "../look.ts";

/* 03 Minimal Editorial: dark green, ivory and teal, one long page. Its design lives in this folder. */
export const meta: Look = {
  id: "minimal-editorial",
  no: 3,
  name: "Minimal Editorial",
  categories: ["Dark", "Editorial"],
  preview: "/looks/look-03.jpg",
  bg: "#07100f",
  ink: "#f3efe8",
  accent: "#36e4cf",
  isOnePage: true,
  layout: "cover",
  photos: "columns",
  styles: "lines",
  order: ARTIST_FIRST,
};
