import { randomUUID } from "node:crypto";
import { desc, eq, isNotNull, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import { auditLog, paymentClaims, payments, reviews, sessions, siteSettings, studioMembers, studioPlans, studios, users } from "../../database/schema.ts";
import { isAdminLogin } from "../admin-login.ts";
import { hasOtp, type Config } from "../config.ts";
import { asAdmin, errorCode, hasPayLinks, isReady, withStudio, type Database } from "../db.ts";
import type { Files } from "../files.ts";
import { HttpError, parse } from "../http.ts";
import { addMonth, hasKeys, planState, PRICE_PAISE, readPayLink, readPlan } from "../plan.ts";
import type { Sessions } from "../session.ts";

export async function isAdmin(db: Database, config: Config, userId: string) {
  if (!config.adminPhones.length) return false;
  const [user] = await db.select({ phone: users.phone }).from(users).where(eq(users.id, userId));
  return Boolean(user && config.adminPhones.includes(user.phone));
}

const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("block") }),
  z.object({ action: z.literal("unblock") }),
  z.object({ action: z.literal("give_days"), days: z.number().int().min(1).max(366) }),
], "That change isn’t possible.");

const LINK_HINT = "This is not a Razorpay link. It starts with razorpay.me, rzp.io or pages.razorpay.com.";

