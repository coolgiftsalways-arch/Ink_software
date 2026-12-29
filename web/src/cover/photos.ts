import { site } from "../../../server/site.ts";
import photo1 from "./photo-1.webp";
import photo2 from "./photo-2.webp";
import photo3 from "./photo-3.webp";
import photo4 from "./photo-4.webp";

/* The photos of the homepage. The owner can put others here, in the admin panel. */
export const homePhotos = () =>
  [photo1, photo2, photo3, photo4].map((photo, index) => {
    const changed = site.photos[index + 1];
    return changed ? `/api/site/photos/${index + 1}?v=${changed}` : photo;
  });
