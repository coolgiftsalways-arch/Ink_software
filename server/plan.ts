/*
  The artist's plan: a free trial, then one payment for each month.
  Razorpay takes the money. What the browser says about a payment is never
  trusted: the server asks Razorpay itself.
*/
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";

import { auditLog, payments, studioPlans } from "../database/schema.ts";
import type { Config } from "./config.ts";
import { withStudio, type Database } from "./db.ts";
import { HttpError } from "./http.ts";
import { readKeys, type Keys } from "./razorpay-keys.ts";

export const TRIAL_DAYS = 15;
export const PRICE_PAISE = 499_00;
const DAY_MS = 86_400_000;

export const trialEnd = () => new Date(Date.now() + TRIAL_DAYS * DAY_MS);

type Row = Pick<typeof studioPlans.$inferSelect, "trialEndsAt" | "paidUntil">;

export function planState({ trialEndsAt, paidUntil }: Row) {
  const isPaid = paidUntil !== null && paidUntil >= trialEndsAt;
  const until = isPaid ? paidUntil : trialEndsAt;
  return {
    state: until <= new Date() ? ("over" as const) : isPaid ? ("paid" as const) : ("trial" as const),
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

/* For the browser and the app. Undefined while there is nothing to pay. */
export async function planFor(db: Database, config: Config, studioId: string) {
  if (!(await readKeys(db, config))) return undefined;
  return { ...planState(await readPlan(db, studioId)), pricePaise: PRICE_PAISE };
}

/* Still possible after the plan has ended, so no client is ever left without
   an answer: chatting, the deposit, deleting, and paying. */
const ALWAYS = /^\/api\/(plan|alerts|admin)(\/|$)|^\/api\/rooms\/[^/]+\/(messages|deposit\/answer|unlock)$/;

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

class RazorpayError extends Error {
  constructor(readonly status: number, reason: string) {
    super(`Razorpay said ${status}: ${reason}`);
  }
}

async function razorpay<T>({ keyId, keySecret }: Keys, path: string, body?: object): Promise<T> {
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const answer = (await response.json().catch(() => null)) as any;
  if (!response.ok) throw new RazorpayError(response.status, answer?.error?.description ?? "no reason");
  return answer as T;
}

/* Problems at Razorpay go in the log. The artist gets a clear sentence. */
async function ask<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error("Payment:", (error as Error).message);
    throw new HttpError(502, "The payment service isn’t answering. Please try again in a minute.");
  }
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
export async function settle(db: Database, config: Config, studioId: string, userId: string) {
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
  for (const { id, orderId, amountPaise } of open) {
    const paid = await ask(findPaid(keys, orderId, amountPaise));
    if (!paid) continue;
    isPaid = true;
    await withStudio(db, studioId, async (tx) => {
      // Two checks at the same moment must not add two months.
      const [first] = await tx
        .update(payments)
        .set({ paymentId: paid.id, paidAt: new Date() })
        .where(and(eq(payments.studioId, studioId), eq(payments.id, id), isNull(payments.paidAt)))
        .returning({ id: payments.id });
      if (!first) return;
      await readPlan(tx, studioId);
      await tx
        .update(studioPlans)
        .set({
          paidUntil: sql`greatest(now(), ${studioPlans.trialEndsAt}, ${studioPlans.paidUntil}) + interval '1 month'`,
        })
        .where(eq(studioPlans.studioId, studioId));
      await tx.insert(auditLog).values({ studioId, userId, action: "paid_plan" });
    });
  }
  return isPaid;
}

export async function startPayment(db: Database, keys: Keys, studioId: string) {
  const order = await ask(
    razorpay<{ id: string }>(keys, "/orders", {
      amount: PRICE_PAISE,
      currency: "INR",
      receipt: studioId, // 36 characters, the most is 40
    }),
  );
  await withStudio(db, studioId, (tx) =>
    tx.insert(payments).values({ studioId, orderId: order.id, amountPaise: PRICE_PAISE }),
  );
  return { orderId: order.id, keyId: keys.keyId, amountPaise: PRICE_PAISE };
}
