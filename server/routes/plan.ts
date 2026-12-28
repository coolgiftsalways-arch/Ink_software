import { and, desc, eq, isNotNull } from "drizzle-orm";
import { Router } from "express";

import { payments, users } from "../../database/schema.ts";
import type { Config } from "../config.ts";
import { withStudio, type Database } from "../db.ts";
import { HttpError, limiter } from "../http.ts";
import { planFor, settle, startPayment } from "../plan.ts";
import { readKeys } from "../razorpay-keys.ts";

/* Runs after the login check. */
export function planRoutes(db: Database, config: Config) {
  const router = Router();
  router.use(async (_req, _res, next) => {
    if (!(await readKeys(db, config))) throw new HttpError(404, "There is nothing to pay yet.");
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
    const keys = await readKeys(db, config);
    if (!keys) throw new HttpError(404, "There is nothing to pay yet.");
    const [user] = await db.select({ phone: users.phone }).from(users).where(eq(users.id, userId));
    // With their number filled in, the window opens right at the QR code and the UPI apps.
    res.status(201).json({ order: { ...(await startPayment(db, keys, studioId)), phone: user!.phone } });
  });
  return router;
}