/* People often copy a link without the https part. */
const payLink = z.object({
  link: z
    .string()
    .trim()
    .max(300, LINK_HINT)
    .transform((text) => (text && !/^https?:\/\//i.test(text) ? `https://${text}` : text))
    .refine((text) => {
      if (!text) return true; // Takes the link away
      if (!URL.canParse(text)) return false;
      const { protocol, hostname, pathname, username, port } = new URL(text);
      return protocol === "https:" && !username && !port && pathname.length > 1 && ["razorpay.me", "rzp.io", "pages.razorpay.com"].includes(hostname);
    }, LINK_HINT)
    .transform((text) => text && new URL(text).href),
});

/* For example 2026-12, in India. */
const month = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);

interface Totals {
  studio_id: string;
  enquiries: string;
  photos: string;
  last_seen_at: string | Date | null;
}

/* For the owner of the site. Shows artists and payments, never their clients. */
export function adminRoutes(db: Database, config: Config, files: Files, login: Sessions) {
  const router = Router();

  // Either the owner's email login, or an artist on the ADMIN_PHONES list.
  router.use((req, res, next) => (isAdminLogin(req, config) ? next() : login.require(req, res, next)));
  router.use(async (req, _res, next) => {
    // Other artists get the same answer as for a page that doesn't exist.
    if (req.session && !(await isAdmin(db, config, req.session.userId))) throw new HttpError(404, "Not found.");
    if (!(await isReady(db))) throw new HttpError(503, "First run npm run db:setup on your computer. It adds the new tables.");
    next();
  });

  async function read() {
    const link = await readPayLink(db);
    const claims = (await hasPayLinks(db))
      ? await asAdmin(db, (tx) =>
          tx
            .select({ studioId: studios.id, studioName: studios.name, reference: paymentClaims.reference, createdAt: paymentClaims.createdAt })
            .from(paymentClaims)
            .innerJoin(studios, eq(studios.id, paymentClaims.studioId))
            .orderBy(paymentClaims.createdAt),
        )
      : [];
    const { artists, totals, paid, shown, size } = await asAdmin(db, async (tx) => ({
      artists: await tx
        .select({
          id: studios.id,
          name: studios.name,
          city: studios.city,
          slug: studios.slug,
          createdAt: studios.createdAt,
          phone: users.phone,
          trialEndsAt: studioPlans.trialEndsAt,
          paidUntil: studioPlans.paidUntil,
          blockedAt: studioPlans.blockedAt,
        })
        .from(studios)
        .innerJoin(studioMembers, eq(studioMembers.studioId, studios.id))
        .innerJoin(users, eq(users.id, studioMembers.userId))
        .leftJoin(studioPlans, eq(studioPlans.studioId, studios.id))
        .where(eq(studioMembers.role, "owner"))
        .orderBy(desc(studios.createdAt)),
      totals: ((await tx.execute(sql`SELECT * FROM admin_totals()`)) as unknown as { rows: Totals[] }).rows,
      paid: await tx
        .select({
          id: payments.id,
          studioName: studios.name,
          paymentId: payments.paymentId,
          amountPaise: payments.amountPaise,
          paidAt: payments.paidAt,
        })
        .from(payments)
        .innerJoin(studios, eq(studios.id, payments.studioId))
        .where(isNotNull(payments.paidAt))
        .orderBy(desc(payments.paidAt)),
      shown: await tx
        .select({
          studioId: reviews.studioId,
          enquiryId: reviews.enquiryId,
          studioName: studios.name,
          name: reviews.name,
          stars: reviews.stars,
          text: reviews.text,
          isHidden: sql<boolean>`${reviews.hiddenAt} IS NOT NULL`,
          createdAt: reviews.createdAt,
        })
        .from(reviews)
        .innerJoin(studios, eq(studios.id, reviews.studioId))
        .orderBy(desc(reviews.createdAt))
        .limit(50),
      size: ((await tx.execute(sql`SELECT pg_database_size(current_database())::text AS bytes`)) as unknown as { rows: { bytes: string }[] }).rows[0]!,
    }));
    const byStudio = new Map(totals.map((row) => [row.studio_id, row]));
    return {
      artists: artists.map(({ trialEndsAt, paidUntil, blockedAt, ...artist }) => {
        const total = byStudio.get(artist.id);
        return {
          ...artist,
          ...(trialEndsAt ? planState({ trialEndsAt, paidUntil }) : { state: "trial" as const, until: null }),
          isBlocked: blockedAt !== null,
          enquiries: Number(total?.enquiries ?? 0),
          photos: Number(total?.photos ?? 0),
          lastSeenAt: total?.last_seen_at ? new Date(total.last_seen_at).toISOString() : null,
        };
      }),
      payments: paid.slice(0, 100),
      totalPaise: paid.reduce((sum, payment) => sum + payment.amountPaise, 0),
      monthPaise: paid.filter(({ paidAt }) => month(paidAt!) === month(new Date())).reduce((sum, { amountPaise }) => sum + amountPaise, 0),
      reviews: shown,
      claims,
      payLink: link,
      pricePaise: PRICE_PAISE,
      setup: {
        payments: link ? "link" : !hasKeys(config) ? "off" : config.razorpay.keyId.startsWith("rzp_live_") ? "on" : "test",
        otp: config.isDev || hasOtp(config),
        whatsapp: Boolean(config.interakt.apiKey),
        ai: Boolean(config.ai.apiKey),
        photos: files.state(),
        databaseMb: Math.round(Number(size.bytes) / 1_048_576),
      },
    };
  }

  router.get("/", async (_req, res) => void res.json(await read()));

  router.post("/artists/:id", async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    const [studio] = id.success ? await db.select({ id: studios.id }).from(studios).where(eq(studios.id, id.data)) : [];
    if (!studio) throw new HttpError(404, "This artist doesn’t exist.");
    const wanted = parse(change, req.body);
    const own = req.session?.studioId;
    const userId = req.session?.userId ?? null; // Null: the email login
    if (wanted.action === "block" && studio.id === own) throw new HttpError(400, "You can’t block yourself.");

    await withStudio(db, studio.id, async (tx) => {
      const isPaying = planState(await readPlan(tx, studio.id)).state === "paid";
      const { trialEndsAt, paidUntil } = studioPlans;
      await tx
        .update(studioPlans)
        .set(
          wanted.action === "give_days"
            ? { [isPaying ? "paidUntil" : "trialEndsAt"]: sql`greatest(now(), ${trialEndsAt}, ${paidUntil}) + make_interval(days => ${wanted.days}::int)` }
            : { blockedAt: wanted.action === "block" ? new Date() : null },
        )
        .where(eq(studioPlans.studioId, studio.id));
      if (wanted.action === "block") await tx.delete(sessions).where(eq(sessions.studioId, studio.id));
      await tx.insert(auditLog).values({
        studioId: studio.id,
        userId,
        action: wanted.action === "give_days" ? `admin_gave_${wanted.days}_days` : `admin_${wanted.action}ed`,
      });
    });
    res.json(await read());
  });

  router.post("/pay-link", async (req, res) => {
    if (!(await hasPayLinks(db))) throw new HttpError(503, "First run npm run db:setup on your computer. It adds the new tables.");
    const { link } = parse(payLink, req.body);
    await asAdmin(db, (tx) =>
      tx.insert(siteSettings).values({ id: 1, payLink: link }).onConflictDoUpdate({ target: siteSettings.id, set: { payLink: link } }),
    );
    res.json(await read());
  });

  /* The money of an "I have paid" arrived, or it didn't. */
  router.post("/claims/:studioId", async (req, res) => {
    const id = z.uuid().safeParse(req.params.studioId);
    const { isPaid } = parse(z.object({ isPaid: z.boolean() }), req.body);
    if (!id.success || !(await hasPayLinks(db))) throw new HttpError(404, "This payment doesn’t exist.");
    const studioId = id.data;
    await withStudio(db, studioId, async (tx) => {
      // Only one of two clicks finds it, so nobody gets two months.
      const [claim] = await tx.delete(paymentClaims).where(eq(paymentClaims.studioId, studioId)).returning();
      if (!claim) throw new HttpError(409, "You already answered this one.");
      if (isPaid) {
        await tx.insert(payments).values({ studioId, orderId: `link_${randomUUID()}`, paymentId: claim.reference, amountPaise: PRICE_PAISE, paidAt: new Date() });
        await addMonth(tx, studioId);
      }
      await tx.insert(auditLog).values({ studioId, userId: req.session?.userId ?? null, action: isPaid ? "admin_confirmed_payment" : "admin_refused_payment" });
    }).catch((error: unknown) => {
      if (errorCode(error) === "23505") throw new HttpError(409, "This payment ID was already used for another month. Choose “Not received”.");
      throw error;
    });
    res.json(await read());
  });

  router.post("/reviews/:studioId/:enquiryId", async (req, res) => {
    const ids = z.object({ studioId: z.uuid(), enquiryId: z.uuid() }).safeParse(req.params);
    if (!ids.success) throw new HttpError(404, "This review doesn’t exist.");
    const { studioId, enquiryId } = ids.data;
    const { isHidden } = parse(z.object({ isHidden: z.boolean() }), req.body);
    await withStudio(db, studioId, async (tx) => {
      await tx
        .update(reviews)
        .set({ hiddenAt: isHidden ? new Date() : null })
        .where(sql`${reviews.studioId} = ${studioId} AND ${reviews.enquiryId} = ${enquiryId}`);
      await tx.insert(auditLog).values({ studioId, userId: req.session?.userId ?? null, action: isHidden ? "admin_hid_review" : "admin_showed_review" });
    });
    res.json(await read());
  });
  return router;
}
