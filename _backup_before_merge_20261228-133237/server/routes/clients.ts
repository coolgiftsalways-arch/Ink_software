import { and, asc, count, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import { auditLog, clients, consents, enquiries, reviews, studios, studioTexts } from "../../database/schema.ts";
import { readTexts, STANDARD } from "../consent.ts";
import { isReady, withStudio, type Database } from "../db.ts";
import { roomFolder, type Files } from "../files.ts";
import { HttpError, parse } from "../http.ts";

const PAGE_SIZE = 50;

const idOf = (value: unknown, what: string) => {
  const id = z.uuid().safeParse(value);
  if (!id.success) throw new HttpError(404, `This ${what} doesn’t exist.`);
  return id.data;
};

/* The artist's clients, their signed forms and their reviews. Runs after the
   login check. */
export function clientsRoutes(db: Database, files: Files) {
  const router = Router();

  const needReady = async () => {
    if (!(await isReady(db))) throw new HttpError(503, "This part isn’t ready yet. Please try again later.");
  };

  router.get("/clients", async (req, res) => {
    const { studioId } = req.session;
    const { search, amount } = parse(
      z.object({
        search: z.string().trim().max(80).default(""),
        amount: z.coerce.number().int().min(1).max(2000).default(PAGE_SIZE),
      }),
      req.query,
    );
    const like = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;
    const digits = search.replace(/\D/g, "");
    const lastAt = sql<string | null>`max(${enquiries.createdAt})`;
    const rows = await withStudio(db, studioId, (tx) =>
      tx
        .select({
          id: clients.id,
          name: clients.name,
          phone: clients.phone,
          requests: count(enquiries.id),
          tattoos: sql<number>`count(*) FILTER (WHERE ${enquiries.status} = 'completed')::int`,
          lastAt: sql<string>`coalesce(${lastAt}, ${clients.createdAt})`,
        })
        .from(clients)
        .leftJoin(enquiries, and(eq(enquiries.studioId, clients.studioId), eq(enquiries.clientId, clients.id)))
        .where(
          and(
            eq(clients.studioId, studioId),
            search
              ? or(ilike(clients.name, like(search)), /^[\d\s+()-]{3,}$/.test(search) ? ilike(clients.phone, like(digits)) : undefined)
              : undefined,
          ),
        )
        .groupBy(clients.id)
        .orderBy(desc(sql`coalesce(${lastAt}, ${clients.createdAt})`), asc(clients.id))
        .limit(amount + 1),
    );
    res.json({
      clients: rows.slice(0, amount).map((row) => ({ ...row, lastAt: new Date(row.lastAt).toISOString() })),
      hasMore: rows.length > amount,
    });
  });

  router.get("/clients/:id", async (req, res) => {
    const { studioId } = req.session;
    const id = idOf(req.params.id, "client");
    const ready = await isReady(db);
    const client = await withStudio(db, studioId, async (tx) => {
      const [found] = await tx
        .select({ id: clients.id, name: clients.name, phone: clients.phone, createdAt: clients.createdAt })
        .from(clients)
        .where(and(eq(clients.studioId, studioId), eq(clients.id, id)));
      if (!found) throw new HttpError(404, "This client doesn’t exist.");
      return {
        ...found,
        enquiries: await tx
          .select({ id: enquiries.id, idea: enquiries.idea, status: enquiries.status, createdAt: enquiries.createdAt })
          .from(enquiries)
          .where(and(eq(enquiries.studioId, studioId), eq(enquiries.clientId, id)))
          .orderBy(desc(enquiries.createdAt)),
        consents: ready
          ? await tx
              .select({ id: consents.id, tattoo: consents.tattoo, createdAt: consents.createdAt })
              .from(consents)
              .where(and(eq(consents.studioId, studioId), eq(consents.clientId, id)))
              .orderBy(desc(consents.createdAt))
          : [],
      };
    });
    res.json({ client });
  });

  router.patch("/clients/:id", async (req, res) => {
    const { studioId } = req.session;
    const id = idOf(req.params.id, "client");
    const { name } = parse(
      z.object({ name: z.string().trim().min(1, "Enter a name.").max(80, "That name is too long.") }),
      req.body,
    );
    const changed = await withStudio(db, studioId, (tx) =>
      tx
        .update(clients)
        .set({ name })
        .where(and(eq(clients.studioId, studioId), eq(clients.id, id)))
        .returning({ id: clients.id }),
    );
    if (!changed.length) throw new HttpError(404, "This client doesn’t exist.");
    res.json({ ok: true });
  });

  /* Everything about one person, for when they ask for that. */
  router.delete("/clients/:id", async (req, res) => {
    await needReady();
    const { studioId, userId } = req.session;
    const id = idOf(req.params.id, "client");
    const rooms = await withStudio(db, studioId, async (tx) => {
      const own = await tx
        .select({ id: enquiries.id })
        .from(enquiries)
        .where(and(eq(enquiries.studioId, studioId), eq(enquiries.clientId, id)));
      const gone = await tx
        .delete(clients)
        .where(and(eq(clients.studioId, studioId), eq(clients.id, id)))
        .returning({ id: clients.id });
      if (!gone.length) throw new HttpError(404, "This client doesn’t exist.");
      await tx.insert(auditLog).values({ studioId, userId, action: "deleted_client" });
      return own;
    });
    for (const room of rooms) await files.remove(roomFolder(studioId, room.id));
    res.json({ ok: true });
  });

  router.get("/consents/:id", async (req, res) => {
    await needReady();
    const { studioId } = req.session;
    const id = idOf(req.params.id, "form");
    const [consent] = await withStudio(db, studioId, (tx) =>
      tx
        .select({
          id: consents.id,
          clientId: consents.clientId,
          phone: clients.phone,
          tattoo: consents.tattoo,
          legalName: consents.legalName,
          birthDate: consents.birthDate,
          emergency: consents.emergency,
          answers: consents.answers,
          notes: consents.notes,
          text: consents.text,
          signature: consents.signature,
          createdAt: consents.createdAt,
        })
        .from(consents)
        .innerJoin(clients, eq(clients.id, consents.clientId))
        .where(and(eq(consents.studioId, studioId), eq(consents.id, id))),
    );
    if (!consent) throw new HttpError(404, "This form doesn’t exist.");
    res.json({ consent });
  });

  /* ---------- The artist's texts ---------- */

  const texts = async (studioId: string) => {
    const [studio] = await db.select({ name: studios.name }).from(studios).where(eq(studios.id, studioId));
    return {
      texts: await withStudio(db, studioId, (tx) => readTexts(tx, studioId, studio!.name)),
      standard: {
        consent: STANDARD.consent.replaceAll("[studio]", studio!.name),
        aftercare: STANDARD.aftercare,
      },
    };
  };

  router.get("/texts", async (req, res) => {
    await needReady();
    res.json(await texts(req.session.studioId));
  });

  /* An empty text brings the standard one back. */
  router.put("/texts", async (req, res) => {
    await needReady();
    const { studioId, userId } = req.session;
    const text = z.string().trim().max(6000, "Keep the text under 6000 characters.");
    const values = parse(z.object({ consent: text, aftercare: text }), req.body);
    const { standard } = await texts(studioId);
    for (const key of ["consent", "aftercare"] as const) if (values[key] === standard[key]) values[key] = "";
    await withStudio(db, studioId, async (tx) => {
      await tx
        .insert(studioTexts)
        .values({ studioId, ...values })
        .onConflictDoUpdate({ target: studioTexts.studioId, set: values });
      await tx.insert(auditLog).values({ studioId, userId, action: "changed_texts" });
    });
    res.json(await texts(studioId));
  });

  /* ---------- Reviews ---------- */

  const readReviews = (studioId: string) =>
    withStudio(db, studioId, (tx) =>
      tx
        .select({
          id: reviews.enquiryId,
          name: clients.name,
          stars: reviews.stars,
          text: reviews.text,
          reply: reviews.reply,
          createdAt: reviews.createdAt,
        })
        .from(reviews)
        .innerJoin(clients, eq(clients.id, reviews.clientId))
        .where(and(eq(reviews.studioId, studioId), isNull(reviews.hiddenAt)))
        .orderBy(desc(reviews.createdAt))
        .limit(500),
    );

  router.get("/reviews", async (req, res) => {
    res.json({ reviews: (await isReady(db)) ? await readReviews(req.session.studioId) : [] });
  });

  router.put("/reviews/:id/reply", async (req, res) => {
    await needReady();
    const { studioId } = req.session;
    const id = idOf(req.params.id, "review");
    const { reply } = parse(z.object({ reply: z.string().trim().max(600, "Keep your answer under 600 characters.") }), req.body);
    const changed = await withStudio(db, studioId, (tx) =>
      tx
        .update(reviews)
        .set({ reply })
        .where(and(eq(reviews.studioId, studioId), eq(reviews.enquiryId, id)))
        .returning({ id: reviews.enquiryId }),
    );
    if (!changed.length) throw new HttpError(404, "This review doesn’t exist.");
    res.json({ reviews: await readReviews(studioId) });
  });
  return router;
}
