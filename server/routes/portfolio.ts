import { and, count, eq, min } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import { photoFiles, photos, portfolios } from "../../database/schema.ts";
import { hasExtras, withStudio, type Database } from "../db.ts";
import { needExtras, readExtras, writeExtras } from "../extras.ts";
import { workFile, type Files } from "../files.ts";
import { HttpError, limiter, parse } from "../http.ts";
import { findStudio, readPortfolio, STYLES } from "../portfolio.ts";
import { findTattooStyle } from "../tattoo-styles.ts";

const MAX_PHOTOS = 40;
const MAX_BYTES = { small: 400_000, large: 1_500_000 };

const uuid = z.uuid();
const photoId = (value: unknown) => {
  const id = uuid.safeParse(value);
  if (!id.success) throw new HttpError(404, "This photo doesn’t exist.");
  return id.data;
};

/* The pictures. Anyone may see them, so this needs no login. */
export function photoRoutes(db: Database, files: Files) {
  const router = Router();
  router.get("/:slug/photos/:id/:file", limiter(6000, 15), async (req, res) => {
    const size = { "small.jpg": "small", "large.jpg": "large" }[String(req.params.file)] as
      | "small"
      | "large"
      | undefined;
    const id = photoId(req.params.id);
    if (!size) throw new HttpError(404, "This photo doesn’t exist.");
    const studio = await findStudio(db, req.params.slug);
    const [file] = await withStudio(db, studio.id, (tx) =>
      tx
        .select({ data: photoFiles.data })
        .from(photoFiles)
        .where(
          and(
            eq(photoFiles.studioId, studio.id),
            eq(photoFiles.photoId, id),
            eq(photoFiles.size, size),
          ),
        ),
    );
    if (!file) throw new HttpError(404, "This photo doesn’t exist.");
    const picture = await files.read(file.data, workFile(studio.id, id, size));
    // A photo never changes, a new one gets a new address.
    // Hero and logo can be PNG (for transparency); the file's own bytes say which.
    const type = picture.subarray(0, 4).toString("hex") === "89504e47" ? "image/png" : "image/jpeg";
    res
      .set({
        "Content-Type": type,
        "Cache-Control": "public, max-age=31536000, immutable",
      })
      .send(picture);
  });
  return router;
}

const style = z.enum(["", ...STYLES], "Choose a style from the list.");
const title = z.string().trim().max(80, "That title is too long.");

const detailsForm = z.object({
  bio: z.string().trim().max(1200, "Keep your introduction under 1200 characters."),
  startedYear: z
    .number("Enter a year, such as 2018.")
    .int("Enter a year, such as 2018.")
    .min(1950, "Enter a year, such as 2018.")
    .refine((year) => year <= new Date().getFullYear(), "That year is in the future.")
    .nullable(),
  styles: z
    .array(z.enum(STYLES, "Choose styles from the list."))
    .max(8, "Choose up to 8 styles.")
    .transform((list) => [...new Set(list)]),
  startingPrice: z
    .number("Enter the price in rupees.")
    .int("Enter a price without paise.")
    .min(1, "Enter the price in rupees.")
    .max(1_000_000, "That price is too high.")
    .nullable(),
  // People paste "@name" or the whole link.
  instagram: z
    .string()
    .trim()
    .transform((text) =>
      text.replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, ""),
    )
    .refine((name) => /^[a-z0-9._]{0,30}$/i.test(name), "Check your Instagram name."),
  hours: z.string().trim().max(200, "Keep your opening hours shorter."),
  showAddress: z.boolean(),
  // Left out by an older version of the page: then they stay as they are.
  heroTitle: z.string().trim().max(60, "Keep the heading under 60 characters.").optional(),
  heroText: z.string().trim().max(300, "Keep the description under 300 characters.").optional(),
  contactPhone: z
    .string()
    .trim()
    .refine((text) => text === "" || /^[+0-9 ()-]{8,20}$/.test(text), "Check the business phone number.")
    .optional(),
  contactEmail: z
    .string()
    .trim()
    .max(120, "Keep the email shorter.")
    .refine((text) => text === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text), "Check the email address.")
    .optional(),
  awards: z
    .array(
      z.object({
        title: z.string().trim().min(1, "Write the award name, or remove it.").max(80, "Keep the award name shorter."),
        year: z.string().trim().max(10, "Keep the year shorter."),
      }),
    )
    .max(6, "Add up to 6 awards.")
    .optional(),
  questions: z
    .array(
      z.object({
        question: z.string().trim().min(1, "Write the question, or remove it.").max(80, "Keep the question shorter."),
        answer: z.string().trim().min(1, "Write an answer to each question.").max(400, "Keep the answer shorter."),
      }),
    )
    .max(10, "Add up to 10 questions.")
    .refine(
      (all) => new Set(all.map(({ question }) => question)).size === all.length,
      "You added the same question twice.",
    )
    .default([]),
});

