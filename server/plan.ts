/*
  The artist's plan: a free trial, then one payment for each month.
  Razorpay takes the money. What the browser says about a payment is never
  trusted: the server asks Razorpay itself.
*/
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";

import { auditLog, autopays, payments, studioPlans } from "../database/schema.ts";
import type { Config } from "./config.ts";
import { withStudio, type Database } from "./db.ts";
import { HttpError } from "./http.ts";
import { ask, razorpay, RazorpayError } from "./razorpay.ts";
import { modeOf, readKeys, type Keys } from "./razorpay-keys.ts";

export const TRIAL_DAYS = 15;
export const PLANS = {
  month: { pricePaise: 499_00, months: 1, name: "monthly plan" },
  year: { pricePaise: 4_990_00, months: 12, name: "yearly plan" }, // Two months free
};
export type PlanName = keyof typeof PLANS;
export const PRICES = { month: PLANS.month.pricePaise, year: PLANS.year.pricePaise };
const DAY_MS = 86_400_000;
const GRACE_DAYS = 3; // A bank can need this long for an automatic payment

export const trialEnd = () => new Date(Date.now() + TRIAL_DAYS * DAY_MS);

type Row = Pick<typeof studioPlans.$inferSelect, "trialEndsAt" | "paidUntil">;

export function planState({ trialEndsAt, paidUntil }: Row, hasAutopay = false) {
  const isPaid = paidUntil !== null && paidUntil >= trialEndsAt;
  const until = isPaid ? paidUntil : trialEndsAt;
  const last = until.getTime() + (hasAutopay ? GRACE_DAYS * DAY_MS : 0);
  return {
    state: last <= Date.now() ? ("over" as const) : isPaid ? ("paid" as const) : ("trial" as const),
    until,
  };
}

/* Everyone has a plan. Somebody without one gets the trial now. */
export async function readPlan(db: Database, studioId: string) {
  const find = () => db.select().from(studioPlans).where(eq(studioPlans.studioId, studioId));
  const [plan] = await find();
  if (plan) return plan;
  await db.insert(studioPlans).values({ studioId, trialEndsAt: trialEnd() }).onConflictDoNothing();
  return (await find())[0]!;
}

/* More months, after the days that are left. */
export async function addMonths(tx: Database, studioId: string, plan: PlanName) {
  await readPlan(tx, studioId);
  await tx
    .update(studioPlans)
    .set({
      paidUntil: sql`greatest(now(), ${studioPlans.trialEndsAt}, ${studioPlans.paidUntil}) + make_interval(months => ${PLANS[plan].months}::int)`,
    })
    .where(eq(studioPlans.studioId, studioId));
}

export const nextReceipt = sql<number>`nextval('receipt_numbers')::int`;

/* Razorpay's words for a subscription that takes money. "Pending": the last
   try failed, and Razorpay tries again. */
export const LIVE = ["authenticated", "active", "pending"];

export async function liveAutopay(db: Database, keys: Keys, studioId: string) {
  const [autopay] = await withStudio(db, studioId, (tx) =>
    tx
      .select()
      .from(autopays)
      .where(and(eq(autopays.studioId, studioId), eq(autopays.mode, modeOf(keys)), inArray(autopays.status, LIVE)))
      .orderBy(autopays.createdAt)
      .limit(1),
  );
  return autopay;
}

/* For the browser and the app. Undefined while there is nothing to pay. */
export async function planFor(db: Database, config: Config, studioId: string) {
  const keys = await readKeys(db, config);
  if (!keys) return undefined;
  const autopay = await liveAutopay(db, keys, studioId);
  return {
    ...planState(await readPlan(db, studioId), Boolean(autopay)),
    pricePaise: PRICES.month, // The phone app reads this one
    prices: PRICES,
    autopay: autopay
      ? { plan: autopay.plan, amountPaise: autopay.amountPaise, isRetrying: autopay.status === "pending", nextChargeAt: autopay.nextChargeAt }
      : null,
  };
}

/* Still possible after the plan has ended, so no client is ever left without
   an answer: chatting, the deposit, deleting, and paying. */
