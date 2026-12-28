import { and, desc, eq, isNotNull } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import { payments, users } from "../../database/schema.ts";
import { startAutopay, stopAutopay, syncAutopays } from "../autopay.ts";
import type { Config } from "../config.ts";
import { withStudio, type Database } from "../db.ts";
import { HttpError, limiter, parse } from "../http.ts";
import { liveAutopay, planFor, settle, startPayment } from "../plan.ts";
import { readKeys } from "../razorpay-keys.ts";
import { readReceipt, sendReceipt } from "../receipt.ts";

const wanted = z.object({
  plan: z.enum(["month", "year"], "Choose a plan.").default("month"),
  isAutomatic: z.boolean().default(false),
});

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
        .select({ id: payments.id, plan: payments.plan, paymentId: payments.paymentId, amountPaise: payments.amountPaise, paidAt: payments.paidAt })
        .from(payments)
        .where(and(eq(payments.studioId, studioId), isNotNull(payments.paidAt)))
        .orderBy(desc(payments.paidAt))
        .limit(36),
    ),
  });

  /* Did money arrive, from a single payment or an automatic one? */
  async function check(studioId: string, userId: string) {
    const isPaid = await settle(db, config, studioId, userId);
    await syncAutopays(db, config, studioId);
    return isPaid;
  }

  router.get("/", async (req, res) => {
    const { studioId, userId } = req.session;
    // Razorpay being away must not hide the plan itself.
    await check(studioId, userId).catch(() => {});
    res.json(await read(studioId));
  });

  router.post("/check", async (req, res) => {
    const { studioId, userId } = req.session;
    await check(studioId, userId);
    res.json(await read(studioId));
  });

  router.post("/pay", limiter(20, 60), async (req, res) => {
    const { studioId, userId } = req.session;
    const { plan, isAutomatic } = parse(wanted, req.body ?? {});
    const keys = await readKeys(db, config);
    if (!keys) throw new HttpError(404, "There is nothing to pay yet.");
    // Nobody pays twice because the first answer got lost.
    if ((await check(studioId, userId)) || (await liveAutopay(db, keys, studioId))) return void res.json(await read(studioId));
    const [user] = await db.select({ phone: users.phone }).from(users).where(eq(users.id, userId));
    // With their number filled in, the window opens right at the QR code and the UPI apps.
    const order = isAutomatic ? await startAutopay(db, keys, studioId, plan) : await startPayment(db, keys, studioId, plan);
    res.status(201).json({ order: { ...order, phone: user!.phone } });
  });

  router.post("/stop", limiter(20, 60), async (req, res) => {
    await stopAutopay(db, config, req.session.studioId);
    res.json(await read(req.session.studioId));
  });

  router.get("/receipts/:id", limiter(60, 60), async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw new HttpError(404, "This receipt doesn’t exist.");
    sendReceipt(res, await withStudio(db, req.session.studioId, (tx) => readReceipt(tx, id.data)));
  });
  return router;
}
