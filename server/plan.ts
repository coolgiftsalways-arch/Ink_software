/*
  The artist's plan: a free trial, then one payment for each month.
  Razorpay takes the money, in one of two ways:
  - With API keys. What the browser says about a payment is never trusted: the
    server asks Razorpay itself.
  - Through a link that the owner saved in the admin panel. A link can't tell
    who paid, so the owner confirms each payment. The link goes first.
*/
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";

import { auditLog, payments, siteSettings, studioPlans } from "../database/schema.ts";
import type { Config } from "./config.ts";
import { hasPayLinks, isReady, withStudio, type Database } from "./db.ts";
import { HttpError } from "./http.ts";

export const TRIAL_DAYS = 15;
export const PRICE_PAISE = 499_00;
const DAY_MS = 86_400_000;

export const hasKeys = ({ razorpay }: Config) => Boolean(razorpay.keyId && razorpay.keySecret);

export async function readPayLink(db: Database) {
  if (!(await hasPayLinks(db))) return "";
  const [settings] = await db.select({ payLink: siteSettings.payLink }).from(siteSettings);
  return settings?.payLink ?? "";
}

/* Empty: there is no way to pay, so everything is free. */
export async function payWay(db: Database, config: Config): Promise<"link" | "keys" | ""> {
  if (!(await isReady(db))) return "";
  return (await readPayLink(db)) ? "link" : hasKeys(config) ? "keys" : "";
}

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

/* One more month, after the days that are left. */
export async function addMonth(tx: Database, studioId: string) {
  await readPlan(tx, studioId);
  await tx
    .update(studioPlans)
    .set({ paidUntil: sql`greatest(now(), ${studioPlans.trialEndsAt}, ${studioPlans.paidUntil}) + interval '1 month'` })
    .where(eq(studioPlans.studioId, studioId));
}

/* For the browser and the app. Undefined while there is nothing to pay. */
export async function planFor(db: Database, config: Config, studioId: string) {
  if (!(await payWay(db, config))) return undefined;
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

async function razorpay<T>({ razorpay: { keyId, keySecret } }: Config, path: string, body?: object): Promise<T> {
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
  if (!response.ok) throw new Error(`Razorpay said ${response.status}: ${answer?.error?.description ?? "no reason"}`);
  return answer as T;
}

/* Problems at Razorpay go in the log. The artist gets a clear sentence. */
async function ask<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    console.error("Payment:", (error as Error).message);
    throw new HttpError(502, "The payment service isn’t answering. Please try again in a minute.");
  }
}

/* The finished payment of an order, if there is one. */
async function findPaid(config: Config, orderId: string, amount: number) {
  const read = async () => (await razorpay<{ items: Paid[] }>(config, `/orders/${orderId}/payments`)).items;
  const matches = (status: string) => (paid: Paid) =>
    paid.status === status && paid.amount === amount && paid.currency === "INR";
  const items = await read();
  const done = items.find(matches("captured"));
  const waiting = items.find(matches("authorized"));
  if (done || !waiting) return done;
  // The bank said yes, but Razorpay still has to take the money.
  await razorpay(config, `/payments/${waiting.id}/capture`, { amount, currency: "INR" }).catch(() => {});
  return (await read()).find(matches("captured"));
}

/* Looks at every payment that was started but not finished here. The artist
   may have closed the page right after paying. */
export async function settle(db: Database, config: Config, studioId: string, userId: string) {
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
    const paid = await ask(findPaid(config, orderId, amountPaise));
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
      await addMonth(tx, studioId);
      await tx.insert(auditLog).values({ studioId, userId, action: "paid_plan" });
    });
  }
  return isPaid;
}

export async function startPayment(db: Database, config: Config, studioId: string) {
  const order = await ask(
    razorpay<{ id: string }>(config, "/orders", {
      amount: PRICE_PAISE,
      currency: "INR",
      receipt: studioId, // 36 characters, the most is 40
    }),
  );
  await withStudio(db, studioId, (tx) =>
    tx.insert(payments).values({ studioId, orderId: order.id, amountPaise: PRICE_PAISE }),
  );
  return { orderId: order.id, keyId: config.razorpay.keyId, amountPaise: PRICE_PAISE };
}
