import { and, desc, eq, isNotNull } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import { auditLog, paymentClaims, payments } from "../../database/schema.ts";
import type { Config } from "../config.ts";
import { hasPayLinks, withStudio, type Database } from "../db.ts";
import { HttpError, limiter, parse } from "../http.ts";
import { hasKeys, payWay, planFor, readPayLink, settle, startPayment } from "../plan.ts";

const claim = z.object({
  reference: z.string().trim().max(60, "This payment ID is too long.").regex(/^[\w-]*$/, "A payment ID has only letters and numbers, like pay_AbC123."),
});

/* Runs after the login check. */
export function planRoutes(db: Database, config: Config) {
  const router = Router();
  router.use(async (_req, _res, next) => {
    if (!(await payWay(db, config))) throw new HttpError(404, "There is nothing to pay yet.");
    next();
  });

  const read = async (studioId: string) => ({
    plan: await planFor(db, config, studioId),
    payments: await withStudio(db, studioId, (tx) =>
      tx
        .select({ id: payments.id, paymentId: payments.paymentId, amountPaise: payments.amountPaise, paidAt: payments.paidAt })
        .from(payments)
        .where(and(eq(payments.studioId, studioId), isNotNull(payments.paidAt)))
        .orderBy(desc(payments.paidAt))
        .limit(24),
    ),
    link: await readPayLink(db), // Empty: with Razorpay's own window
    claim: (await hasPayLinks(db))
      ? ((await withStudio(db, studioId, (tx) =>
          tx.select({ createdAt: paymentClaims.createdAt }).from(paymentClaims).where(eq(paymentClaims.studioId, studioId)),
        ))[0] ?? null)
      : null,
  });

  router.get("/", async (req, res) => {
    const { studioId, userId } = req.session;
    // Razorpay being away must not hide the plan itself.
    if (hasKeys(config)) await settle(db, config, studioId, userId).catch(() => {});
    res.json(await read(studioId));
  });

  /* Did the money arrive? */
  router.post("/check", async (req, res) => {
    const { studioId, userId } = req.session;
    if (hasKeys(config)) await settle(db, config, studioId, userId);
    res.json(await read(studioId));
  });

  router.post("/pay", limiter(20, 60), async (req, res) => {
    const { studioId, userId } = req.session;
    if ((await payWay(db, config)) !== "keys") throw new HttpError(409, "Please open this page again, and pay with the new button.");
    // Nobody pays twice because the first answer got lost.
    if (await settle(db, config, studioId, userId)) return void res.json(await read(studioId));
    res.status(201).json({ order: await startPayment(db, config, studioId) });
  });

  /* "I have paid", after paying through the link. It gives nothing yet. */
  router.post("/claim", limiter(10, 60), async (req, res) => {
    const { studioId, userId } = req.session;
    if ((await payWay(db, config)) !== "link") throw new HttpError(409, "Please open this page again.");
    const reference = parse(claim, req.body).reference || null;
    await withStudio(db, studioId, async (tx) => {
      await tx
        .insert(paymentClaims)
        .values({ studioId, reference })
        .onConflictDoUpdate({ target: paymentClaims.studioId, set: { reference } });
      await tx.insert(auditLog).values({ studioId, userId, action: "said_paid" });
    });
    res.status(201).json(await read(studioId));
  });
  return router;
}
