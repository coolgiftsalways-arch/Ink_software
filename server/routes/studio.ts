import { and, asc, count, desc, eq, gt, gte, isNotNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import {
  appointments,
  auditLog,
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
  roomPosts,
  rooms,
  studios,
  unlistedStudios,
  users,
} from "../../database/schema.ts";
import { AUTOMATIONS, sendingState, type Automations } from "../automations.ts";
import type { Config } from "../config.ts";
import { hasNotes, hasPlans, isReady, wasReady, withStudio, type Database } from "../db.ts";
import { roomFolder, type Files } from "../files.ts";
import { pageSteps } from "../finished.ts";
import { HttpError, parse } from "../http.ts";
import { planFor } from "../plan.ts";
import { readPortfolio } from "../portfolio.ts";
import { indiaDay, indiaTime } from "../time.ts";
import { roomToken } from "../secrets.ts";
import { isAdmin } from "./admin.ts";
import { studioDetails } from "./auth.ts";
import { depositAmount, depositState, designState, unreadPosts } from "./room.ts";

const PAGE_SIZE = 30;

const listQuery = z.object({
  status: z.enum([...enquiryStatus.enumValues, "due"]).optional(),
  before: z.iso.datetime().optional(),
});

const studioFields = {
  name: studios.name,
  city: studios.city,
  address: studios.address,
  slug: studios.slug,
  upiId: studios.upiId,
  depositPaise: studios.depositPaise,
  theme: studios.theme,
  heroSize: studios.heroSize,
  heroPosition: studios.heroPosition,
};

/* The 20 looks. Keep in step with web/src/themes.ts. */
const THEME_IDS = [
  "awwads-wing",
  "dark-luxury",
  "minimal-editorial",
  "neo-brutalist",
  "modern-studio",
  "monochrome",
  "vintage-craft",
  "ink-journal",
  "artistic-collage",
  "cinematic-photo",
  "minimal-dark",
  "clean-white",
  "split-grid",
  "bold-type",
  "modern-neon",
  "oriental-ink",
  "nature-ink",
  "futuristic",
  "art-gallery",
  "raw-studio",
];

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
  // "test" follows up after a minute. It only exists in test mode.
  followUp: z.enum(["none", "1", "2", "3", "7", "test"], "Choose when to follow up."),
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
      .select(studioFields)
      .from(studios)
      .where(eq(studios.id, req.session.studioId));
    const { studioId, userId } = req.session;
    const [account] = await db.select({ phone: users.phone, since: users.createdAt }).from(users).where(eq(users.id, userId));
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
        .returning(studioFields);
    });
    res.json({ studio });
  });

  /* Without a UPI ID there are no deposits. Without an amount, the artist asks
     for each one by hand. */
  router.put("/studio/deposit", async (req, res) => {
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
        .returning(studioFields);
    });
    res.json({ studio });
  });

  /* One of the 20 looks for the booking page. */
  router.put("/studio/theme", async (req, res) => {
    const { studioId, userId } = req.session;
    const { theme } = parse(
      z.object({ theme: z.string().refine((value) => THEME_IDS.includes(value), "Pick one of the looks.") }),
      req.body,
    );
    const [studio] = await withStudio(db, studioId, async (tx) => {
      await tx.insert(auditLog).values({ studioId, userId, action: "changed_theme" });
      return tx.update(studios).set({ theme }).where(eq(studios.id, studioId)).returning(studioFields);
    });
    res.json({ studio });
  });

  /* How big the hero picture is, and where it sits on the page. */
  router.put("/studio/hero", async (req, res) => {
    const { studioId, userId } = req.session;
    const { heroSize, heroPosition } = parse(
      z.object({
        heroSize: z.enum(["small", "medium", "large"]),
        heroPosition: z.enum(["left", "center", "right"]),
      }),
      req.body,
    );
    const [studio] = await withStudio(db, studioId, async (tx) => {
      await tx.insert(auditLog).values({ studioId, userId, action: "changed_hero_style" });
      return tx.update(studios).set({ heroSize, heroPosition }).where(eq(studios.id, studioId)).returning(studioFields);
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
          unread: unreadPosts,
          createdAt: enquiries.createdAt,
          clientName: clients.name,
        })
        .from(enquiries)
        .innerJoin(clients, eq(clients.id, enquiries.clientId))
        .where(
          and(
            eq(enquiries.studioId, studioId),
            status === "due" ? isDue(studioId)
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
        preferredDate: enquiries.preferredDate,
        photoId: photos.id,
        photoTitle: photos.title,
        themeId: enquiries.themeId,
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
    return {
      ...enquiry,
      consentId: consent?.id ?? null,
      review: review ?? null,
      room: roomToken(studioId, id, config.appSecret),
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

    res.json({
      glance,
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
      return { enquiry: await readEnquiry(tx, studioId, id) };
    });
    res.json(result);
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
