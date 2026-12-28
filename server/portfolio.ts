import { and, asc, avg, count, desc, eq, isNull } from "drizzle-orm";

import { photos, portfolios, reviews, studioPlans, studios } from "../database/schema.ts";
import { isReady, withStudio, type Database } from "./db.ts";
import { HttpError } from "./http.ts";

export const STYLES = [
  "Fine line",
  "Black and grey",
  "Blackwork",
  "Realism",
  "Portrait",
  "Minimal",
  "Geometric",
  "Mandala",
  "Dotwork",
  "Lettering",
  "Religious",
  "Traditional",
  "Neo-traditional",
  "Japanese",
  "Tribal",
  "Colour",
  "Watercolour",
  "Cover-up",
];

const EMPTY = {
  bio: "",
  startedYear: null as number | null,
  styles: [] as string[],
  startingPricePaise: null as number | null,
  instagram: "",
  hours: "",
  showAddress: false,
  questions: [] as { question: string; answer: string }[],
};

export async function findStudio(db: Database, slug: unknown) {
  const fields = {
    id: studios.id,
    name: studios.name,
    city: studios.city,
    address: studios.address,
    slug: studios.slug,
  };
  const isThis = eq(studios.slug, String(slug).toLowerCase());
  // The page of a blocked artist is gone for everybody.
  const [studio] = (await isReady(db))
    ? await db
        .select(fields)
        .from(studios)
        .leftJoin(studioPlans, eq(studioPlans.studioId, studios.id))
        .where(and(isThis, isNull(studioPlans.blockedAt)))
    : await db.select(fields).from(studios).where(isThis);
  if (!studio) throw new HttpError(404, "This booking page doesn’t exist.");
  return studio;
}

export async function readPortfolio(tx: Database, studioId: string) {
  const { studioId: _id, ...details } =
    (await tx.select().from(portfolios).where(eq(portfolios.studioId, studioId)))[0] ??
    { studioId, ...EMPTY };
  const all = await tx
    .select({
      id: photos.id,
      kind: photos.kind,
      title: photos.title,
      style: photos.style,
      width: photos.width,
      height: photos.height,
    })
    .from(photos)
    .where(eq(photos.studioId, studioId))
    .orderBy(asc(photos.position), desc(photos.createdAt));
  const work = all.filter((photo) => photo.kind === "work");
  return {
    details,
    photos: work.map(({ kind, ...photo }) => photo),
    profilePhotoId: all.find((photo) => photo.kind === "profile")?.id ?? null,
  };
}

const SHOWN_REVIEWS = 30;

export async function publicReviews(tx: Database, studioId: string) {
  const visible = and(eq(reviews.studioId, studioId), isNull(reviews.hiddenAt));
  const [all] = await tx.select({ total: count(), stars: avg(reviews.stars) }).from(reviews).where(visible);
  return {
    total: all?.total ?? 0,
    stars: all?.stars ? Math.round(Number(all.stars) * 10) / 10 : null,
    newest: await tx
      .select({ id: reviews.enquiryId, name: reviews.name, stars: reviews.stars, text: reviews.text, reply: reviews.reply, createdAt: reviews.createdAt })
      .from(reviews)
      .where(visible)
      .orderBy(desc(reviews.createdAt))
      .limit(SHOWN_REVIEWS),
  };
}

/* What everybody may see. The address only if the artist chose that. */
export async function publicPage(db: Database, slug: unknown) {
  const studio = await findStudio(db, slug);
  const ready = await isReady(db);
  const { portfolio, rating } = await withStudio(db, studio.id, async (tx) => ({
    portfolio: await readPortfolio(tx, studio.id),
    rating: ready ? await publicReviews(tx, studio.id) : { total: 0, stars: null, newest: [] },
  }));
  const { showAddress, ...details } = portfolio.details;
  return {
    name: studio.name,
    city: studio.city,
    slug: studio.slug,
    address: showAddress ? studio.address : "",
    ...details,
    photos: portfolio.photos,
    profilePhotoId: portfolio.profilePhotoId,
    reviews: rating,
  };
}

const NEWEST = 60;
const SHOWN = 30;

/* The artists in the phone app, the sitemap and for AI assistants: the newest ones
   who show their work. It reads one page after the other, which is fine for a few
   artists. A real directory needs its own search and an artist who chose to be in it. */
export async function shownArtists(db: Database) {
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
  return artists;
}

/* The photo a client pointed at, if it is really this artist's. */
export async function findWork(tx: Database, studioId: string, photoId: string) {
  const [photo] = await tx
    .select({ id: photos.id })
    .from(photos)
    .where(and(eq(photos.studioId, studioId), eq(photos.id, photoId), eq(photos.kind, "work")));
  return photo?.id ?? null;
}
