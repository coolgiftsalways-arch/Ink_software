import { desc, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { studios } from "../database/schema.ts";
import { hasPlans, type Database } from "./db.ts";
import { HttpError, parse } from "./http.ts";
import { isFinished } from "./finished.ts";
import { publicPage } from "./portfolio.ts";

const NEWEST = 60;
const SHOWN = 30;
const MOST_IN_SITEMAP = 5000;

const text = z.string().trim().max(80).catch("").default("");
const search = z.object({ city: text, style: text, words: text, page: z.coerce.number().int().min(0).max(200).catch(0).default(0) });

interface Row {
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

const ask = async <T>(db: Database, query: SQL) => ((await db.execute(query)) as unknown as { rows: T[] }).rows;

/* "Find an artist": everybody with a finished page who didn't turn it off.
   One question to the database, for any number of artists. */
export async function findArtists(db: Database, query: unknown) {
  if (!(await hasPlans(db))) return { artists: await newestArtists(db) };
  const { city, style, words, page } = parse(search, query);
  const rows = await ask<Row>(db, sql`SELECT * FROM find_artists(${city}, ${style}, ${words}, ${SHOWN + 1}, ${page * SHOWN})`);
  const places = await ask<{ kind: string; value: string; total: string }>(db, sql`SELECT * FROM artist_filters()`);
  const only = (kind: string) => places.filter((place) => place.kind === kind).map(({ value, total }) => ({ value, total: Number(total) }));
  return {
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
  };
}

export type FoundArtists = Awaited<ReturnType<typeof findArtists>>;

/* The same without searching, until "npm run db:setup" ran. */
async function newestArtists(db: Database) {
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
    if (!page || !isFinished({ ...page, details: page })) continue;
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
  return artists;
}

/* The address of every artist in the search. An artist who turned the search
   off is not listed anywhere else either. */
export async function listedSlugs(db: Database) {
  if (!(await hasPlans(db))) return (await newestArtists(db)).map(({ slug }) => slug);
  const slugs = new Set<string>();
  const step = 100; // The database never gives more at once
  for (let skip = 0; skip < MOST_IN_SITEMAP; skip += step) {
    const rows = await ask<Row>(db, sql`SELECT slug FROM find_artists('', '', '', ${step}, ${skip})`);
    for (const { slug } of rows) slugs.add(slug);
    if (rows.length < step) break;
  }
  return [...slugs];
}