export const image = (max: number) =>
  z.string("Choose a photo.").transform((text, context) => {
    const data = Buffer.from(text, "base64");
    const head = data.subarray(0, 4).toString("hex");
    if (data.length > max) context.addIssue("That photo is too large.");
    else if (!(head.startsWith("ffd8ff") || head === "89504e47") || data.length < 100) {
      context.addIssue("That file isn’t a photo we can use. Try a JPG or PNG.");
    }
    return data;
  });

export const jpeg = (max: number) =>
  z.string("Choose a photo.").transform((text, context) => {
    const data = Buffer.from(text, "base64");
    if (data.length > max) context.addIssue("That photo is too large.");
    else if (data.subarray(0, 3).toString("hex") !== "ffd8ff" || data.length < 100) {
      context.addIssue("That file isn’t a photo we can use. Try a JPG.");
    }
    return data;
  });

const newPhoto = z
  .object({
    kind: z.enum(["work", "profile", "hero", "contact", "logo", "style"]),
    title: title.default(""),
    style: z.string().max(40).default(""),
    width: z.number().int().min(1).max(5000),
    height: z.number().int().min(1).max(5000),
    small: image(MAX_BYTES.small),
    large: image(MAX_BYTES.large),
  })
  .superRefine((photo, context) => {
    if (photo.kind === "style" && !findTattooStyle(photo.style)) {
      context.addIssue({ code: "custom", path: ["style"], message: "Choose a tattoo style from the list." });
    } else if (photo.kind !== "style" && photo.style !== "" && !(STYLES as readonly string[]).includes(photo.style)) {
      context.addIssue({ code: "custom", path: ["style"], message: "Choose a style from the list." });
    }
  });

