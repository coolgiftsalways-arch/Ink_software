/*
  Automatic payment, with Razorpay Subscriptions (UPI AutoPay or a card).
  Razorpay takes the money by itself. Nothing here trusts the browser or waits
  for a message from Razorpay: the server asks what was paid, when the artist
  opens the plan and every hour (server/billing.ts).
*/
import { and, desc, eq, gt, inArray, or } from "drizzle-orm";

import { auditLog, autopays, payments } from "../database/schema.ts";
import type { Config } from "./config.ts";
import { asAdmin, withStudio, type Database } from "./db.ts";
import { HttpError } from "./http.ts";
import { addMonths, LIVE, liveAutopay, nextReceipt, planState, readPlan } from "./plan.ts";
import { PLANS, type PlanName } from "./prices.ts";
import { ask, razorpay, RazorpayError } from "./razorpay.ts";
import { modeOf, readKeys, type Keys } from "./razorpay-keys.ts";

const DAY_MS = 86_400_000;
const YEARS = 10; // Razorpay wants an end. The artist can stop at any time.
const isUnknown = (error: unknown) => error instanceof RazorpayError && [400, 404].includes(error.status);

interface Subscription {
  id: string;
  status: string;
  short_url: string; // Razorpay's page to agree on
  charge_at: number | null; // In seconds
}
interface Invoice {
  id: string;
  order_id: string | null;
  payment_id: string | null;
  status: string;
  amount: number;
  currency: string;
  paid_at: number | null;
}

/* Razorpay needs its own copy of a plan. One for each price is enough. */
async function razorpayPlan(db: Database, keys: Keys, plan: PlanName) {
  const { pricePaise, name } = PLANS[plan];
  const [known] = await asAdmin(db, (tx) =>
    tx
      .select({ id: autopays.razorpayPlanId })
      .from(autopays)
      .where(and(eq(autopays.mode, modeOf(keys)), eq(autopays.plan, plan), eq(autopays.amountPaise, pricePaise)))
      .orderBy(desc(autopays.createdAt))
      .limit(1),
  );
  // Other keys can belong to another account, which doesn't know the plan.
  if (known && (await razorpay(keys, `/plans/${known.id}`).then(() => true, () => false))) return known.id;
  const made = await razorpay<{ id: string }>(keys, "/plans", {
    period: plan === "year" ? "yearly" : "monthly",
    interval: 1,
    item: { name: `Ink Convention, ${name}`, amount: pricePaise, currency: "INR" },
  });
  return made.id;
}

export async function startAutopay(db: Database, keys: Keys, studioId: string, plan: PlanName) {
  const { until } = planState(await readPlan(db, studioId));
  // Days that are free or paid already are never lost: the first payment comes after them.
  const startsAt = until.getTime() > Date.now() + DAY_MS ? until : null;
  const { id, planId, url } = await ask(
    (async () => {
      const planId = await razorpayPlan(db, keys, plan);
      const { id, short_url } = await razorpay<Subscription>(keys, "/subscriptions", {
        plan_id: planId,
        total_count: plan === "year" ? YEARS : YEARS * 12,
        customer_notify: true,
        ...(startsAt && { start_at: Math.floor(startsAt.getTime() / 1000) }),
        notes: { studio: studioId },
      });
      return { id, planId, url: short_url };
    })().catch((error: unknown) => {
      if (!isUnknown(error)) throw error;
      // Subscriptions have to be turned on in the Razorpay account.
      console.error("Automatic payment:", (error as Error).message);
      throw new HttpError(503, "Automatic payment isn’t available yet. Please pay once instead.");
    }),
  );
  const amountPaise = PLANS[plan].pricePaise;
  await withStudio(db, studioId, (tx) =>
    tx.insert(autopays).values({ subscriptionId: id, studioId, mode: modeOf(keys), razorpayPlanId: planId, plan, amountPaise, nextChargeAt: startsAt }),
  );
  return url;
}

