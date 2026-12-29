import { STYLES_FIRST, type Look } from "../look.ts";

/* 05 Modern Studio: dark blue, the photo comes out of the shadow. Its design lives in this folder. */
export const meta: Look = {
  id: "modern-studio",
  no: 5,
  name: "Modern Studio",
  categories: ["Modern", "Dark"],
  preview: "/looks/look-05.jpg",
  bg: "#10181e",
  ink: "#e9edf0",
  accent: "#d8d8d8",
  layout: "cover",
  isOnePage: true,
  isWhole: true,
  photos: "even",
  styles: "cards",
  order: STYLES_FIRST,
};
