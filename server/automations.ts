import { and, count, desc, eq, gt, ne, sql } from "drizzle-orm";

import {
  appointments,
  automationSettings,
  clients,
  enquiries,
  messageKind,
  messages,
  quotes,
  reviews,
  studioMembers,
  studios,
  users,
} from "../database/schema.ts";
import type { Config } from "./config.ts";
import { withStudio, type Database } from "./db.ts";
import { indianMobile } from "./phone.ts";
import type { MessageJob, Schedule } from "./queue.ts";
import { readLink } from "./room-link.ts";
import { roomToken } from "./secrets.ts";
import { daytime, indiaDay, indiaTime, readableDay, readableTime } from "./time.ts";
import { sendTemplate } from "./whatsapp.ts";

export type Kind = (typeof messageKind.enumValues)[number];

/*
  The texts to submit in Interakt, word for word. {{1}} and so on are filled
  in for each message. README.md explains how to connect them.
*/
export const AUTOMATIONS: Record<
  Kind,
  { title: string; when: string; to: "client" | "artist"; text: string; sample: string[] }
> = {
  request_received: {
    title: "Request received",
    when: "Right after a client sends a request",
    to: "client",
    text: "Hi {{1}}, your tattoo request reached {{2}}. They will reply to you on WhatsApp with a price and a date. Reply STOP to stop these messages.",
    sample: ["Riya", "Black Lotus Tattoo"],
  },
  artist_alert: {
    title: "New request alert",
    when: "Right after a client sends a request",
    to: "artist",
    text: "New tattoo request from {{1}}: {{2}}. Budget: {{3}}. Open Ink Convention to reply.",
    sample: ["Riya", "Black and grey fern", "₹5,000 to ₹10,000"],
  },
  quote_follow_up: {
    title: "Quote follow-up",
    when: "On the follow-up day, if the client hasn’t booked",
    to: "client",
    text: "Hi {{1}}, {{2}} sent you a quote of {{3}} for your tattoo. Would you like to go ahead? Please message them on WhatsApp: {{4}}. Reply STOP to stop these messages.",
    sample: ["Riya", "Black Lotus Tattoo", "₹8,000", "+91 98765 43210"],
  },
  booking_confirmed: {
    title: "Booking confirmation",
    when: "Right after you book a date, or change it",
    to: "client",
    text: "Hi {{1}}, your tattoo at {{2}} is booked for {{3}} at {{4}}. Address: {{5}}. To change it, please message them on WhatsApp: {{6}}. Reply STOP to stop these messages.",
    sample: ["Riya", "Black Lotus Tattoo", "Friday, 8 January", "4:00 pm", "12 Hill Road, Mumbai", "+91 98765 43210"],
  },
  booking_reminder: {
    title: "Booking reminder",
    when: "At 10 am, the day before the tattoo",
    to: "client",
    text: "Hi {{1}}, a reminder of your tattoo at {{2}} on {{3}} at {{4}}. Address: {{5}}. If you can’t make it, please message them on WhatsApp: {{6}}. Reply STOP to stop these messages.",
    sample: ["Riya", "Black Lotus Tattoo", "Friday, 8 January", "4:00 pm", "12 Hill Road, Mumbai", "+91 98765 43210"],
  },
  aftercare: {
    title: "Aftercare",
    when: "Right after you tap “Tattoo done”",
    to: "client",
    text: "Hi {{1}}, thank you for getting your tattoo at {{2}}. Here is how to take care of it: {{3}} . Questions? Please message them on WhatsApp: {{4}}. Reply STOP to stop these messages.",
    sample: ["Riya", "Black Lotus Tattoo", "https://inkconvention.com/room/…", "+91 98765 43210"],
  },
  review_request: {
    title: "Review request",
    when: "Two weeks after the tattoo, if there is no review yet",
    to: "client",
    text: "Hi {{1}}, how is your tattoo from {{2}} healing? If you are happy with it, a short review helps them a lot: {{3}} . Reply STOP to stop these messages.",
    sample: ["Riya", "Black Lotus Tattoo", "https://inkconvention.com/room/…"],
  },
};

const FOLLOW_UP_HOUR = 10;
const REMINDER_HOUR = 10;
const REVIEW_HOUR = 11;
const REVIEW_DAYS = 14;
const DAILY_LIMIT = 100; // Per studio. Protects the WhatsApp bill.

export const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN")}`;

const fill = (text: string, values: string[]) =>
  text.replace(/\{\{(\d)\}\}/g, (_, index) => values[Number(index) - 1] ?? "");

/* ---------- Making values safe ----------
   Names and ideas come from a public form. Links are removed, so nobody can
   use our WhatsApp number to send theirs. */

