import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import { auditLog, autopays, payments, reviews, sessions, studioMembers, studioPlans, studios, users } from "../../database/schema.ts";
import { isAdminLogin } from "../admin-login.ts";
import { knowsAutopays, stopAllAutopays, stopAutopay } from "../autopay.ts";
import { lastPlans, lastReminders } from "../billing.ts";
import { hasOtp, type Config } from "../config.ts";
import { asAdmin, hasPlans, withStudio, type Database } from "../db.ts";
import type { Files } from "../files.ts";
import { HttpError, limiter, parse } from "../http.ts";
import { checkKeys, LIVE, planState, readPlan } from "../plan.ts";
import { PLANS, PRICES } from "../prices.ts";
import { testKeys } from "../razorpay.ts";
import { modeOf, readKeys, savedKeys, saveKeys } from "../razorpay-keys.ts";
import { readReceipt, receiptNumber, sendReceipt } from "../receipt.ts";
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

const keysForm = z.object({
  keyId: z.string("Enter the Key ID.").trim().regex(/^rzp_(test|live)_\w{6,40}$/, "The Key ID starts with rzp_test_ or rzp_live_."),
  keySecret: z.string("Enter the Key Secret.").trim().regex(/^\w{10,80}$/, "This is not a Key Secret. Copy it again from Razorpay."),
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
    if (!(await hasPlans(db))) throw new HttpError(503, "First run npm run db:setup on your computer. It adds the new tables.");
    next();
  });

  async function read() {
    const keys = await readKeys(db, config);
    const saved = await savedKeys(db, config);
    const { artists, totals, paid, shown, size, automatic, chosen, reminded } = await asAdmin(db, async (tx) => ({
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
          plan: payments.plan,
          receiptNo: payments.receiptNo,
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
      automatic: keys
        ? await tx.select({ studioId: autopays.studioId }).from(autopays).where(and(eq(autopays.mode, modeOf(keys)), inArray(autopays.status, LIVE)))
        : [],
      chosen: await lastPlans(tx),
      reminded: await lastReminders(tx),
      size: ((await tx.execute(sql`SELECT pg_database_size(current_database())::text AS bytes`)) as unknown as { rows: { bytes: string }[] }).rows[0]!,
    }));
    const isAutomatic = new Set(automatic.map((row) => row.studioId));
    const planOf = new Map(chosen.map((row) => [row.studioId, row.plan]));
    const remindedAt = new Map(reminded.map((row) => [row.studioId, row.sentAt]));
    const byStudio = new Map(totals.map((row) => [row.studio_id, row]));
    return {
      artists: artists.map(({ trialEndsAt, paidUntil, blockedAt, ...artist }) => {
        const total = byStudio.get(artist.id);
        return {
          ...artist,
          ...(trialEndsAt ? planState({ trialEndsAt, paidUntil }, isAutomatic.has(artist.id)) : { state: "trial" as const, until: null }),
          plan: planOf.get(artist.id) ?? null,
          isAutomatic: isAutomatic.has(artist.id),
          remindedAt: remindedAt.get(artist.id) ?? null,
          isBlocked: blockedAt !== null,
          enquiries: Number(total?.enquiries ?? 0),
          photos: Number(total?.photos ?? 0),
          lastSeenAt: total?.last_seen_at ? new Date(total.last_seen_at).toISOString() : null,
        };
      }),
      payments: paid.slice(0, 100).map(({ receiptNo, ...payment }) => ({ ...payment, receipt: receiptNo && receiptNumber(receiptNo) })),
      totalPaise: paid.reduce((sum, payment) => sum + payment.amountPaise, 0),
      monthPaise: paid.filter(({ paidAt }) => month(paidAt!) === month(new Date())).reduce((sum, { amountPaise }) => sum + amountPaise, 0),
      reviews: shown,
      // Never the secret.
      keys: keys ? { keyId: keys.keyId, isFromPanel: Boolean(saved) } : null,
      prices: PRICES,
      // What the artists who pay now bring in each month. A year counts for twelve.
      perMonthPaise: Object.fromEntries(Object.entries(PLANS).map(([name, plan]) => [name, Math.round(plan.pricePaise / plan.months)])),
      setup: {
        payments: !keys ? "off" : keys.keyId.startsWith("rzp_live_") ? "on" : "test",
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

    // Nobody pays for an account they can’t use.
    if (wanted.action === "block") await stopAutopay(db, config, studio.id);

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

  router.post("/keys/test", limiter(30, 60), async (_req, res) => {
    const keys = await readKeys(db, config);
    if (!keys) throw new HttpError(404, "There are no keys yet.");
    res.json(await testKeys(keys));
  });

  router.post("/keys", limiter(20, 60), async (req, res) => {
    const keys = parse(keysForm, req.body);
    await checkKeys(keys);
    const old = await readKeys(db, config);
    if (old && (modeOf(old) !== modeOf(keys) || !(await knowsAutopays(db, keys)))) await stopAllAutopays(db, config);
    await saveKeys(db, config, keys);
    console.log("Admin: the Razorpay keys were changed");
    res.json(await read());
  });
  router.delete("/keys", async (_req, res) => {
    await stopAllAutopays(db, config);
    await saveKeys(db, config);
    console.log("Admin: the Razorpay keys were removed");
    res.json(await read());
  });

  router.get("/receipts/:id", async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw new HttpError(404, "This receipt doesn’t exist.");
    sendReceipt(res, await asAdmin(db, (tx) => readReceipt(tx, id.data)));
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
