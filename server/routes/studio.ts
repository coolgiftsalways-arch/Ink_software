import { and, asc, count, desc, eq, lt, lte, ne, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import {
  auditLog,
  automationSettings,
  clients,
  enquiries,
  enquiryEvents,
  enquiryStatus,
  messageKind,
  messages,
  quotes,
  studios,
} from "../../database/schema.ts";
import { AUTOMATIONS, sendingState, type Automations } from "../automations.ts";
import type { Config } from "../config.ts";
import { withStudio, type Database } from "../db.ts";
import { HttpError, parse } from "../http.ts";
import { indiaDay } from "../time.ts";
import { studioDetails } from "./auth.ts";

const PAGE_SIZE = 30;

const listQuery = z.object({
  status: z.enum([...enquiryStatus.enumValues, "due"]).optional(),
  before: z.iso.datetime().optional(),
});

/* Which step may follow which. A quote has its own route. */
const STEPS = {
  booked: ["quoted"],
  declined: ["new", "quoted"],
  new: ["declined"], // Only without a quote
  quoted: ["declined", "booked"], // Only with a quote
} as const;

const statusChange = z.object({
  status: z.enum(["new", "quoted", "booked", "declined"], "That change isn’t possible."),
});

const FOLLOW_UP_DAYS = { "1": 1, "2": 2, "3": 3, "7": 7 } as const;

const newQuote = z.object({
  amount: z
    .number("Enter the price in rupees.")
    .int("Enter a price without paise.")
    .min(1, "Enter the price in rupees.")
    .max(1_000_000, "That price is too high."),
  offeredDate: z
    .union([z.literal(""), z.iso.date("Choose a valid date.")])
    .refine((day) => !day || day >= indiaDay(), "Choose a date from today onwards."),
  offeredTime: z.string().trim().max(30, "That time is too long."),
  message: z
    .string()
    .trim()
    .min(1, "Write a message for the client.")
    .max(1500, "That message is too long."),
  // "test" follows up after a minute. It only exists in test mode.
  followUp: z.enum(["none", "1", "2", "3", "7", "test"], "Choose when to follow up."),
});

/* Everything here belongs to the studio that is logged in. */
export function studioRoutes(
  db: Database,
  config: Config,
  automations: Automations,
) {
  const router = Router();

  router.get("/me", async (req, res) => {
    const [studio] = await db
      .select({ name: studios.name, city: studios.city, slug: studios.slug })
      .from(studios)
      .where(eq(studios.id, req.session.studioId));
    res.json({ studio, testMode: config.isDev });
  });

  router.patch("/studio", async (req, res) => {
    const { studioId, userId } = req.session;
    const details = parse(z.object(studioDetails), req.body);
    const [studio] = await withStudio(db, studioId, async (tx) => {
      await tx
        .insert(auditLog)
        .values({ studioId, userId, action: "changed_studio_details" });
      return tx
        .update(studios)
        .set(details)
        .where(eq(studios.id, studioId))
        .returning({ name: studios.name, city: studios.city, slug: studios.slug });
    });
    res.json({ studio });
  });

  /* The database adds "only this studio" to every query below by itself.
     The studioId checks say the same thing again, on purpose. */

  /* The day has come, and no automatic message is about to go out. */
  const isDue = (studioId: string) =>
    and(
      eq(enquiries.studioId, studioId),
      eq(enquiries.status, "quoted"),
      lte(enquiries.followUpOn, indiaDay()),
      sql`NOT EXISTS (
        SELECT 1 FROM messages m
        WHERE m.studio_id = ${enquiries.studioId} AND m.enquiry_id = ${enquiries.id}
          AND m.kind = 'quote_follow_up' AND m.status IN ('scheduled', 'sending')
      )`,
    );
  const latestPrice = sql<number | null>`(
    SELECT q.amount_paise FROM quotes q
    WHERE q.studio_id = ${enquiries.studioId} AND q.enquiry_id = ${enquiries.id}
    ORDER BY q.created_at DESC LIMIT 1
  )`;

  router.get("/enquiries", async (req, res) => {
    const { studioId } = req.session;
    const { status, before } = parse(listQuery, req.query);

    const result = await withStudio(db, studioId, async (tx) => {
      const rows = await tx
        .select({
          id: enquiries.id,
          status: enquiries.status,
          idea: enquiries.idea,
          budget: enquiries.budget,
          pricePaise: latestPrice,
          isDue: sql<boolean>`coalesce(${isDue(studioId)}, false)`,
          createdAt: enquiries.createdAt,
          clientName: clients.name,
        })
        .from(enquiries)
        .innerJoin(clients, eq(clients.id, enquiries.clientId))
        .where(
          and(
            eq(enquiries.studioId, studioId),
            status === "due" ? isDue(studioId) : status && eq(enquiries.status, status),
            before ? lt(enquiries.createdAt, new Date(before)) : undefined,
          ),
        )
        .orderBy(desc(enquiries.createdAt))
        .limit(PAGE_SIZE + 1);
      const totals = await tx
        .select({ status: enquiries.status, total: count() })
        .from(enquiries)
        .where(eq(enquiries.studioId, studioId))
        .groupBy(enquiries.status);
      const [due] = await tx
        .select({ total: count() })
        .from(enquiries)
        .where(isDue(studioId));
      return { rows, totals, due: due?.total ?? 0 };
    });

    res.json({
      enquiries: result.rows.slice(0, PAGE_SIZE),
      hasMore: result.rows.length > PAGE_SIZE,
      counts: Object.fromEntries(
        result.totals.map((row) => [row.status, row.total]),
      ),
      dueCount: result.due,
    });
  });

  async function readEnquiry(tx: Database, studioId: string, id: string) {
    const [enquiry] = await tx
      .select({
        id: enquiries.id,
        status: enquiries.status,
        idea: enquiries.idea,
        placement: enquiries.placement,
        size: enquiries.size,
        budget: enquiries.budget,
        preferredDate: enquiries.preferredDate,
        followUpOn: enquiries.followUpOn,
        isDue: sql<boolean>`coalesce(${isDue(studioId)}, false)`,
        createdAt: enquiries.createdAt,
        clientName: clients.name,
        clientPhone: clients.phone,
      })
      .from(enquiries)
      .innerJoin(clients, eq(clients.id, enquiries.clientId))
      .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, id)));
    if (!enquiry) throw new HttpError(404, "This enquiry doesn’t exist.");
    const events = await tx
      .select({
        id: enquiryEvents.id,
        toStatus: enquiryEvents.toStatus,
        createdAt: enquiryEvents.createdAt,
      })
      .from(enquiryEvents)
      .where(
        and(
          eq(enquiryEvents.studioId, studioId),
          eq(enquiryEvents.enquiryId, id),
        ),
      )
      .orderBy(asc(enquiryEvents.createdAt));
    const sentQuotes = await tx
      .select({
        id: quotes.id,
        amountPaise: quotes.amountPaise,
        offeredDate: quotes.offeredDate,
        offeredTime: quotes.offeredTime,
        message: quotes.message,
        createdAt: quotes.createdAt,
      })
      .from(quotes)
      .where(and(eq(quotes.studioId, studioId), eq(quotes.enquiryId, id)))
      .orderBy(desc(quotes.createdAt));
    const automatic = await tx
      .select({
        id: messages.id,
        kind: messages.kind,
        body: messages.body,
        status: messages.status,
        reason: messages.reason,
        sendAt: messages.sendAt,
        sentAt: messages.sentAt,
      })
      .from(messages)
      .where(
        and(
          eq(messages.studioId, studioId),
          eq(messages.enquiryId, id),
          ne(messages.status, "cancelled"),
        ),
      )
      .orderBy(asc(messages.createdAt), asc(messages.kind));
    return {
      ...enquiry,
      events,
      quotes: sentQuotes,
      messages: automatic.map((message) => ({
        ...message,
        title: AUTOMATIONS[message.kind].title,
      })),
    };
  }

  const enquiryId = (value: unknown) => {
    const id = z.uuid().safeParse(value);
    if (!id.success) throw new HttpError(404, "This enquiry doesn’t exist.");
    return id.data;
  };

  router.get("/enquiries/:id", async (req, res) => {
    const { studioId } = req.session;
    const id = enquiryId(req.params.id);
    res.json({
      enquiry: await withStudio(db, studioId, (tx) =>
        readEnquiry(tx, studioId, id),
      ),
    });
  });

  /* Locks the enquiry, so two taps or two devices can't mix up its steps. */
  async function lockEnquiry(tx: Database, studioId: string, id: string) {
    const [enquiry] = await tx
      .select({ status: enquiries.status, clientId: enquiries.clientId })
      .from(enquiries)
      .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, id)))
      .for("update");
    if (!enquiry) throw new HttpError(404, "This enquiry doesn’t exist.");
    return enquiry;
  }

  const update = (
    tx: Database,
    studioId: string,
    id: string,
    values: Partial<typeof enquiries.$inferInsert>,
  ) =>
    tx
      .update(enquiries)
      .set(values)
      .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, id)));

  router.post("/enquiries/:id/quotes", async (req, res) => {
    const { studioId, userId } = req.session;
    const id = enquiryId(req.params.id);
    const quote = parse(newQuote, req.body);
    if (quote.followUp === "test" && !config.isDev) {
      throw new HttpError(400, "Choose when to follow up.");
    }
    const followUpOn =
      quote.followUp === "none"
        ? null
        : indiaDay(
            new Date(),
            quote.followUp === "test" ? 0 : FOLLOW_UP_DAYS[quote.followUp],
          );

    const enquiry = await withStudio(db, studioId, async (tx) => {
      const { status, clientId } = await lockEnquiry(tx, studioId, id);
      if (status !== "new" && status !== "quoted") {
        throw new HttpError(409, "This enquiry was changed. Please check it again.");
      }
      const [client] = await tx
        .select({ name: clients.name })
        .from(clients)
        .where(and(eq(clients.studioId, studioId), eq(clients.id, clientId)));
      const amountPaise = quote.amount * 100;
      const [saved] = await tx
        .insert(quotes)
        .values({
          studioId,
          enquiryId: id,
          userId,
          amountPaise,
          offeredDate: quote.offeredDate || null,
          offeredTime: quote.offeredTime,
          message: quote.message,
        })
        .returning({ id: quotes.id });
      await update(tx, studioId, id, { status: "quoted", followUpOn });
      await tx.insert(enquiryEvents).values({
        studioId,
        enquiryId: id,
        userId,
        fromStatus: status,
        toStatus: "quoted",
      });
      await automations.cancelFollowUps(tx, studioId, id);
      if (followUpOn) {
        await automations.onQuote(tx, {
          id: saved!.id,
          studioId,
          enquiryId: id,
          clientName: client!.name,
          amountPaise,
          followUpOn,
          inOneMinute: quote.followUp === "test",
        });
      }
      return readEnquiry(tx, studioId, id);
    });
    res.status(201).json({ enquiry });
  });

  /* The artist messaged the client personally: ask again in two days. */
  router.post("/enquiries/:id/followed-up", async (req, res) => {
    const { studioId } = req.session;
    const id = enquiryId(req.params.id);
    const enquiry = await withStudio(db, studioId, async (tx) => {
      const { status } = await lockEnquiry(tx, studioId, id);
      if (status === "quoted") {
        await update(tx, studioId, id, { followUpOn: indiaDay(new Date(), 2) });
        await automations.cancelFollowUps(tx, studioId, id);
      }
      return readEnquiry(tx, studioId, id);
    });
    res.json({ enquiry });
  });

  router.patch("/enquiries/:id", async (req, res) => {
    const { studioId, userId } = req.session;
    const id = enquiryId(req.params.id);
    const { status } = parse(statusChange, req.body);

    const enquiry = await withStudio(db, studioId, async (tx) => {
      const { status: from } = await lockEnquiry(tx, studioId, id);
      if (from !== status) {
        const [quote] = await tx
          .select({ id: quotes.id })
          .from(quotes)
          .where(and(eq(quotes.studioId, studioId), eq(quotes.enquiryId, id)))
          .limit(1);
        const allowed =
          (STEPS[status] as readonly string[]).includes(from) &&
          (status !== "new" || !quote) &&
          (status !== "quoted" || Boolean(quote));
        if (!allowed) {
          throw new HttpError(409, "This enquiry was changed. Please check it again.");
        }
        await update(tx, studioId, id, {
          status,
          followUpOn: status === "quoted" ? indiaDay(new Date(), 2) : null,
        });
        await tx.insert(enquiryEvents).values({
          studioId,
          enquiryId: id,
          userId,
          fromStatus: from,
          toStatus: status,
        });
        await automations.cancelFollowUps(tx, studioId, id);
      }
      return readEnquiry(tx, studioId, id);
    });
    res.json({ enquiry });
  });

  /* ---------- Automatic messages ---------- */

  async function readAutomations(tx: Database, studioId: string) {
    const settings = await tx
      .select()
      .from(automationSettings)
      .where(eq(automationSettings.studioId, studioId));
    return messageKind.enumValues.map((kind) => {
      const { title, when, to, text, sample } = AUTOMATIONS[kind];
      return {
        kind,
        title,
        when,
        to,
        preview: text.replace(/\{\{(\d)\}\}/g, (_, index) => sample[index - 1] ?? ""),
        enabled: settings.find((row) => row.kind === kind)?.enabled ?? true,
        sending: sendingState(config, kind),
      };
    });
  }

  router.get("/automations", async (req, res) => {
    const { studioId } = req.session;
    res.json({
      automations: await withStudio(db, studioId, (tx) => readAutomations(tx, studioId)),
    });
  });

  router.patch("/automations", async (req, res) => {
    const { studioId, userId } = req.session;
    const { kind, enabled } = parse(
      z.object({ kind: z.enum(messageKind.enumValues), enabled: z.boolean() }),
      req.body,
    );
    const automationsNow = await withStudio(db, studioId, async (tx) => {
      await tx
        .insert(automationSettings)
        .values({ studioId, kind, enabled })
        .onConflictDoUpdate({
          target: [automationSettings.studioId, automationSettings.kind],
          set: { enabled },
        });
      await tx.insert(auditLog).values({
        studioId,
        userId,
        action: `turned_${enabled ? "on" : "off"}_${kind}`,
      });
      return readAutomations(tx, studioId);
    });
    res.json({ automations: automationsNow });
  });

  return router;
}
