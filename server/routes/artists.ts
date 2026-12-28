import { desc } from "drizzle-orm";
import { Router } from "express";

import { studios } from "../../database/schema.ts";
import type { Database } from "../db.ts";
import { HttpError } from "../http.ts";
import { publicPage } from "../portfolio.ts";

const NEWEST = 60;
const SHOWN = 30;

/* The artists in the phone app: the newest ones who show their work. It reads
   one page after the other, which is fine for a few artists. A real directory
   needs its own search and an artist who chose to be in it. */
export function artistsRoutes(db: Database) {
  const router = Router();

  router.get("/", async (_req, res) => {
    const newest = await db
      .select({ slug: studios.slug })
      .from(studios)
      .orderBy(desc(studios.createdAt))
      .limit(NEWEST);
    const artists = [];
    for (const { slug } of newest) {
      const page = await publicPage(db, slug).catch((error) => {
        if (error instanceof HttpError) return null; // Blocked
        throw error;
      });
      if (!page?.photos.length) continue;
      artists.push({
        slug,
        name: page.name,
        city: page.city,
        styles: page.styles,
        startingPricePaise: page.startingPricePaise,
        coverId: page.photos[0]!.id,
        profilePhotoId: page.profilePhotoId,
        stars: page.reviews.stars,
        reviews: page.reviews.total,
      });
      if (artists.length === SHOWN) break;
    }
    res.json({ artists });
  });

  return router;
}
