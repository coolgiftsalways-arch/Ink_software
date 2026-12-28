/*
  Runs every hour on the live site: collects automatic payments, and reminds
  artists before their plan ends.
*/
import { and, desc, eq, gt, inArray, isNull, lt, max, or } from "drizzle-orm";

import { autopays, payments, planReminders, studioMembers, studioPlans, studios, users } from "../database/schema.ts";
import type { Alerts } from "./alerts.ts";
import { rupees } from "./automations.ts";
import { syncAutopays } from "./autopay.ts";
import type { Config } from "./config.ts";
import { asAdmin, type Database } from "./db.ts";
import { LIVE, planState, settle } from "./plan.ts";
import { PRICES } from "./prices.ts";
import { modeOf, readKeys } from "./razorpay-keys.ts";
import { daytime, readableDay } from "./time.ts";
import { sendTemplate } from "./whatsapp.ts";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/* Which reminder fits now, if any. */
function reminderFor(until: Date, now: Date) {
  const left = until.getTime() - now.getTime();
  if (left > 3 * DAY_MS || left < -2 * DAY_MS) return undefined;
  return left > DAY_MS ? "3_days" : left > 0 ? "1_day" : "ended";
}

export function createBilling(db: Database, config: Config, alerts: Alerts) {
  async function remind(now: Date) {
    const keys = await readKeys(db, config);
    if (!keys || daytime(now) !== now) return; // Not at night
    const all = await asAdmin(db, async (tx) => ({
      artists: await tx
        .select({ studioId: studios.id, name: studios.name, phone: users.phone, trialEndsAt: studioPlans.trialEndsAt, paidUntil: studioPlans.paidUntil })
        .from(studioPlans)
        .innerJoin(studios, eq(studios.id, studioPlans.studioId))
        .innerJoin(studioMembers, and(eq(studioMembers.studioId, studios.id), eq(studioMembers.role, "owner")))
        .innerJoin(users, eq(users.id, studioMembers.userId))
        .where(isNull(studioPlans.blockedAt)),
      automatic: await tx.select({ studioId: autopays.studioId }).from(autopays).where(and(eq(autopays.mode, modeOf(keys)), inArray(autopays.status, LIVE))),
    }));
    const automatic = new Set(all.automatic.map(({ studioId }) => studioId));
    for (const { studioId, name, phone, ...row } of all.artists) {
      const { until } = planState(row);
      const kind = reminderFor(until, now);
      if (!kind || automatic.has(studioId)) continue;
      const claim = { studioId, kind, until };
      const [isNew] = await asAdmin(db, (tx) => tx.insert(planReminders).values(claim).onConflictDoNothing().returning());
      if (!isNew) continue;

      const isPaid = row.paidUntil !== null && row.paidUntil >= row.trialEndsAt;
      const what = isPaid ? "Your plan" : "Your free trial";
      const devices = await alerts.send(studioId, {
        title: kind === "ended" ? `${what} has ended` : `${what} ends ${kind === "1_day" ? "soon" : `on ${readableDay(until)}`}`,
        body: kind === "ended"
          ? "Your page stays online. Continue to make quotes, designs and bookings again."
          : `Continue for ${rupees(PRICES.month)} a month. The days you have left are never lost.`,
        url: "/settings/plan",
        tag: "plan",
      });
      const template = config.interakt.templates.plan_reminder;
      if (kind === "ended" || !config.interakt.apiKey || !template) continue;
      const { status } = await sendTemplate(config, {
        id: `plan-${studioId}`,
        phone,
        template,
        // The text of the template is in README.md.
        values: [name.replace(/\s+/g, " ").slice(0, 60), readableDay(until), rupees(PRICES.month), `${config.siteUrl}/settings/plan`],
      });
      // Nothing went out at all: the next hour tries again.
      if (status === "retry" && !devices) {
        await asAdmin(db, (tx) =>
          tx.delete(planReminders).where(and(eq(planReminders.studioId, studioId), eq(planReminders.kind, kind), eq(planReminders.until, until))),
        );
      }
    }
  }

  async function collect(now: Date) {
    const keys = await readKeys(db, config);
    if (!keys) return;
    const day = new Date(now.getTime() - DAY_MS);
    const due = await asAdmin(db, async (tx) => ({
      automatic: await tx
        .selectDistinct({ studioId: autopays.studioId })
        .from(autopays)
        .where(
          and(
            eq(autopays.mode, modeOf(keys)),
            or(
              // Once a day anyway: somebody can also stop it in their UPI app.
              and(inArray(autopays.status, LIVE), or(lt(autopays.nextChargeAt, now), lt(autopays.checkedAt, day), eq(autopays.status, "pending"))),
              and(eq(autopays.status, "created"), gt(autopays.createdAt, day)),
            ),
          ),
        ),
      // Paid, and closed the page before it was confirmed.
      open: await tx.selectDistinct({ studioId: payments.studioId }).from(payments).where(and(isNull(payments.paidAt), gt(payments.createdAt, day))),
    }));
    for (const { studioId } of due.automatic) await syncAutopays(db, config, studioId).catch(() => {}); // It's in the log
    for (const { studioId } of due.open) await settle(db, config, studioId, null).catch(() => {});
  }

  /* First the money, so nobody who just paid gets a reminder. */
  async function run(now = new Date()) {
    await collect(now);
    await remind(now);
  }

  return {
    run,
    start() {
      const safely = () => void run().catch((error) => console.error("Billing:", error.cause?.message ?? error.message));
      const first = setTimeout(safely, 60_000);
      const timer = setInterval(safely, HOUR_MS);
      return () => {
        clearTimeout(first);
        clearInterval(timer);
      };
    },
  };
}

/* For the admin panel: when each artist was last reminded. */
export const lastReminders = (tx: Database) =>
  tx.select({ studioId: planReminders.studioId, sentAt: max(planReminders.sentAt) }).from(planReminders).groupBy(planReminders.studioId);

/* And what each paying artist chose last. */
export const lastPlans = (tx: Database) =>
  tx
    .selectDistinctOn([payments.studioId], { studioId: payments.studioId, plan: payments.plan, amountPaise: payments.amountPaise })
    .from(payments)
    .where(gt(payments.receiptNo, 0))
    .orderBy(payments.studioId, desc(payments.paidAt));
