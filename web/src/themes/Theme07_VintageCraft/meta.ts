import { ARTIST_FIRST, type Look } from "../look.ts";

/* 07 Vintage Craft: warm paper with gold, one long page. Its design lives in this folder. */
export const meta: Look = {
  id: "vintage-craft",
  no: 7,
  name: "Vintage Craft",
  categories: ["Editorial", "Creative"],
  preview: "/looks/look-07.jpg",
  bg: "#faf7f1",
  ink: "#161411",
  accent: "#b87519",
  isOnePage: true,
  layout: "cover",
  photos: "frames",
  styles: "cards",
  order: ARTIST_FIRST,
};