const plain = (value: string, max: number, fallback = "a tattoo") => {
  const text = value
    .replace(/\S*(:\/\/|www\.|\w\.\w{2,})\S*/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text) || fallback;
};

const readablePhone = (phone: string) =>
  phone.replace(/^91(\d{5})(\d{5})$/, "+91 $1 $2");

const firstName = (name: string) =>
  (name.trim().split(/\s+/)[0] ?? "").replace(/[^\p{L}\p{M}'-]/gu, "").slice(0, 30) || "there";

/* ---------- Is sending set up? ---------- */

export type Sending = "live" | "test" | "not_set_up";

export function sendingState(config: Config, kind: Kind): Sending {
  if (config.isDev && !config.interakt.testNumbers.length) return "test";
  return config.interakt.apiKey && config.interakt.templates[kind]
    ? "live"
    : "not_set_up";
}

/* ---------- Planning a message ---------- */

async function isEnabled(tx: Database, studioId: string, kind: Kind) {
  const [setting] = await tx
    .select({ enabled: automationSettings.enabled })
    .from(automationSettings)
    .where(and(eq(automationSettings.studioId, studioId), eq(automationSettings.kind, kind)));
  return setting?.enabled ?? true;
}

export function createAutomations(db: Database, config: Config, schedule: Schedule) {
  async function plan(
    tx: Database,
    message: {
      studioId: string;
      enquiryId: string;
      kind: Kind;
      onceKey: string;
      values: string[];
      sendAt: Date;
    },
  ) {
    const { studioId, kind, values } = message;
    if (!(await isEnabled(tx, studioId, kind))) return;
    const [today] = await tx
      .select({ total: count() })
      .from(messages)
      .where(
        and(
          eq(messages.studioId, studioId),
          gt(messages.createdAt, new Date(Date.now() - 86_400_000)),
        ),
      );
    if ((today?.total ?? 0) >= DAILY_LIMIT) return;

    // In test mode nothing reaches a client, so don't make testers wait.
    const sendAt = config.isDev ? message.sendAt : daytime(message.sendAt);
    const [added] = await tx
      .insert(messages)
      .values({ ...message, sendAt, body: fill(AUTOMATIONS[kind].text, values) })
      // "Tattoo done" by mistake, undone, and tapped again: then it counts.
      .onConflictDoUpdate({
        target: [messages.studioId, messages.onceKey],
        set: { status: "scheduled", sendAt },
        setWhere: sql`${messages.status} = 'cancelled' AND ${messages.kind} IN ('aftercare', 'review_request')`,
      })
      .returning({ id: messages.id });
    if (added) await schedule(tx, { studioId, messageId: added.id }, sendAt);
  }

  /* A problem with a message must never lose the enquiry or quote itself. */
  async function safely(tx: Database, work: (inner: Database) => Promise<void>) {
    try {
      await tx.transaction(work);
    } catch (error) {
      const { cause, message } = error as Error;
      console.error("Automation:", (cause as Error)?.message ?? message);
    }
  }

  return {
    onRequest: (
      tx: Database,
      request: {
        studioId: string;
        studioName: string;
        enquiryId: string;
        clientId: string;
        clientName: string;
        idea: string;
        budget: string;
      },
    ) =>
      safely(tx, async (inner) => {
        const { studioId, enquiryId } = request;
        const now = new Date();
        const name = firstName(request.clientName);
        await plan(inner, {
          studioId,
          enquiryId,
          kind: "request_received",
          onceKey: `received:${request.clientId}:${indiaDay()}`, // Once a day
          values: [name, plain(request.studioName, 60)],
          sendAt: now,
        });
        await plan(inner, {
          studioId,
          enquiryId,
          kind: "artist_alert",
          onceKey: `alert:${enquiryId}`,
          values: [name, plain(request.idea, 80), request.budget],
          sendAt: now,
        });
      }),

    onQuote: (
      tx: Database,
      quote: {
        id: string;
        studioId: string;
        enquiryId: string;
        clientName: string;
        amountPaise: number;
        followUpOn: string;
        inOneMinute: boolean;
      },
    ) =>
      safely(tx, async (inner) => {
        const { studioId, enquiryId } = quote;
        const owner = await findOwner(inner, studioId);
        const [studio] = await inner
          .select({ name: studios.name })
          .from(studios)
          .where(eq(studios.id, studioId));
        if (!owner || !studio) return;
        await plan(inner, {
          studioId,
          enquiryId,
          kind: "quote_follow_up",
          onceKey: `follow-up:${quote.id}`,
          values: [
            firstName(quote.clientName),
            plain(studio.name, 60),
            rupees(quote.amountPaise),
            readablePhone(owner),
          ],
          sendAt: quote.inOneMinute
            ? new Date(Date.now() + 60_000)
            : indiaTime(quote.followUpOn, FOLLOW_UP_HOUR),
        });
      }),

    onBooking: (
      tx: Database,
      booking: { id: string; studioId: string; enquiryId: string; clientName: string; startsAt: Date },
    ) =>
      safely(tx, async (inner) => {
        const { id, studioId, enquiryId, startsAt } = booking;
        const owner = await findOwner(inner, studioId);
        const [studio] = await inner
          .select({ name: studios.name, city: studios.city, address: studios.address })
          .from(studios)
          .where(eq(studios.id, studioId));
        if (!owner || !studio) return;
        const values = [
          firstName(booking.clientName),
          plain(studio.name, 60),
          readableDay(startsAt),
          readableTime(startsAt),
          plain(studio.address, 160, "") || plain(studio.city, 60, "ask the studio"),
          readablePhone(owner),
        ];
        await plan(inner, {
          studioId,
          enquiryId,
          kind: "booking_confirmed",
          onceKey: `confirmed:${id}`,
          values,
          sendAt: new Date(),
        });
        // Booked at the last moment? Then the confirmation is enough.
        const remindAt = indiaTime(indiaDay(startsAt, -1), REMINDER_HOUR);
        if (remindAt > new Date()) {
          await plan(inner, {
            studioId,
            enquiryId,
            kind: "booking_reminder",
            onceKey: `reminder:${id}`,
            values,
            sendAt: remindAt,
          });
        }
      }),

    onCompleted: (tx: Database, studioId: string, enquiryId: string) =>
      safely(tx, async (inner) => {
        const owner = await findOwner(inner, studioId);
        const [about] = await inner
          .select({ client: clients.name, studio: studios.name })
          .from(enquiries)
          .innerJoin(clients, eq(clients.id, enquiries.clientId))
          .innerJoin(studios, eq(studios.id, enquiries.studioId))
          .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, enquiryId)));
        if (!owner || !about) return;
        const link = `${config.siteUrl}/room/${roomToken(studioId, enquiryId, config.appSecret, (await readLink(inner, studioId, enquiryId)).number)}`;
        const values = [firstName(about.client), plain(about.studio, 60), link];
        await plan(inner, {
          studioId,
          enquiryId,
          kind: "aftercare",
          onceKey: `aftercare:${enquiryId}`,
          values: [...values, readablePhone(owner)],
          sendAt: new Date(),
        });
        await plan(inner, {
          studioId,
          enquiryId,
          kind: "review_request",
          onceKey: `review:${enquiryId}`,
          values,
          sendAt: indiaTime(indiaDay(new Date(), REVIEW_DAYS), REVIEW_HOUR),
        });
      }),

    /* Something changed, so what was planned for the client is out of date. */
    async cancelPlanned(tx: Database, studioId: string, enquiryId: string) {
      await tx
        .update(messages)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(messages.studioId, studioId),
            eq(messages.enquiryId, enquiryId),
            ne(messages.kind, "artist_alert"),
            ne(messages.kind, "request_received"),
            eq(messages.status, "scheduled"),
          ),
        );
    },

    /* Runs when a job's time has come. Throws to make the queue try again. */
    send: (job: MessageJob, isLastTry: boolean, now = new Date()) =>
      send(db, config, schedule, job, isLastTry, now),
  };
}