/* Asks Razorpay about this artist's subscriptions, and adds what was paid. */
export async function syncAutopays(db: Database, config: Config, studioId: string) {
  const keys = await readKeys(db, config);
  if (!keys) return;
  const mine = await withStudio(db, studioId, (tx) =>
    tx
      .select()
      .from(autopays)
      .where(
        and(
          eq(autopays.studioId, studioId),
          eq(autopays.mode, modeOf(keys)),
          or(inArray(autopays.status, LIVE), and(eq(autopays.status, "created"), gt(autopays.createdAt, new Date(Date.now() - 2 * DAY_MS)))),
        ),
      )
      .orderBy(autopays.createdAt),
  );
  let live = "";
  for (const autopay of mine) {
    const { subscriptionId, plan, amountPaise } = autopay;
    const found = await ask(
      Promise.all([
        razorpay<Subscription>(keys, `/subscriptions/${subscriptionId}`),
        razorpay<{ items: Invoice[] }>(keys, `/invoices?subscription_id=${subscriptionId}&count=100`),
      ]).catch((error: unknown) => {
        if (isUnknown(error)) return undefined; // Another Razorpay account
        throw error;
      }),
    );
    let status = found?.[0].status ?? "unknown";
    const paid = (found?.[1].items ?? []).filter(
      (invoice) => invoice.status === "paid" && invoice.payment_id && invoice.amount === amountPaise && invoice.currency === "INR",
    );
    // Turned on twice, in two windows: only the first one goes on.
    if (LIVE.includes(status)) {
      if (live) {
        await ask(razorpay(keys, `/subscriptions/${subscriptionId}/cancel`, {}));
        status = "cancelled";
      } else live = subscriptionId;
    }
    await withStudio(db, studioId, async (tx) => {
      for (const { id, order_id, payment_id, paid_at } of paid) {
        const [known] = await tx.select({ id: payments.id }).from(payments).where(eq(payments.paymentId, payment_id!));
        if (known) continue;
        const [added] = await tx
          .insert(payments)
          .values({ studioId, orderId: order_id ?? id, paymentId: payment_id, amountPaise, plan, paidAt: paid_at ? new Date(paid_at * 1000) : new Date(), receiptNo: nextReceipt })
          .onConflictDoNothing() // Two checks at the same moment
          .returning({ id: payments.id });
        if (!added) continue;
        await addMonths(tx, studioId, plan);
        await tx.insert(auditLog).values({ studioId, userId: null, action: "paid_plan_automatically" });
      }
      const chargeAt = found?.[0].charge_at;
      await tx
        .update(autopays)
        .set({ status, checkedAt: new Date(), nextChargeAt: chargeAt ? new Date(chargeAt * 1000) : null })
        .where(eq(autopays.subscriptionId, subscriptionId));
    });
  }
}

/* Stops at once. The days that were paid stay. */
export async function stopAutopay(db: Database, config: Config, studioId: string) {
  const keys = await readKeys(db, config);
  if (!keys) return;
  await syncAutopays(db, config, studioId);
  const autopay = await liveAutopay(db, keys, studioId);
  if (!autopay) return;
  await ask(razorpay(keys, `/subscriptions/${autopay.subscriptionId}/cancel`, {}));
  await withStudio(db, studioId, (tx) =>
    tx.update(autopays).set({ status: "cancelled", nextChargeAt: null }).where(eq(autopays.subscriptionId, autopay.subscriptionId)),
  );
}

/* Before the keys go away. Otherwise Razorpay would keep taking money that
   this site no longer sees. */
export async function stopAllAutopays(db: Database, config: Config) {
  const keys = await readKeys(db, config);
  if (!keys) return;
  const isDead = await razorpay(keys, "/orders?count=1").then(
    () => false,
    (error: unknown) => error instanceof RazorpayError && error.status === 401,
  );
  // Razorpay doesn't accept them any more, so nothing can be stopped with them.
  if (isDead) return console.warn("Automatic payments: check Subscriptions in the old Razorpay account.");
  const live = await asAdmin(db, (tx) =>
    tx.selectDistinct({ studioId: autopays.studioId }).from(autopays).where(and(eq(autopays.mode, modeOf(keys)), inArray(autopays.status, LIVE))),
  );
  for (const { studioId } of live) await stopAutopay(db, config, studioId);
}

/* New keys of the same account still know its subscriptions. */
export async function knowsAutopays(db: Database, keys: Keys) {
  const [live] = await asAdmin(db, (tx) =>
    tx.select({ id: autopays.subscriptionId }).from(autopays).where(and(eq(autopays.mode, modeOf(keys)), inArray(autopays.status, LIVE))).orderBy(desc(autopays.createdAt)).limit(1),
  );
  if (!live) return true;
  return ask(
    razorpay(keys, `/subscriptions/${live.id}`).then(() => true).catch((error: unknown) => {
      if (isUnknown(error)) return false;
      throw error;
    }),
  );
}
