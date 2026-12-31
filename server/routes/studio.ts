import { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNotNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import {
  appointments,
  auditLog,
  bookingEnds,
  automationSettings,
  calendarNotes,
  clients,
  consents,
  enquiries,
  enquiryEvents,
  enquiryStatus,
  messageKind,
  messages,
  photos,
  quotes,
  reviews,
  roomPhotos,
  roomPosts,
  rooms,
  studios,
  unlistedStudios,
  users,
} from "../../database/schema.ts";
import { AUTOMATIONS, sendingState, type Automations } from "../automations.ts";
import type { Config } from "../config.ts";
import { hasBookingEnds, hasNotes, hasPlans, hasTheme, isReady, wasReady, withStudio, type Database } from "../db.ts";
import { userEmail } from "../email-codes.ts";
import { roomFolder, type Files } from "../files.ts";
import { pageSteps } from "../finished.ts";
import { HttpError, parse } from "../http.ts";
import { clientPhone } from "../phone.ts";
import { planFor } from "../plan.ts";
import { readPortfolio } from "../portfolio.ts";
import type { QuoteDetails } from "../quote-details.ts";
import { readLink } from "../room-link.ts";
import { BY_HAND, sourceName } from "../sources.ts";
import { indiaDay, indiaTime } from "../time.ts";
import { roomToken } from "../secrets.ts";
import { pickedStyle, quoteDetails, requestAnswers, saveQuoteDetails } from "../extras.ts";
import { THEME_IDS, themeField } from "../themes.ts";
import { isAdmin } from "./admin.ts";
import { studioDetails } from "./auth.ts";
import { bookingState, depositAmount, depositState, designState, sayMoved, unreadPosts, wantsNewDate } from "./room.ts";

const PAGE_SIZE = 30;

const listQuery = z.object({
  status: z.enum([...enquiryStatus.enumValues, "due", "unread"]).optional(),
  q: z.string().trim().max(60, "Search for something shorter.").default(""),
  before: z.iso.datetime().optional(),
});

const studioFields = {
  name: studios.name,
  city: studios.city,
  address: studios.address,
  slug: studios.slug,
  upiId: studios.upiId,
  depositPaise: studios.depositPaise,
};

const withTheme = async (db: Database) => ({ ...studioFields, theme: await themeField(db) });

/* Which step may follow which. Quotes and bookings have their own routes. */
const STEPS = {
  booked: ["completed"],
  completed: ["booked"],
  declined: ["new", "quoted"],
  new: ["declined"], // Only without a quote
  quoted: ["declined", "booked"], // Only with a quote
} as const;

const statusChange = z.object({
  status: z.enum(["new", "quoted", "booked", "completed", "declined"], "That change isn’t possible."),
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
  advance: z.number("Enter the advance in rupees.").int("Enter an advance without paise.").min(1, "Enter the advance in rupees.").nullable().default(null),
  sittings: z.number("Enter the number of sittings.").int("Enter whole sittings.").min(1, "Enter at least 1 sitting.").max(50, "That’s too many sittings.").nullable().default(null),
  validUntil: z
    .union([z.literal(""), z.iso.date("Choose a valid last day.")])
    .default("")
    .refine((day) => !day || day >= indiaDay(), "The last day can’t be in the past."),
  terms: z.string().trim().max(600, "Keep the terms under 600 characters.").default(""),
  // "test" follows up after a minute. It only exists in test mode.
  followUp: z.enum(["none", "1", "2", "3", "7", "test"], "Choose when to follow up."),
}).refine(({ advance, amount }) => !advance || advance <= amount, "The advance can’t be more than the price.");

const NOT_SAID = "Not said yet";
const said = (most: number, tooLong: string) => z.string().trim().max(most, tooLong).default("").transform((text) => text || NOT_SAID);
/* Somebody who called, walked in or wrote on Instagram. */
const byHand = z.object({
  name: z.string("Enter their name.").trim().min(1, "Enter their name.").max(80, "That name is too long."),
  phone: z.unknown().transform(clientPhone).refine(Boolean, "Enter a valid WhatsApp number."),
  source: z.enum(BY_HAND, "Choose where they came from."),
  idea: z.string("Write what they want.").trim().min(1, "Write what they want.").max(1500, "Keep the idea under 1500 characters."),
  placement: said(60, "Keep the spot shorter."),
  size: said(60, "Keep the size shorter."),
  budget: said(60, "Keep the budget shorter."),
  preferredDate: z.union([z.literal(""), z.iso.date("Choose a valid date.")]).default("").refine((day) => !day || day >= indiaDay(), "Choose a date from today onwards."),
});

const newBooking = z.object({
  day: z.iso.date("Choose a date."),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time."),
  minutes: z
    .number("Choose how long it takes.")
    .int("Choose how long it takes.")
    .min(15, "Choose how long it takes.")
    .max(720, "A booking can be up to 12 hours."),
  allowOverlap: z.boolean().optional(),
});

const calendarRange = z.object({
  from: z.iso.date("That page doesn’t exist."),
  days: z.coerce.number().int().min(1).max(62),
});

const MOST_NOTES = 30; // On one day

const calendarNote = z.object({
  day: z.iso.date("Choose a date.").refine((day) => /^20\d\d/.test(day), "Choose a valid date."),
  time: z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a valid time.")]),
  text: z.string().trim().min(1, "Write your note first.").max(500, "That note is too long."),
});

const noteFields = {
  id: calendarNotes.id,
  day: calendarNotes.day,
  time: calendarNotes.time,
  text: calendarNotes.text,
};

/* Everything here belongs to the studio that is logged in. */
export function studioRoutes(
  db: Database,
  config: Config,
  automations: Automations,
  files: Files,
) {
  const router = Router();

  router.get("/me", async (req, res) => {
    const [studio] = await db
      .select(await withTheme(db))
      .from(studios)
      .where(eq(studios.id, req.session.studioId));
    const { studioId, userId } = req.session;
    const [account] = await db.select({ phone: users.phone, email: userEmail, since: users.createdAt }).from(users).where(eq(users.id, userId));
    res.json({
      studio,
      account,
      testMode: config.isDev,
      plan: await planFor(db, config, studioId),
      isAdmin: await isAdmin(db, config, userId),
      hasForms: await isReady(db), // Clients sign, get aftercare and write reviews
    });
  });

  /* For the to-dos under the bell. The browser knows the rest. */
  router.get("/todos", async (req, res) => {
    const { studioId } = req.session;
    const portfolio = await withStudio(db, studioId, (tx) => readPortfolio(tx, studioId));
    res.json({
      plan: await planFor(db, config, studioId),
      missing: pageSteps(portfolio).filter((step) => step.isNeeded && !step.isDone).map((step) => step.name),
    });
  });

  /* Whether clients see this artist under "Find an artist". */
  router.get("/listing", async (req, res) => {
    if (!(await hasPlans(db))) throw new HttpError(503, "This isn’t ready yet. Please try again later.");
    const [hidden] = await db.select().from(unlistedStudios).where(eq(unlistedStudios.studioId, req.session.studioId));
    res.json({ isListed: !hidden });
  });
  router.put("/listing", async (req, res) => {
    const { isListed } = parse(z.object({ isListed: z.boolean() }), req.body);
    if (!(await hasPlans(db))) throw new HttpError(503, "This isn’t ready yet. Please try again later.");
    const { studioId } = req.session;
    if (isListed) await db.delete(unlistedStudios).where(eq(unlistedStudios.studioId, studioId));
    else await db.insert(unlistedStudios).values({ studioId }).onConflictDoNothing();
    res.json({ isListed });
  });

  router.patch("/studio", async (req, res) => {
    const fields = await withTheme(db);
    const { studioId, userId } = req.session;
    const details = parse(
      z.object({
        ...studioDetails,
        address: z.string().trim().max(160, "That address is too long.").optional(),
      }),
      req.body,
    );
    const [studio] = await withStudio(db, studioId, async (tx) => {
      await tx
        .insert(auditLog)
        .values({ studioId, userId, action: "changed_studio_details" });
      return tx
        .update(studios)
        .set(details)
        .where(eq(studios.id, studioId))
        .returning(fields);
    });
    res.json({ studio });
  });

  /* Without a UPI ID there are no deposits. Without an amount, the artist asks
     for each one by hand. */
  router.put("/studio/deposit", async (req, res) => {
    const fields = await withTheme(db);
    const { studioId, userId } = req.session;
    const { upiId, amount } = parse(
      z.object({
        upiId: z
          .string()
          .trim()
          .regex(/^([\w.-]{2,100}@[a-z][a-z0-9]{1,40})?$/i, "That UPI ID doesn’t look right. It looks like name@okaxis."),
        amount: depositAmount.nullable(),
      }),
      req.body,
    );
    const [studio] = await withStudio(db, studioId, async (tx) => {
      await tx.insert(auditLog).values({ studioId, userId, action: "changed_deposit" });
      return tx
        .update(studios)
        .set({ upiId, depositPaise: (amount ?? 0) * 100 })
        .where(eq(studios.id, studioId))
        .returning(fields);
    });
    res.json({ studio });
  });

  /* The look of the artist's page. */
  router.put("/studio/theme", async (req, res) => {
    const { studioId, userId } = req.session;
    const { theme } = parse(z.object({ theme: z.enum(THEME_IDS, "Pick one of the looks.") }), req.body);
    if (!(await hasTheme(db))) throw new HttpError(503, "This isn’t ready yet. Please try again later.");
    const fields = await withTheme(db);
    const [studio] = await withStudio(db, studioId, async (tx) => {
      await tx.insert(auditLog).values({ studioId, userId, action: "changed_theme" });
      await tx.execute(sql`UPDATE studios SET theme = ${theme} WHERE id = ${studioId}`);
      return tx.select(fields).from(studios).where(eq(studios.id, studioId));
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

  /* Why the last booking didn't happen, until there is a new one. */
  const lastEnd = sql<string | null>`(
    SELECT b.kind FROM booking_ends b
    WHERE b.studio_id = ${enquiries.studioId} AND b.enquiry_id = ${enquiries.id} AND ${enquiries.status} IN ('quoted', 'declined')
    ORDER BY b.created_at DESC LIMIT 1
  )`;
  const like = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

  router.get("/enquiries", async (req, res) => {
    const { studioId } = req.session;
    const { status, before, q } = parse(listQuery, req.query);
    const canEnd = await hasBookingEnds(db);
    const digits = q.replace(/\D/g, "");

    const result = await withStudio(db, studioId, async (tx) => {
      const rows = await tx
        .select({
          id: enquiries.id,
          status: enquiries.status,
          idea: enquiries.idea,
          budget: enquiries.budget,
          pricePaise: latestPrice,
          isDue: sql<boolean>`coalesce(${isDue(studioId)}, false)`,
          unread: unreadPosts,
          createdAt: enquiries.createdAt,
          clientName: clients.name,
          ended: canEnd ? lastEnd : sql<null>`null`,
          wantsNewDate,
        })
        .from(enquiries)
        .innerJoin(clients, eq(clients.id, enquiries.clientId))
        .where(
          and(
            eq(enquiries.studioId, studioId),
            q
              ? or(
                  ilike(clients.name, like(q)),
                  ilike(enquiries.idea, like(q)),
                  // "+91 98200 11122" finds the number too, a "2" in a name doesn't.
                  digits.length > 2 && /^[\d\s+()-]+$/.test(q) ? ilike(clients.phone, like(digits.replace(/^0+/, ""))) : undefined,
                )
              : undefined,
            status === "due" ? isDue(studioId)
            : status === "unread" ? sql`${unreadPosts} > 0`
            : status && eq(enquiries.status, status),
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
      const [unread] = await tx
        .select({ total: count() })
        .from(enquiries)
        .where(and(eq(enquiries.studioId, studioId), sql`${unreadPosts} > 0`));
      return { rows, totals, due: due?.total ?? 0, unread: unread?.total ?? 0 };
    });

    res.json({
      enquiries: result.rows.slice(0, PAGE_SIZE),
      hasMore: result.rows.length > PAGE_SIZE,
      counts: Object.fromEntries(
        result.totals.map((row) => [row.status, row.total]),
      ),
      dueCount: result.due,
      unreadCount: result.unread,
    });
  });

  /* Adds somebody by hand. They get no automatic message about it, because
     they never filled in a form. */
  router.post("/enquiries", async (req, res) => {
    const { studioId, userId } = req.session;
    const { name, phone, preferredDate, ...details } = parse(byHand, req.body);
    const enquiry = await withStudio(db, studioId, async (tx) => {
      // A known number keeps its saved name, and gets one more enquiry.
      await tx.insert(clients).values({ studioId, name, phone }).onConflictDoNothing({ target: [clients.studioId, clients.phone] });
      const [client] = await tx.select({ id: clients.id }).from(clients).where(and(eq(clients.studioId, studioId), eq(clients.phone, phone)));
      const [added] = await tx
        .insert(enquiries)
        .values({ ...details, studioId, clientId: client!.id, preferredDate: preferredDate || null, adultConfirmed: false })
        .returning({ id: enquiries.id });
      await tx.insert(enquiryEvents).values({ studioId, enquiryId: added!.id, userId, toStatus: "new" });
      return readEnquiry(tx, studioId, added!.id);
    });
    res.status(201).json({ enquiry });
  });

  /* ---------- Inbox ---------- */

  /* New messages in all chats together. */
  async function countUnread(tx: Database, studioId: string) {
    const [all] = await tx
      .select({ total: count() })
      .from(roomPosts)
      .innerJoin(rooms, and(eq(rooms.studioId, roomPosts.studioId), eq(rooms.enquiryId, roomPosts.enquiryId)))
      .where(
        and(
          eq(roomPosts.studioId, studioId),
          eq(roomPosts.author, "client"),
          gt(roomPosts.number, rooms.artistRead),
        ),
      );
    return all?.total ?? 0;
  }

  router.get("/chats/unread", async (req, res) => {
    const { studioId } = req.session;
    res.json({ unread: await withStudio(db, studioId, (tx) => countUnread(tx, studioId)) });
  });

  /* Every request is a chat, also before the first message. */
  router.get("/chats", async (req, res) => {
    const { studioId } = req.session;
    const { amount } = parse(
      z.object({ amount: z.coerce.number().int().min(1).max(600).default(PAGE_SIZE) }),
      req.query,
    );
    const at = sql<string>`coalesce(${roomPosts.createdAt}, ${enquiries.createdAt})`;
    const result = await withStudio(db, studioId, async (tx) => ({
      rows: await tx
        .select({
          id: enquiries.id,
          clientName: clients.name,
          idea: enquiries.idea,
          askedAt: enquiries.createdAt,
          unread: unreadPosts,
          author: roomPosts.author,
          kind: roomPosts.kind,
          text: sql<string | null>`left(${roomPosts.text}, 120)`,
          postedAt: roomPosts.createdAt,
        })
        .from(enquiries)
        .innerJoin(clients, eq(clients.id, enquiries.clientId))
        .leftJoin(rooms, and(eq(rooms.studioId, enquiries.studioId), eq(rooms.enquiryId, enquiries.id)))
        .leftJoin(
          roomPosts,
          and(
            eq(roomPosts.studioId, rooms.studioId),
            eq(roomPosts.enquiryId, rooms.enquiryId),
            eq(roomPosts.number, rooms.posts), // The newest one
          ),
        )
        .where(
          and(
            eq(enquiries.studioId, studioId),
            or(ne(enquiries.status, "declined"), isNotNull(roomPosts.number)),
          ),
        )
        .orderBy(desc(at), desc(enquiries.id))
        .limit(amount + 1),
      unread: await countUnread(tx, studioId),
    }));
    res.json({
      chats: result.rows.slice(0, amount).map(({ askedAt, postedAt, author, kind, text, idea, ...chat }) => ({
        ...chat,
        idea: idea.slice(0, 120),
        at: postedAt ?? askedAt,
        last: kind && { author, kind, text },
      })),
      hasMore: result.rows.length > amount,
      unread: result.unread,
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
        source: enquiries.source,
        preferredDate: enquiries.preferredDate,
        photoId: photos.id,
        photoTitle: photos.title,
        themeId: pickedStyle,
        answers: requestAnswers,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        followUpOn: enquiries.followUpOn,
        isDue: sql<boolean>`coalesce(${isDue(studioId)}, false)`,
        createdAt: enquiries.createdAt,
        clientId: clients.id,
        clientName: clients.name,
        clientPhone: clients.phone,
        unread: unreadPosts,
      })
      .from(enquiries)
      .innerJoin(clients, eq(clients.id, enquiries.clientId))
      .leftJoin(photos, eq(photos.id, enquiries.photoId))
      .leftJoin(appointments, eq(appointments.enquiryId, enquiries.id))
      .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, id)));
    if (!enquiry) throw new HttpError(404, "This enquiry doesn’t exist.");
    const events = await tx
      .select({
        id: enquiryEvents.id,
        toStatus: enquiryEvents.toStatus,
        isByHand: sql<boolean>`user_id IS NOT NULL`, // By the artist, not the client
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
        details: quoteDetails,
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
    const clientPhotos = await tx
      .select({ id: roomPhotos.id })
      .from(roomPhotos)
      .where(and(eq(roomPhotos.studioId, studioId), eq(roomPhotos.enquiryId, id), eq(roomPhotos.author, "client")))
      .orderBy(asc(roomPhotos.createdAt));
    // The terms the artist wrote last, so they don't write them again.
    const [terms] = await tx
      .select({ text: sql<string>`to_jsonb(${quotes}) -> 'details' ->> 'terms'` })
      .from(quotes)
      .where(and(eq(quotes.studioId, studioId), sql`to_jsonb(${quotes}) -> 'details' ->> 'terms' <> ''`))
      .orderBy(desc(quotes.createdAt))
      .limit(1);
    const { rows: ends } = (await tx.execute(sql`SELECT to_regclass('public.booking_ends') IS NOT NULL AS ready`)) as unknown as { rows: { ready: boolean }[] };
    const bookingsEnded = ends[0]?.ready
      ? await tx
          .select({ kind: bookingEnds.kind, startsAt: bookingEnds.startsAt, createdAt: bookingEnds.createdAt })
          .from(bookingEnds)
          .where(and(eq(bookingEnds.studioId, studioId), eq(bookingEnds.enquiryId, id)))
          .orderBy(desc(bookingEnds.createdAt))
      : [];
    const ready = wasReady(db);
    const [consent] = ready
      ? await tx
          .select({ id: consents.id })
          .from(consents)
          .where(and(eq(consents.studioId, studioId), eq(consents.enquiryId, id)))
      : [];
    const [review] = ready
      ? await tx
          .select({ stars: reviews.stars, text: reviews.text })
          .from(reviews)
          .where(and(eq(reviews.studioId, studioId), eq(reviews.enquiryId, id)))
      : [];
    const link = await readLink(tx, studioId, id);
    return {
      ...enquiry,
      clientPhotos: clientPhotos.map((photo) => photo.id),
      consentId: consent?.id ?? null,
      review: review ?? null,
      room: roomToken(studioId, id, config.appSecret, link.number),
      hasLinkEnded: link.hasEnded,
      lastTerms: terms?.text ?? "",
      ended: bookingsEnded, // Newest first
      wish: enquiry.status === "booked" ? ((await bookingState(tx, studioId, id))?.wish ?? null) : null,
      design: await designState(tx, studioId, id),
      deposit: await depositState(tx, studioId, id),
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

    const details: QuoteDetails = {
      ...(quote.advance && { advancePaise: quote.advance * 100 }),
      ...(quote.sittings && { sittings: quote.sittings }),
      ...(quote.validUntil && { validUntil: quote.validUntil }),
      ...(quote.terms && { terms: quote.terms }),
    };
    // Until "npm run db:setup" ran they are only in the message.
    const canSave = Object.keys(details).length > 0 && (await hasBookingEnds(db));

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
      if (canSave) await saveQuoteDetails(tx, saved!.id, details);
      await update(tx, studioId, id, { status: "quoted", followUpOn });
      await tx.insert(enquiryEvents).values({
        studioId,
        enquiryId: id,
        userId,
        fromStatus: status,
        toStatus: "quoted",
      });
      await automations.cancelPlanned(tx, studioId, id);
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

  /* ---------- Bookings ---------- */

  const removeAppointment = (tx: Database, studioId: string, id: string) =>
    tx
      .delete(appointments)
      .where(and(eq(appointments.studioId, studioId), eq(appointments.enquiryId, id)));

  const readAppointments = (tx: Database, studioId: string, from: Date, to: Date) =>
    tx
      .select({
        enquiryId: appointments.enquiryId,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        clientName: clients.name,
        idea: enquiries.idea,
        placement: enquiries.placement,
        isDone: sql<boolean>`${enquiries.status} = 'completed'`,
      })
      .from(appointments)
      .innerJoin(enquiries, eq(enquiries.id, appointments.enquiryId))
      .innerJoin(clients, eq(clients.id, enquiries.clientId))
      .where(
        and(
          eq(appointments.studioId, studioId),
          lt(appointments.startsAt, to),
          gt(appointments.endsAt, from),
        ),
      )
      .orderBy(asc(appointments.startsAt));

  router.get("/calendar", async (req, res) => {
    const { studioId } = req.session;
    const { from, days } = parse(calendarRange, req.query);
    const start = indiaTime(from, 0);
    const end = new Date(start.getTime() + days * 86_400_000);
    const ready = await hasNotes(db);
    res.json(
      await withStudio(db, studioId, async (tx) => ({
        appointments: await readAppointments(tx, studioId, start, end),
        // Missing until "npm run db:setup" made the table.
        notes: ready
          ? await tx
              .select(noteFields)
              .from(calendarNotes)
              .where(
                and(
                  eq(calendarNotes.studioId, studioId),
                  gte(calendarNotes.day, from),
                  lt(calendarNotes.day, indiaDay(end)),
                ),
              )
              .orderBy(asc(calendarNotes.day), asc(calendarNotes.time), asc(calendarNotes.createdAt))
          : undefined,
      })),
    );
  });

  /* The artist's own notes on a day. Clients never see them. */
  const noteId = (id: unknown) => parse(z.uuid("That note doesn’t exist."), id);
  const noteGone = () => new HttpError(404, "That note doesn’t exist any more.");

  router.use("/calendar/notes", async (_req, _res, next) => {
    if (!(await hasNotes(db))) throw new HttpError(404, "Notes are not ready yet.");
    next();
  });

  router.post("/calendar/notes", async (req, res) => {
    const { studioId } = req.session;
    const note = parse(calendarNote, req.body);
    const saved = await withStudio(db, studioId, async (tx) => {
      const [day] = await tx
        .select({ notes: count() })
        .from(calendarNotes)
        .where(and(eq(calendarNotes.studioId, studioId), eq(calendarNotes.day, note.day)));
      if (day!.notes >= MOST_NOTES) throw new HttpError(409, "This day is full of notes. Delete one first.");
      const [row] = await tx.insert(calendarNotes).values({ studioId, ...note }).returning(noteFields);
      return row;
    });
    res.status(201).json({ note: saved });
  });

  router.put("/calendar/notes/:id", async (req, res) => {
    const { studioId } = req.session;
    const id = noteId(req.params.id);
    const note = parse(calendarNote, req.body);
    const [saved] = await withStudio(db, studioId, (tx) =>
      tx
        .update(calendarNotes)
        .set(note)
        .where(and(eq(calendarNotes.studioId, studioId), eq(calendarNotes.id, id)))
        .returning(noteFields),
    );
    if (!saved) throw noteGone();
    res.json({ note: saved });
  });

  router.delete("/calendar/notes/:id", async (req, res) => {
    const { studioId } = req.session;
    const id = noteId(req.params.id);
    const gone = await withStudio(db, studioId, (tx) =>
      tx
        .delete(calendarNotes)
        .where(and(eq(calendarNotes.studioId, studioId), eq(calendarNotes.id, id)))
        .returning({ id: calendarNotes.id }),
    );
    if (!gone.length) throw noteGone();
    res.json({ ok: true });
  });

  /* What the artist should see first: the next bookings, and how many fall
     this week (Monday to Sunday, India time). */
  router.get("/schedule", async (req, res) => {
    const { studioId } = req.session;
    const now = new Date();
    const sinceMonday = (new Date(`${indiaDay(now)}T00:00:00Z`).getUTCDay() + 6) % 7;
    const monday = indiaDay(now, -sinceMonday);
    const sunday = indiaDay(now, 6 - sinceMonday);
    const weekStart = indiaTime(monday, 0);
    const weekEnd = new Date(weekStart.getTime() + 7 * 86_400_000);

    const lastMonday = indiaDay(now, -sinceMonday - 7);
    const lastSunday = indiaDay(now, -sinceMonday - 1);
    const { week, lastWeek } = await withStudio(db, studioId, async (tx) => ({
      week: await readAppointments(tx, studioId, weekStart, weekEnd),
      lastWeek: await readAppointments(tx, studioId, indiaTime(lastMonday, 0), weekStart),
    }));
    res.json({
      thisWeek: { from: monday, to: sunday, appointments: week },
      lastWeek: { from: lastMonday, to: lastSunday, appointments: lastWeek },
    });
  });

  const shiftMonth = (month: string, step: number) => {
    const date = new Date(`${month}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + step);
    return date.toISOString().slice(0, 7);
  };

  const statsQuery = z.object({
    month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/, "That month doesn’t exist.").optional(),
  });

  /* Money, cancelled bookings and where clients came from, between two moments. */
  async function readMoney(tx: Database, studioId: string, start: Date, end: Date, canEnd: boolean) {
    const read = async <T,>(query: ReturnType<typeof sql>) => ((await tx.execute(query)) as unknown as { rows: T[] }).rows;
    const [from, to] = [start.toISOString(), end.toISOString()];
    const [booked] = await read<Record<"value" | "done" | "unpriced", string>>(sql`
      SELECT coalesce(sum(price), 0) AS value, coalesce(sum(price) FILTER (WHERE status = 'completed'), 0) AS done,
        count(*) FILTER (WHERE price IS NULL) AS unpriced
      FROM (
        SELECT e.status, (
          SELECT q.amount_paise FROM quotes q WHERE q.studio_id = e.studio_id AND q.enquiry_id = e.id ORDER BY q.created_at DESC LIMIT 1
        ) AS price
        FROM appointments a JOIN enquiries e ON e.studio_id = a.studio_id AND e.id = a.enquiry_id
        WHERE a.studio_id = ${studioId} AND a.starts_at >= ${from}::timestamptz AND a.starts_at < ${to}::timestamptz
      ) sessions`);
    const deposits = await read<{ kind: string; total: string }>(sql`
      SELECT p.kind, sum(asked.amount_paise) AS total
      FROM room_posts p
      JOIN room_posts asked ON asked.studio_id = p.studio_id AND asked.enquiry_id = p.enquiry_id AND asked.number = p.about
      WHERE p.studio_id = ${studioId} AND p.kind IN ('received', 'refunded')
        AND p.created_at >= ${from}::timestamptz AND p.created_at < ${to}::timestamptz
      GROUP BY p.kind`);
    const ends = canEnd
      ? await read<{ kind: string; total: string }>(sql`
          SELECT kind, count(*) AS total FROM booking_ends
          WHERE studio_id = ${studioId} AND created_at >= ${from}::timestamptz AND created_at < ${to}::timestamptz GROUP BY kind`)
      : [];
    const sources = await read<{ source: string; total: string; booked: string }>(sql`
      SELECT source, count(*) AS total, count(*) FILTER (WHERE status IN ('booked', 'completed')) AS booked FROM enquiries
      WHERE studio_id = ${studioId} AND created_at >= ${from}::timestamptz AND created_at < ${to}::timestamptz
      GROUP BY source ORDER BY count(*) DESC, source`);
    const of = (rows: { kind: string; total: string }[], ...kinds: string[]) =>
      rows.filter(({ kind }) => kinds.includes(kind)).reduce((sum, { total }) => sum + Number(total), 0);
    return {
      money: {
        bookedPaise: Number(booked!.value),
        donePaise: Number(booked!.done),
        unpriced: Number(booked!.unpriced),
        depositsPaise: of(deposits, "received"),
        refundedPaise: of(deposits, "refunded"),
      },
      cancelled: of(ends, "client_cancelled", "artist_cancelled"),
      noShows: of(ends, "no_show"),
      sources: sources.map(({ source, total, booked: done }) => ({ name: sourceName(source), total: Number(total), booked: Number(done) })),
    };
  }

  /* One month as a file for Excel or Google Sheets: every request that came in,
     and every booking that falls in it. */
  router.get("/stats/export", async (req, res) => {
    const { studioId, userId } = req.session;
    const month = parse(statsQuery, req.query).month ?? indiaDay().slice(0, 7);
    const start = indiaTime(`${month}-01`, 0);
    const end = indiaTime(`${shiftMonth(month, 1)}-01`, 0);
    const rows = await withStudio(db, studioId, async (tx) => {
      const found = await tx
        .select({
          id: enquiries.id,
          createdAt: enquiries.createdAt,
          name: clients.name,
          phone: clients.phone,
          source: enquiries.source,
          idea: enquiries.idea,
          status: enquiries.status,
          startsAt: appointments.startsAt,
          pricePaise: latestPrice,
        })
        .from(enquiries)
        .innerJoin(clients, eq(clients.id, enquiries.clientId))
        .leftJoin(appointments, eq(appointments.enquiryId, enquiries.id))
        .where(
          and(
            eq(enquiries.studioId, studioId),
            or(
              and(gte(enquiries.createdAt, start), lt(enquiries.createdAt, end)),
              and(gte(appointments.startsAt, start), lt(appointments.startsAt, end)),
            ),
          ),
        )
        .orderBy(asc(enquiries.createdAt))
        .limit(5000);
      const received = await tx
        .select({ enquiryId: roomPosts.enquiryId, kind: roomPosts.kind, about: roomPosts.about })
        .from(roomPosts)
        .where(and(eq(roomPosts.studioId, studioId), inArray(roomPosts.kind, ["received", "refunded"])));
      const asked = await tx
        .select({ enquiryId: roomPosts.enquiryId, number: roomPosts.number, amountPaise: roomPosts.amountPaise })
        .from(roomPosts)
        .where(and(eq(roomPosts.studioId, studioId), eq(roomPosts.kind, "deposit")));
      await tx.insert(auditLog).values({ studioId, userId, action: `exported_${month}` });
      const amounts = new Map(asked.map((post) => [`${post.enquiryId}-${post.number}`, post.amountPaise ?? 0]));
      const kept = new Map<string, number>();
      for (const { enquiryId: at, kind, about } of received) {
        const amount = amounts.get(`${at}-${about}`) ?? 0;
        kept.set(at, (kept.get(at) ?? 0) + (kind === "received" ? amount : -amount));
      }
      return found.map((row) => ({ ...row, depositPaise: kept.get(row.id) ?? 0 }));
    });
    // A text that starts with = or + would run as a formula in Excel.
    const cell = (value: string | number) =>
      typeof value === "number" ? String(value) : `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
    const lines = [
      ["Asked on", "Client", "Phone", "Came from", "Idea", "Status", "Price in ₹", "Deposit received in ₹", "Booked for"],
      ...rows.map((row) => [
        // With spaces, or Excel shows 9.2E+11
        indiaDay(row.createdAt), row.name, row.phone.replace(/^(\d{2})(\d{5})(\d{5})$/, "$1 $2 $3"), sourceName(row.source), row.idea, row.status,
        row.pricePaise === null ? "" : row.pricePaise / 100, row.depositPaise / 100, row.startsAt ? indiaDay(row.startsAt) : "",
      ]),
    ];
    res
      .set("Content-Disposition", `attachment; filename="ink-convention-${month}.csv"`)
      .type("text/csv; charset=utf-8")
      .send(`\uFEFF${lines.map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`);
  });

  /* The numbers for one month, and the twelve months up to it. */
  router.get("/stats", async (req, res) => {
    const { studioId } = req.session;
    const month = parse(statsQuery, req.query).month ?? indiaDay().slice(0, 7);
    const nextMonth = new Date(`${month}-01T00:00:00Z`);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    const start = indiaTime(`${month}-01`, 0);
    const end = indiaTime(`${nextMonth.toISOString().slice(0, 7)}-01`, 0);
    const firstOfTrend = new Date(`${month}-01T00:00:00Z`);
    firstOfTrend.setUTCMonth(firstOfTrend.getUTCMonth() - 11);
    const since = indiaTime(`${firstOfTrend.toISOString().slice(0, 7)}-01`, 0);

    const data = await withStudio(db, studioId, async (tx) => ({
      byStatus: await tx
        .select({ status: enquiries.status, total: count() })
        .from(enquiries)
        .where(
          and(
            eq(enquiries.studioId, studioId),
            gte(enquiries.createdAt, start),
            lt(enquiries.createdAt, end),
          ),
        )
        .groupBy(enquiries.status),
      created: await tx
        .select({ createdAt: enquiries.createdAt })
        .from(enquiries)
        .where(
          and(
            eq(enquiries.studioId, studioId),
            gte(enquiries.createdAt, since),
            lt(enquiries.createdAt, end),
          ),
        ),
      sessions: await tx
        .select({ startsAt: appointments.startsAt })
        .from(appointments)
        .where(
          and(
            eq(appointments.studioId, studioId),
            gte(appointments.startsAt, since),
            lt(appointments.startsAt, end),
          ),
        ),
    }));

    const counts = { new: 0, quoted: 0, booked: 0, completed: 0, declined: 0 };
    for (const row of data.byStatus) counts[row.status] = Number(row.total);
    const trend = Array.from({ length: 12 }, (_, index) => {
      const date = new Date(firstOfTrend);
      date.setUTCMonth(date.getUTCMonth() + index);
      return { month: date.toISOString().slice(0, 7), enquiries: 0, bookings: 0 };
    });
    const byMonth = new Map(trend.map((item) => [item.month, item]));
    for (const row of data.created) {
      const item = byMonth.get(indiaDay(row.createdAt).slice(0, 7));
      if (item) item.enquiries += 1;
    }
    for (const row of data.sessions) {
      const item = byMonth.get(indiaDay(row.startsAt).slice(0, 7));
      if (item) item.bookings += 1;
    }
    /* Always relative to today, whatever month is being looked at. */
    const today = indiaDay();
    const thisMonth = today.slice(0, 7);
    const lastMonth = shiftMonth(thisMonth, -1);
    const sinceMonday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
    const weekFrom = indiaDay(new Date(), -sinceMonday);
    const weekTo = indiaDay(new Date(), 6 - sinceMonday);
    const weekEnd = new Date(indiaTime(weekFrom, 0).getTime() + 7 * 86_400_000);
    const glanceStart = indiaTime(`${lastMonth}-01`, 0);
    const glanceEnd = new Date(
      Math.max(indiaTime(`${shiftMonth(thisMonth, 1)}-01`, 0).getTime(), weekEnd.getTime()),
    );
    const recent = await withStudio(db, studioId, async (tx) => ({
      created: await tx
        .select({ at: enquiries.createdAt })
        .from(enquiries)
        .where(
          and(
            eq(enquiries.studioId, studioId),
            gte(enquiries.createdAt, glanceStart),
            lt(enquiries.createdAt, glanceEnd),
          ),
        ),
      sessions: await tx
        .select({ at: appointments.startsAt })
        .from(appointments)
        .where(
          and(
            eq(appointments.studioId, studioId),
            gte(appointments.startsAt, glanceStart),
            lt(appointments.startsAt, glanceEnd),
          ),
        ),
    }));
    const lastWeekFrom = indiaDay(new Date(), -sinceMonday - 7);
    const lastWeekTo = indiaDay(new Date(), -sinceMonday - 1);
    const glance = {
      week: { from: weekFrom, to: weekTo, enquiries: 0, sessions: 0 },
      lastWeek: { from: lastWeekFrom, to: lastWeekTo, enquiries: 0, sessions: 0 },
      thisMonth: { month: thisMonth, enquiries: 0, sessions: 0 },
      lastMonth: { month: lastMonth, enquiries: 0, sessions: 0 },
    };
    const tally = (rows: { at: Date }[], field: "enquiries" | "sessions") => {
      for (const row of rows) {
        const day = indiaDay(row.at);
        if (day.startsWith(thisMonth)) glance.thisMonth[field] += 1;
        if (day.startsWith(lastMonth)) glance.lastMonth[field] += 1;
        if (day >= weekFrom && day <= weekTo) glance.week[field] += 1;
        if (day >= lastWeekFrom && day <= lastWeekTo) glance.lastWeek[field] += 1;
      }
    };
    tally(recent.created, "enquiries");
    tally(recent.sessions, "sessions");

    const canEnd = await hasBookingEnds(db);
    const more = await withStudio(db, studioId, (tx) => readMoney(tx, studioId, start, end, canEnd));

    res.json({
      glance,
      ...more,
      month,
      enquiries: { total: Object.values(counts).reduce((sum, n) => sum + n, 0), ...counts },
      bookings: data.sessions.filter((row) => indiaDay(row.startsAt).startsWith(month)).length,
      trend,
    });
  });

  /* Books a date, or changes it. An overlap is only a warning: the artist
     may have a reason, so they can book it anyway. */
  router.put("/enquiries/:id/booking", async (req, res) => {
    const { studioId, userId } = req.session;
    const id = enquiryId(req.params.id);
    const { day, time, minutes, allowOverlap } = parse(newBooking, req.body);
    const startsAt = new Date(`${day}T${time}:00+05:30`);
    const endsAt = new Date(startsAt.getTime() + minutes * 60_000);
    if (day > indiaDay(new Date(), 730)) {
      throw new HttpError(400, "Choose a date within the next two years.");
    }

    const result = await withStudio(db, studioId, async (tx) => {
      // One booking after the other, so two at the same moment see each other.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`booking:${studioId}`}, 0))`);
      const { status, clientId } = await lockEnquiry(tx, studioId, id);
      if (status !== "quoted" && status !== "booked") {
        throw new HttpError(409, "This enquiry was changed. Please check it again.");
      }
      const [old] = await tx
        .select({ startsAt: appointments.startsAt })
        .from(appointments)
        .where(and(eq(appointments.studioId, studioId), eq(appointments.enquiryId, id)));
      const isSameStart = old?.startsAt.getTime() === startsAt.getTime();
      if (!isSameStart && startsAt <= new Date()) {
        throw new HttpError(400, "That time has already passed. Choose a later one.");
      }
      if (!allowOverlap) {
        const others = await readAppointments(tx, studioId, startsAt, endsAt);
        const overlap = others.find((other) => other.enquiryId !== id);
        if (overlap) return { overlap };
      }

      if (isSameStart) {
        await tx
          .update(appointments)
          .set({ endsAt })
          .where(and(eq(appointments.studioId, studioId), eq(appointments.enquiryId, id)));
        return { enquiry: await readEnquiry(tx, studioId, id) };
      }

      const wish = (await bookingState(tx, studioId, id))?.wish;
      await automations.cancelPlanned(tx, studioId, id);
      await removeAppointment(tx, studioId, id);
      const [added] = await tx
        .insert(appointments)
        .values({ studioId, enquiryId: id, startsAt, endsAt })
        .returning({ id: appointments.id });
      await update(tx, studioId, id, { status: "booked", followUpOn: null });
      await tx.insert(enquiryEvents).values({
        studioId,
        enquiryId: id,
        userId,
        fromStatus: status,
        toStatus: "booked",
      });
      const [client] = await tx
        .select({ name: clients.name })
        .from(clients)
        .where(and(eq(clients.studioId, studioId), eq(clients.id, clientId)));
      await automations.onBooking(tx, {
        id: added!.id,
        studioId,
        enquiryId: id,
        clientName: client!.name,
        startsAt,
      });
      if (wish) await sayMoved(tx, studioId, id, wish.number, startsAt);
      return { enquiry: await readEnquiry(tx, studioId, id) };
    });
    res.json(result);
  });

  /* A booking that doesn't happen: cancelled, or nobody came. The enquiry goes
     back to Quoted, so a new date is one tap away. */
  router.post("/enquiries/:id/booking/end", async (req, res) => {
    const { studioId, userId } = req.session;
    const id = enquiryId(req.params.id);
    const { kind } = parse(z.object({ kind: z.enum(bookingEnds.kind.enumValues, "Choose what happened.") }), req.body);
    if (!(await hasBookingEnds(db))) throw new HttpError(503, "This isn’t ready yet. Please try again later.");
    const enquiry = await withStudio(db, studioId, async (tx) => {
      const { status } = await lockEnquiry(tx, studioId, id);
      if (status !== "booked") throw new HttpError(409, "This enquiry was changed. Please check it again.");
      const [old] = await tx
        .select({ startsAt: appointments.startsAt })
        .from(appointments)
        .where(and(eq(appointments.studioId, studioId), eq(appointments.enquiryId, id)));
      if (kind === "no_show" && (!old || old.startsAt > new Date())) throw new HttpError(409, "The booking hasn’t started yet.");
      await tx.insert(bookingEnds).values({ studioId, enquiryId: id, startsAt: old?.startsAt ?? null, kind });
      await removeAppointment(tx, studioId, id);
      await update(tx, studioId, id, { status: "quoted", followUpOn: indiaDay(new Date(), 2) });
      await tx.insert(enquiryEvents).values({ studioId, enquiryId: id, userId, fromStatus: status, toStatus: "quoted" });
      await automations.cancelPlanned(tx, studioId, id);
      return readEnquiry(tx, studioId, id);
    });
    res.json({ enquiry });
  });

  /* The artist messaged the client personally: ask again in two days. */
  router.post("/enquiries/:id/followed-up", async (req, res) => {
    const { studioId } = req.session;
    const id = enquiryId(req.params.id);
    const enquiry = await withStudio(db, studioId, async (tx) => {
      const { status } = await lockEnquiry(tx, studioId, id);
      if (status === "quoted") {
        await update(tx, studioId, id, { followUpOn: indiaDay(new Date(), 2) });
        await automations.cancelPlanned(tx, studioId, id);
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
        if (status === "quoted") await removeAppointment(tx, studioId, id);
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
        await automations.cancelPlanned(tx, studioId, id);
        if (status === "completed" && wasReady(db)) await automations.onCompleted(tx, studioId, id);
      }
      return readEnquiry(tx, studioId, id);
    });
    res.json({ enquiry });
  });

  /* Deletes an enquiry with its quotes, messages, booking, history and Design
     Room. The client, a signed consent form and a review stay. */
  router.delete("/enquiries/:id", async (req, res) => {
    const { studioId, userId } = req.session;
    const id = enquiryId(req.params.id);
    await withStudio(db, studioId, async (tx) => {
      await lockEnquiry(tx, studioId, id);
      await tx
        .insert(auditLog)
        .values({ studioId, userId, action: "deleted_enquiry" });
      await tx
        .delete(enquiries)
        .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, id)));
    });
    await files.remove(roomFolder(studioId, id));
    res.json({ ok: true });
  });

  /* ---------- Automatic messages ---------- */

  async function readAutomations(tx: Database, studioId: string) {
    const settings = await tx
      .select()
      .from(automationSettings)
      .where(eq(automationSettings.studioId, studioId));
    const ready = wasReady(db);
    const kinds = messageKind.enumValues.filter((kind) => ready || !["aftercare", "review_request"].includes(kind));
    return kinds.map((kind) => {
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
