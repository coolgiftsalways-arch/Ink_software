import { desc, sql, type SQL } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import { studios } from "../../database/schema.ts";
import { hasPlans, type Database } from "../db.ts";
import { HttpError, parse } from "../http.ts";
import { publicPage } from "../portfolio.ts";

const NEWEST = 60;
const SHOWN = 30;

const text = z.string().trim().max(80).catch("").default("");
const search = z.object({ city: text, style: text, words: text, page: z.coerce.number().int().min(0).max(200).catch(0).default(0) });

interface Found {
  slug: string;
  name: string;
  city: string;
  styles: string[];
  starting_price_paise: number | null;
  cover_id: string;
  profile_photo_id: string | null;
  stars: string | null;
  reviews: string;
}

/* "Find an artist": everybody who shows their work and didn't turn it off. */
export function artistsRoutes(db: Database) {
  const router = Router();
  const ask = async <Row>(query: SQL) => ((await db.execute(query)) as unknown as { rows: Row[] }).rows;

  /* One question to the database, for any number of artists. */
  router.get("/", async (req, res, next) => {
    if (!(await hasPlans(db))) return next();
    const { city, style, words, page } = parse(search, req.query);
    const rows = await ask<Found>(sql`SELECT * FROM find_artists(${city}, ${style}, ${words}, ${SHOWN + 1}, ${page * SHOWN})`);
    const places = await ask<{ kind: string; value: string; total: string }>(sql`SELECT * FROM artist_filters()`);
    const only = (kind: string) => places.filter((place) => place.kind === kind).map(({ value, total }) => ({ value, total: Number(total) }));
    res.json({
      artists: rows.slice(0, SHOWN).map((row) => ({
        slug: row.slug,
        name: row.name,
        city: row.city,
        styles: row.styles,
        startingPricePaise: row.starting_price_paise,
        coverId: row.cover_id,
        profilePhotoId: row.profile_photo_id,
        stars: row.stars === null ? null : Number(row.stars),
        reviews: Number(row.reviews),
      })),
      hasMore: rows.length > SHOWN,
      cities: only("city"),
      styles: only("style"),
    });
  });

  /* The same without searching, until "npm run db:setup" ran. */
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
