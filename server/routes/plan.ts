import { and, desc, eq, isNotNull } from "drizzle-orm";
import { Router } from "express";

import { payments } from "../../database/schema.ts";
import type { Config } from "../config.ts";
import { isReady, withStudio, type Database } from "../db.ts";
import { HttpError, limiter } from "../http.ts";
import { canPay, planFor, settle, startPayment } from "../plan.ts";

/* Runs after the login check. */
export function planRoutes(db: Database, config: Config) {
  const router = Router();
  router.use(async (_req, _res, next) => {
    if (!canPay(config) || !(await isReady(db))) throw new HttpError(404, "There is nothing to pay yet.");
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
  });

  router.get("/", async (req, res) => {
    const { studioId, userId } = req.session;
    // Razorpay being away must not hide the plan itself.
    await settle(db, config, studioId, userId).catch(() => {});
    res.json(await read(studioId));
  });

  /* Did the money arrive? */
  router.post("/check", async (req, res) => {
    const { studioId, userId } = req.session;
    await settle(db, config, studioId, userId);
    res.json(await read(studioId));
  });

  router.post("/pay", limiter(20, 60), async (req, res) => {
    const { studioId, userId } = req.session;
    // Nobody pays twice because the first answer got lost.
    if (await settle(db, config, studioId, userId)) return void res.json(await read(studioId));
    res.status(201).json({ order: await startPayment(db, config, studioId) });
  });
  return router;
}
