import { STYLES_FIRST, type Look } from "../look.ts";

/* 05 Modern Studio: dark green, ivory and teal, one long page. Its design lives in this folder. */
export const meta: Look = {
  id: "modern-studio",
  no: 5,
  name: "Modern Studio",
  categories: ["Modern", "Dark"],
  preview: "/looks/look-05.jpg",
  bg: "#07100f",
  ink: "#f3efe8",
  accent: "#36e4cf",
  layout: "cover",
  isOnePage: true,
  photos: "even",
  styles: "cards",
  order: STYLES_FIRST,
};