/* The artist's own side. Runs after the login check. */
export function portfolioRoutes(db: Database, files: Files) {
  const router = Router();
  const forget = async (studioId: string, ids: { id: string }[]) => {
    for (const { id } of ids) for (const size of ["small", "large"] as const) await files.remove(workFile(studioId, id, size));
  };

  const read = async (tx: Database, studioId: string) => ({
    ...(await readPortfolio(tx, studioId)),
    allStyles: STYLES,
    maxPhotos: MAX_PHOTOS,
  });

  router.get("/", async (req, res) => {
    const { studioId } = req.session;
    res.json(await withStudio(db, studioId, (tx) => read(tx, studioId)));
  });

  router.put("/", async (req, res) => {
    const { studioId } = req.session;
    const { startingPrice, heroTitle, heroText, contactPhone, contactEmail, awards, ...form } = parse(detailsForm, req.body);
    const canAdd = await hasExtras(db);
    const values = {
      ...form,
      startingPricePaise: startingPrice === null ? null : startingPrice * 100,
    };
    const portfolio = await withStudio(db, studioId, async (tx) => {
      await tx
        .insert(portfolios)
        .values({ studioId, ...values })
        .onConflictDoUpdate({ target: portfolios.studioId, set: values });
      if (canAdd) {
        const old = await readExtras(tx, studioId);
        await writeExtras(tx, studioId, {
          heroTitle: heroTitle ?? old.heroTitle,
          heroText: heroText ?? old.heroText,
          contactPhone: contactPhone ?? old.contactPhone,
          contactEmail: contactEmail ?? old.contactEmail,
          awards: awards ?? old.awards,
        });
      }
      return read(tx, studioId);
    });
    res.json(portfolio);
  });

  router.post("/photos", async (req, res) => {
    const { studioId } = req.session;
    const { small, large, ...photo } = parse(newPhoto, req.body);
    if (photo.kind !== "work" && photo.kind !== "profile") await needExtras(db);
    let old: { id: string }[] = [];
    const portfolio = await withStudio(db, studioId, async (tx) => {
      // The lock makes uploads at the same moment count one by one.
      await tx.insert(portfolios).values({ studioId }).onConflictDoNothing();
      await tx
        .select({ id: portfolios.studioId })
        .from(portfolios)
        .where(eq(portfolios.studioId, studioId))
        .for("update");
      const sameKind = and(
        eq(photos.studioId, studioId),
        eq(photos.kind, photo.kind),
        ...(photo.kind === "style" ? [eq(photos.style, photo.style)] : []),
      );
      // Hero, About portrait, contact image and logo each hold one picture: a new one replaces the old.
      if (photo.kind !== "work") old = await tx.delete(photos).where(sameKind).returning({ id: photos.id });
      const [now] = await tx
        .select({ total: count(), first: min(photos.position) })
        .from(photos)
        .where(sameKind);
      if ((now?.total ?? 0) >= MAX_PHOTOS) {
        throw new HttpError(400, `You can show ${MAX_PHOTOS} photos. Delete one first.`);
      }
      const [added] = await tx
        .insert(photos)
        .values({ ...photo, studioId, position: (now?.first ?? 0) - 1 }) // Newest first
        .returning({ id: photos.id });
      await tx.insert(photoFiles).values([
        { studioId, photoId: added!.id, size: "small", data: small },
        { studioId, photoId: added!.id, size: "large", data: large },
      ]);
      return read(tx, studioId);
    });
    await forget(studioId, old);
    res.status(201).json(portfolio);
  });

  router.put("/photos/order", async (req, res) => {
    const { studioId } = req.session;
    const { ids } = parse(z.object({ ids: z.array(uuid).max(MAX_PHOTOS) }), req.body);
    const portfolio = await withStudio(db, studioId, async (tx) => {
      for (const [position, id] of ids.entries()) {
        await tx
          .update(photos)
          .set({ position })
          .where(and(eq(photos.studioId, studioId), eq(photos.id, id)));
      }
      return read(tx, studioId);
    });
    res.json(portfolio);
  });

  router.patch("/photos/:id", async (req, res) => {
    const { studioId } = req.session;
    const id = photoId(req.params.id);
    const values = parse(z.object({ title, style }), req.body);
    const portfolio = await withStudio(db, studioId, async (tx) => {
      const changed = await tx
        .update(photos)
        .set(values)
        .where(and(eq(photos.studioId, studioId), eq(photos.id, id)))
        .returning({ id: photos.id });
      if (!changed.length) throw new HttpError(404, "This photo doesn’t exist.");
      return read(tx, studioId);
    });
    res.json(portfolio);
  });

  router.delete("/style-images/:styleId", async (req, res) => {
    await needExtras(db);
    const { studioId } = req.session;
    const styleId = parse(
      z.string().refine((id) => findTattooStyle(id) !== null, "Choose a tattoo style from the list."),
      req.params.styleId,
    );
    let removed: { id: string }[] = [];
    const portfolio = await withStudio(db, studioId, async (tx) => {
      removed = await tx
        .delete(photos)
        .where(and(eq(photos.studioId, studioId), eq(photos.kind, "style"), eq(photos.style, styleId)))
        .returning({ id: photos.id });
      return read(tx, studioId);
    });
    await forget(studioId, removed);
    res.json(portfolio);
  });

  router.delete("/slots/:kind", async (req, res) => {
    await needExtras(db);
    const { studioId } = req.session;
    const kind = parse(z.enum(["hero", "profile", "contact", "logo"]), req.params.kind);
    let removed: { id: string }[] = [];
    const portfolio = await withStudio(db, studioId, async (tx) => {
      removed = await tx
        .delete(photos)
        .where(and(eq(photos.studioId, studioId), eq(photos.kind, kind)))
        .returning({ id: photos.id });
      return read(tx, studioId);
    });
    await forget(studioId, removed);
    res.json(portfolio);
  });

  router.delete("/photos/:id", async (req, res) => {
    const { studioId } = req.session;
    const id = photoId(req.params.id);
    const portfolio = await withStudio(db, studioId, async (tx) => {
      await tx
        .delete(photos)
        .where(and(eq(photos.studioId, studioId), eq(photos.id, id)));
      return read(tx, studioId);
    });
    await forget(studioId, [{ id }]);
    res.json(portfolio);
  });

  return router;
}
