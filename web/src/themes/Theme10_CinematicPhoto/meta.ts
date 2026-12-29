import { WORK_FIRST, type Look } from "../look.ts";

/* 10 Cinematic Photo: a strip of film. Its design lives in this folder. */
export const meta: Look = {
  id: "cinematic-photo",
  no: 10,
  name: "Cinematic Photo",
  categories: ["Dark", "Modern"],
  preview: "/looks/look-10.jpg",
  bg: "#14223a",
  ink: "#efe6d6",
  accent: "#d52b2b",
  layout: "split-right",
  photos: "strip",
  styles: "cards",
  order: WORK_FIRST,
};