const ALWAYS = /^\/api\/(plan|alerts|admin|listing)(\/|$)|^\/api\/rooms\/[^/]+\/(messages|deposit\/answer|unlock)$/;

export function needsPlan(db: Database, config: Config) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const path = (req.baseUrl + req.path).replace(/\/+$/, "");
    if (["GET", "HEAD", "DELETE"].includes(req.method) || ALWAYS.test(path)) return next();
    if ((await planFor(db, config, req.session.studioId))?.state === "over") {
      throw new HttpError(402, "Your plan has ended. You can still read everything and answer your chats.");
    }
    next();
  };
}

/* ---------- Razorpay ---------- */

interface Paid {
  id: string;
  status: string;
  amount: number;
  currency: string;
}

/* Before saving keys: does Razorpay know them? */
export async function checkKeys(keys: Keys) {
  await ask(
    razorpay(keys, "/orders?count=1").catch((error: unknown) => {
      if (error instanceof RazorpayError && error.status === 401) {
        throw new HttpError(400, "Razorpay doesn’t accept these keys. Copy both again. The secret is only shown once, so you may have to make a new key.");
      }
      throw error;
    }),
  );
}

/* The finished payment of an order, if there is one. */
async function findPaid(keys: Keys, orderId: string, amount: number) {
  const read = async () => (await razorpay<{ items: Paid[] }>(keys, `/orders/${orderId}/payments`)).items;
  const matches = (status: string) => (paid: Paid) =>
    paid.status === status && paid.amount === amount && paid.currency === "INR";
  const items = await read().catch((error: unknown) => {
    // Started with other keys, for example in test mode. Must not block paying now.
    if (error instanceof RazorpayError && [400, 404].includes(error.status)) return [];
    throw error;
  });
  const done = items.find(matches("captured"));
  const waiting = items.find(matches("authorized"));
  if (done || !waiting) return done;
  // The bank said yes, but Razorpay still has to take the money.
  await razorpay(keys, `/payments/${waiting.id}/capture`, { amount, currency: "INR" }).catch(() => {});
  return (await read()).find(matches("captured"));
}

/* Looks at every payment that was started but not finished here. The artist
   may have closed the page right after paying. */
export async function settle(db: Database, config: Config, studioId: string, userId: string | null) {
  const keys = await readKeys(db, config);
  if (!keys) return false;
  const open = await withStudio(db, studioId, (tx) =>
    tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.studioId, studioId),
          isNull(payments.paidAt),
          gt(payments.createdAt, new Date(Date.now() - 5 * DAY_MS)),
        ),
      )
      .orderBy(desc(payments.createdAt))
      .limit(5),
  );
  let isPaid = false;
  for (const { id, orderId, amountPaise, plan } of open) {
    const paid = await ask(findPaid(keys, orderId, amountPaise));
    if (!paid) continue;
    isPaid = true;
    await withStudio(db, studioId, async (tx) => {
      // Two checks at the same moment must not add two months.
      const [first] = await tx
        .update(payments)
        .set({ paymentId: paid.id, paidAt: new Date(), receiptNo: nextReceipt })
        .where(and(eq(payments.studioId, studioId), eq(payments.id, id), isNull(payments.paidAt)))
        .returning({ id: payments.id });
      if (!first) return;
      await addMonths(tx, studioId, plan);
      await tx.insert(auditLog).values({ studioId, userId, action: "paid_plan" });
    });
  }
  return isPaid;
}

export async function startPayment(db: Database, keys: Keys, studioId: string, plan: PlanName) {
  const amountPaise = PLANS[plan].pricePaise;
  const order = await ask(
    razorpay<{ id: string }>(keys, "/orders", {
      amount: amountPaise,
      currency: "INR",
      receipt: studioId, // 36 characters, the most is 40
    }),
  );
  await withStudio(db, studioId, (tx) => tx.insert(payments).values({ studioId, orderId: order.id, amountPaise, plan }));
  return { orderId: order.id, keyId: keys.keyId, amountPaise };
}
