import { WORK_FIRST, type Look } from "../look.ts";

/* 19 Art Gallery: the photos hang on a dark wall. Its design lives in this folder. */
export const meta: Look = {
  id: "art-gallery",
  no: 19,
  name: "Art Gallery",
  categories: ["Editorial"],
  preview: "/looks/look-19.jpg",
  bg: "#120d0a",
  ink: "#f0e3cb",
  accent: "#ecdcbf",
  layout: "cover",
  coverPhotos: 3,
  photos: "frames",
  styles: "lines",
  order: WORK_FIRST,
};