export type Automations = ReturnType<typeof createAutomations>;

/* ---------- Sending ---------- */

async function findOwner(tx: Database, studioId: string) {
  const [owner] = await tx
    .select({ phone: users.phone })
    .from(studioMembers)
    .innerJoin(users, eq(users.id, studioMembers.userId))
    .where(and(eq(studioMembers.studioId, studioId), eq(studioMembers.role, "owner")))
    .limit(1);
  return owner?.phone;
}

async function send(
  db: Database,
  config: Config,
  schedule: Schedule,
  { studioId, messageId }: MessageJob,
  isLastTry: boolean,
  now: Date,
) {
  const thisMessage = and(eq(messages.studioId, studioId), eq(messages.id, messageId));

  const ready = await withStudio(db, studioId, async (tx) => {
    const finish = async (values: Partial<typeof messages.$inferInsert>) => {
      await tx.update(messages).set(values).where(thisMessage);
      return undefined;
    };
    const [message] = await tx.select().from(messages).where(thisMessage).for("update");
    if (!message) return undefined;
    if (message.status === "sending") {
      // The server stopped halfway. It may have been sent, so don't repeat it.
      return finish({ status: "failed", reason: "unconfirmed" });
    }
    if (message.status !== "scheduled") return undefined;

    /* Is it still wanted? */
    const { kind, enquiryId } = message;
    const [enquiry] = await tx
      .select({ status: enquiries.status, phone: clients.phone })
      .from(enquiries)
      .innerJoin(clients, eq(clients.id, enquiries.clientId))
      .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, enquiryId)));
    if (!enquiry) return finish({ status: "cancelled" });
    if (kind === "quote_follow_up") {
      const [latest] = await tx
        .select({ id: quotes.id })
        .from(quotes)
        .where(and(eq(quotes.studioId, studioId), eq(quotes.enquiryId, enquiryId)))
        .orderBy(desc(quotes.createdAt))
        .limit(1);
      if (enquiry.status !== "quoted" || message.onceKey !== `follow-up:${latest?.id}`) {
        return finish({ status: "cancelled" });
      }
    } else if (kind === "booking_confirmed" || kind === "booking_reminder") {
      const [booking] = await tx
        .select({ id: appointments.id, startsAt: appointments.startsAt })
        .from(appointments)
        .where(and(eq(appointments.studioId, studioId), eq(appointments.enquiryId, enquiryId)));
      const isCurrent =
        enquiry.status === "booked" &&
        booking &&
        message.onceKey.endsWith(`:${booking.id}`) &&
        booking.startsAt > now;
      // A reminder that is a day late would only confuse.
      const isLate =
        kind === "booking_reminder" && booking && indiaDay(now) >= indiaDay(booking.startsAt);
      if (!isCurrent || isLate) return finish({ status: "cancelled" });
    } else if (kind === "aftercare" || kind === "review_request") {
      const [review] = await tx
        .select({ stars: reviews.stars })
        .from(reviews)
        .where(and(eq(reviews.studioId, studioId), eq(reviews.enquiryId, enquiryId)));
      if (enquiry.status !== "completed" || (review && kind === "review_request")) {
        return finish({ status: "cancelled" });
      }
      // Undone and done again leaves an older job. Only the newest day counts.
      if (message.sendAt.getTime() - now.getTime() > 3_600_000) return undefined;
    } else if (enquiry.status !== "new") {
      return finish({ status: "cancelled" });
    }
    if (!(await isEnabled(tx, studioId, kind))) return finish({ status: "cancelled" });

    /* May it be sent now? */
    if (!config.isDev) {
      const allowed = daytime(now);
      if (allowed > now) {
        await schedule(tx, { studioId, messageId }, allowed);
        return finish({ sendAt: allowed });
      }
    }
    const toClient = AUTOMATIONS[kind].to === "client";
    const phone = toClient ? enquiry.phone : await findOwner(tx, studioId);
    if (!phone || !indianMobile(phone)) {
      return finish({ status: "skipped", reason: "foreign_number" });
    }
    if (toClient) {
      const { rows } = (await tx.execute(
        sql`SELECT has_stopped(${phone}) AS stopped`,
      )) as unknown as { rows: { stopped: boolean }[] };
      if (rows[0]?.stopped) return finish({ status: "skipped", reason: "stopped" });
    }
    const state = sendingState(config, kind);
    if (state !== "live") return finish({ status: "skipped", reason: state });
    if (config.isDev && !config.interakt.testNumbers.includes(phone)) {
      return finish({ status: "skipped", reason: "test" });
    }

    await finish({ status: "sending" });
    return { ...message, phone };
  });
  if (!ready) return;

  const result = await sendTemplate(config, {
    id: messageId,
    phone: ready.phone,
    template: config.interakt.templates[ready.kind],
    values: ready.values,
  });

  await withStudio(db, studioId, async (tx) => {
    if (result.status === "retry") {
      await tx
        .update(messages)
        .set(isLastTry ? { status: "failed", reason: "rejected" } : { status: "scheduled" })
        .where(thisMessage);
      return;
    }
    await tx
      .update(messages)
      .set(result.status === "sent" ? { status: "sent", sentAt: new Date() } : result)
      .where(thisMessage);
    if (result.status === "sent" && ready.kind === "quote_follow_up") {
      // Still no answer in two days? Then it comes back to the artist.
      await tx
        .update(enquiries)
        .set({ followUpOn: indiaDay(now, 2) })
        .where(
          and(
            eq(enquiries.studioId, studioId),
            eq(enquiries.id, ready.enquiryId),
            eq(enquiries.status, "quoted"),
          ),
        );
    }
  });
  if (result.status === "retry" && !isLastTry) {
    throw new Error("WhatsApp is busy. Trying again later.");
  }
}
