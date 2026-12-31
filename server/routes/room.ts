import { and, asc, count, desc, eq, gt, inArray, sql } from "drizzle-orm";
import express, { Router, type Request, type Response } from "express";
import { z } from "zod";

import {
  appointments,
  bookingEnds,
  clients,
  consents,
  enquiries,
  enquiryEvents,
  photos,
  quotes,
  reviews,
  roomPhotos,
  roomPosts,
  rooms,
  studios,
  type RoomDesign,
} from "../../database/schema.ts";
import type { Alerts } from "../alerts.ts";
import type { Automations } from "../automations.ts";
import type { Config } from "../config.ts";
import { consentForm, QUESTIONS, readTexts } from "../consent.ts";
import { hasBookingEnds, isReady, wasReady, withStudio, type Database } from "../db.ts";
import { quoteDetails, saveQuoteDetails } from "../extras.ts";
import { roomFile, type Files } from "../files.ts";
import { HttpError, limiter, parse } from "../http.ts";
import { checkLink, renewLink } from "../room-link.ts";
import { hashToken, isRoomPass, readRoomToken, ROOM_PASS_MS, roomPass } from "../secrets.ts";
import { indiaDay } from "../time.ts";
import { PARTS, readWish, writeWish, type Part } from "../wish.ts";
import { jpeg } from "./portfolio.ts";

const MAX_TRIES = 5;
const MAX_POSTS = 1000;
const MAX_PHOTOS = { client: 10, artist: 60 };
const MAX_BYTES = 500_000;

type Side = "artist" | "client";
interface Place {
  side: Side;
  studioId: string;
  enquiryId: string;
  link?: number; // Which of the client's links this is
  news?: string; // What the client just did, for an alert to the artist
}

const message = z.string().trim().max(1500, "That message is too long.");
const share = (min: number, max: number) => z.number("Place the design on the photo.").min(min).max(max);
const placement = z.object({
  x: share(0, 1),
  y: share(0, 1),
  width: share(0.03, 2),
  angle: share(-180, 180),
});

const newPhoto = z.object({
  kind: z.enum(["body", "design", "other"]),
  width: z.number().int().min(1).max(3000),
  height: z.number().int().min(1).max(3000),
  data: jpeg(MAX_BYTES),
});

const ownColor = z.string().regex(/^#[0-9a-f]{6}$/i, "Choose the colour again.");
/* One drawing or text on the photo. */
const layer = placement.extend({
  photoId: z.uuid("Choose the design."),
  curve: share(0, 1).optional(),
  strength: share(0.3, 1).optional(),
  isFlipped: z.boolean().optional(),
  ink: z.enum(["own", "grey", "black", "red", "blue", "green", "purple", "brown", "white"]).or(ownColor).optional(),
  fill: z.enum(["none", "grey", "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"]).or(ownColor).optional(),
  line: z.enum(["own", "fine", "bold"]).optional(),
  shade: z.enum(["own", "soft", "real", "dots", "lines"]).optional(),
});
const MAX_MORE = 5;
const newDesign = layer.extend({
  more: z.array(layer).max(MAX_MORE, `Use up to ${MAX_MORE + 1} designs and texts on one photo.`).optional(),
  style: z.string().trim().max(40, "Keep the style shorter.").optional(),
  needles: z.string().trim().max(80, "Keep the needles shorter.").optional(),
  sessions: z.number("Enter the number of sessions.").int("Enter whole sessions.").min(1, "Enter at least 1 session.").max(50, "That’s too many sessions.").nullable().optional(),
  hours: z.number("Enter the hours.").min(0.5, "Enter at least half an hour.").max(200, "That’s too many hours.").nullable().optional(),
  bodyId: z.uuid().nullable(),
  size: z.string().trim().max(40, "Keep the size shorter."),
  photoCm: z.number("Measure the photo again.").min(1, "Measure the photo again.").max(1000, "Measure the photo again.").nullable().optional(),
  price: z
    .number("Enter the price in rupees.")
    .int("Enter a price without paise.")
    .min(1, "Enter the price in rupees.")
    .max(1_000_000, "That price is too high.")
    .nullable(),
  text: message,
});

const postNumber = z.number().int().min(1);

export const depositAmount = z
  .number("Enter the deposit in rupees.")
  .int("Enter a deposit without paise.")
  .min(1, "Enter the deposit in rupees.")
  .max(100_000, "That deposit is too high.");

const gone = () => new HttpError(404, "This Design Room doesn’t exist.");
const newer = () => new HttpError(409, "There is a newer version. Please look at that one.");

const inRoom = (
  table: typeof rooms | typeof roomPosts | typeof roomPhotos,
  { studioId, enquiryId }: Place,
) => and(eq(table.studioId, studioId), eq(table.enquiryId, enquiryId));

/* The first designs said isGrey, before there were other inks. */
export function withInk({ isGrey, ...design }: RoomDesign & { isGrey?: boolean }): RoomDesign {
  return isGrey && !design.ink ? { ...design, ink: "grey" } : design;
}

/* The latest step about the design: sent, approved or to be changed. */
export async function designState(tx: Database, studioId: string, enquiryId: string) {
  const [last] = await tx
    .select({ kind: roomPosts.kind })
    .from(roomPosts)
    .where(
      and(
        eq(roomPosts.studioId, studioId),
        eq(roomPosts.enquiryId, enquiryId),
        inArray(roomPosts.kind, ["design", "approved", "change"]),
      ),
    )
    .orderBy(desc(roomPosts.number))
    .limit(1);
  return last?.kind ?? null;
}

/* The newest deposit and what happened to it. */
export async function depositState(tx: Database, studioId: string, enquiryId: string) {
  const posts = await tx
    .select({
      number: roomPosts.number,
      kind: roomPosts.kind,
      note: roomPosts.text,
      about: roomPosts.about,
      amountPaise: roomPosts.amountPaise,
    })
    .from(roomPosts)
    .where(
      and(
        eq(roomPosts.studioId, studioId),
        eq(roomPosts.enquiryId, enquiryId),
        inArray(roomPosts.kind, ["deposit", "paid", "received", "missing", "waived", "refunded"]),
      ),
    )
    .orderBy(desc(roomPosts.number));
  const asked = posts.find((post) => post.kind === "deposit");
  if (!asked) return null;
  const last = posts.find((post) => post.about === asked.number);
  const kind = last?.kind;
  return {
    number: asked.number,
    amountPaise: asked.amountPaise!,
    state: kind === "paid" || kind === "received" || kind === "waived" || kind === "refunded" ? kind : ("asked" as const),
    isMissing: kind === "missing",
    note: kind === "paid" ? last!.note : "",
  };
}

/* The booking, and the new date the client asked for since it was made. A new
   booking has a new time of making, so it answers every older wish. */
export async function bookingState(tx: Database, studioId: string, enquiryId: string) {
  const [booking] = await tx
    .select({ startsAt: appointments.startsAt, endsAt: appointments.endsAt })
    .from(appointments)
    .where(and(eq(appointments.studioId, studioId), eq(appointments.enquiryId, enquiryId)));
  if (!booking) return null;
  const { rows } = (await tx.execute(sql`
    SELECT p.number, p.kind, p.text FROM room_posts p
    JOIN appointments a ON a.studio_id = p.studio_id AND a.enquiry_id = p.enquiry_id AND p.created_at > a.created_at
    WHERE p.studio_id = ${studioId} AND p.enquiry_id = ${enquiryId} AND p.kind IN ('move', 'kept')
    ORDER BY p.number DESC LIMIT 1`)) as unknown as { rows: { number: number; kind: string; text: string }[] };
  const last = rows[0];
  return { ...booking, wish: last?.kind === "move" ? { number: last.number, ...readWish(last.text) } : null };
}

/* The same question for a whole list. For use inside a query on enquiries. */
export const wantsNewDate = sql<boolean>`coalesce((
  SELECT p.kind = 'move' FROM room_posts p
  JOIN appointments a ON a.studio_id = p.studio_id AND a.enquiry_id = p.enquiry_id AND p.created_at > a.created_at
  WHERE p.studio_id = ${enquiries.studioId} AND p.enquiry_id = ${enquiries.id} AND p.kind IN ('move', 'kept')
  ORDER BY p.number DESC LIMIT 1
), false)`;

/* Tells the client in the chat that their wish came true. */
export async function sayMoved(tx: Database, studioId: string, enquiryId: string, wish: number, startsAt: Date) {
  const place: Place = { side: "artist", studioId, enquiryId };
  const { posts } = await lockRoom(tx, place);
  // A full chat is no reason to refuse the booking.
  if (posts < MAX_POSTS) await addPost(tx, place, posts, { kind: "moved", about: wish, text: startsAt.toISOString() });
}

/* Posts of the client that the artist has not seen. For use inside a query
   on enquiries. */
export const unreadPosts = sql<number>`(
  SELECT count(*)::int FROM room_posts p
  JOIN rooms r ON r.studio_id = p.studio_id AND r.enquiry_id = p.enquiry_id
  WHERE p.studio_id = ${enquiries.studioId} AND p.enquiry_id = ${enquiries.id}
    AND p.author = 'client' AND p.number > r.artist_read
)`;

/* The consent form, the aftercare and the review: what comes around the
   tattoo itself. */
async function readForms(tx: Database, { side, studioId, enquiryId }: Place, status: string, studioName: string) {
  const [consent] = await tx
    .select({ id: consents.id, signedAt: consents.createdAt })
    .from(consents)
    .where(and(eq(consents.studioId, studioId), eq(consents.enquiryId, enquiryId)));
  const [review] = await tx
    .select({ stars: reviews.stars, text: reviews.text, reply: reviews.reply })
    .from(reviews)
    .where(and(eq(reviews.studioId, studioId), eq(reviews.enquiryId, enquiryId)));
  const isDone = status === "completed";
  const canSign = side === "client" && !consent && (status === "booked" || isDone);
  const texts = canSign || isDone ? await readTexts(tx, studioId, studioName) : null;
  return {
    consent: consent ? { signedAt: consent.signedAt, id: side === "artist" ? consent.id : null } : null,
    consentForm: canSign ? { text: texts!.consent, questions: QUESTIONS } : null,
    aftercare: isDone ? texts!.aftercare : "",
    review: review ?? null,
    canReview: side === "client" && isDone && !review,
  };
}

async function readRoom(tx: Database, place: Place, { ready, canEnd }: { ready: boolean; canEnd: boolean }) {
  const { side, studioId, enquiryId } = place;
  const [request] = await tx
    .select({
      idea: enquiries.idea,
      placement: enquiries.placement,
      size: enquiries.size,
      budget: enquiries.budget,
      status: enquiries.status,
      clientName: clients.name,
      clientPhone: clients.phone,
      studioName: studios.name,
      slug: studios.slug,
      upiId: studios.upiId,
      depositPaise: studios.depositPaise,
    })
    .from(enquiries)
    .innerJoin(clients, eq(clients.id, enquiries.clientId))
    .innerJoin(studios, eq(studios.id, enquiries.studioId))
    .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, enquiryId)));
  if (!request) throw gone();
  const posts = await tx
    .select({
      number: roomPosts.number,
      author: roomPosts.author,
      kind: roomPosts.kind,
      text: roomPosts.text,
      photoId: roomPosts.photoId,
      design: roomPosts.design,
      about: roomPosts.about,
      amountPaise: roomPosts.amountPaise,
      createdAt: roomPosts.createdAt,
    })
    .from(roomPosts)
    .where(inRoom(roomPosts, place))
    .orderBy(asc(roomPosts.number));
  const photos = await tx
    .select({
      id: roomPhotos.id,
      author: roomPhotos.author,
      kind: roomPhotos.kind,
      width: roomPhotos.width,
      height: roomPhotos.height,
    })
    .from(roomPhotos)
    .where(inRoom(roomPhotos, place))
    .orderBy(asc(roomPhotos.createdAt));

  // What is shown now counts as seen.
  const newest = posts.at(-1)?.number ?? 0;
  const mine = side === "artist" ? rooms.artistRead : rooms.clientRead;
  const [room] = await tx.select().from(rooms).where(inRoom(rooms, place));
  if ((side === "artist" ? room?.artistRead : room?.clientRead) !== newest && newest) {
    await tx
      .update(rooms)
      .set(side === "artist" ? { artistRead: newest } : { clientRead: newest })
      .where(and(inRoom(rooms, place), sql`${mine} < ${newest}`));
  }

  const { clientName, clientPhone, upiId, depositPaise, ...rest } = request;
  const deposit = await depositState(tx, studioId, enquiryId);
  // Why the last booking didn't happen, until there is a new one.
  const [end] = canEnd && rest.status === "quoted"
    ? await tx
        .select({ kind: bookingEnds.kind })
        .from(bookingEnds)
        .where(and(eq(bookingEnds.studioId, studioId), eq(bookingEnds.enquiryId, enquiryId)))
        .orderBy(desc(bookingEnds.createdAt))
        .limit(1)
    : [];
  const [quote] = await tx
    .select({ amountPaise: quotes.amountPaise, details: quoteDetails })
    .from(quotes)
    .where(and(eq(quotes.studioId, studioId), eq(quotes.enquiryId, enquiryId)))
    .orderBy(desc(quotes.createdAt))
    .limit(1);
  const forms = ready
    ? await readForms(tx, place, rest.status, rest.studioName)
    : { consent: null, consentForm: null, aftercare: "", review: null, canReview: false };
  return {
    side,
    ...rest,
    ...forms,
    posts: posts.map((post) => ({ ...post, design: post.design && withInk(post.design) })),
    photos,
    deposit,
    booking: rest.status === "booked" ? await bookingState(tx, studioId, enquiryId) : null,
    ended: end?.kind ?? null,
    // Only one that says more than the price, and not for a closed request.
    quote: quote?.details && rest.status !== "new" && rest.status !== "declined" ? { amountPaise: quote.amountPaise, ...quote.details } : null,
    // Clients see where to pay only when there is something to pay.
    upiId: side === "artist" || deposit?.state === "asked" ? upiId : "",
    depositPaise: upiId ? depositPaise : 0,
    read: (side === "artist" ? room?.artistRead : room?.clientRead) ?? 0, // Before this time
    seen: (side === "artist" ? room?.clientRead : room?.artistRead) ?? 0,
    // A stranger can ask for a tattoo with somebody else's number, so the
    // client's side never shows the name we already had for it.
    client:
      side === "artist"
        ? { name: clientName, phone: clientPhone, isLockedOut: (room?.wrongTries ?? 0) >= MAX_TRIES }
        : null,
  };
}

type Room = Awaited<ReturnType<typeof readRoom>>;

/* With the version, a page that asks again gets a tiny answer. */
const withVersion = ({ read, ...room }: Room) => ({
  ...room,
  read,
  version: hashToken(JSON.stringify(room)).slice(0, 16),
});

/* Makes the room if needed. The lock lets changes happen one by one. */
async function lockRoom(tx: Database, place: Place) {
  const { studioId, enquiryId, side } = place;
  const [enquiry] = await tx
    .select({ status: enquiries.status, clientId: enquiries.clientId })
    .from(enquiries)
    .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, enquiryId)))
    .for("update");
  if (!enquiry) throw gone();
  if (side === "client" && enquiry.status === "declined") {
    throw new HttpError(409, "This request is closed.");
  }
  await tx.insert(rooms).values({ studioId, enquiryId }).onConflictDoNothing();
  const [room] = await tx.select().from(rooms).where(inRoom(rooms, place)).for("update");
  return { ...enquiry, posts: room!.posts };
}

async function addPost(
  tx: Database,
  place: Place,
  posts: number,
  post: Pick<typeof roomPosts.$inferInsert, "kind" | "text" | "photoId" | "design" | "about" | "amountPaise">,
) {
  if (posts >= MAX_POSTS) throw new HttpError(409, "This room is full. Please go on in WhatsApp.");
  const { studioId, enquiryId, side } = place;
  const number = posts + 1;
  await tx.insert(roomPosts).values({ studioId, enquiryId, number, author: side, ...post });
  await tx.update(rooms).set({ posts: number }).where(inRoom(rooms, place));
  if (side === "client") place.news = post.kind;
  return number;
}

/* The client can only answer the newest design. */
async function newestDesign(tx: Database, place: Place, number: number) {
  const [design] = await tx
    .select({ number: roomPosts.number, design: roomPosts.design })
    .from(roomPosts)
    .where(and(inRoom(roomPosts, place), eq(roomPosts.kind, "design")))
    .orderBy(desc(roomPosts.number))
    .limit(1);
  if (!design?.design || design.number !== number) throw newer();
  return design.design;
}

/* Everything the client and the artist can do. `res.locals.place` says who
   is asking and for which room. It is set after checking the login or link. */
function roomActions(db: Database, automations: Automations, files: Files, alerts: Alerts, side: Side) {
  const router = Router({ mergeParams: true });
  const placeOf = (res: Response) => res.locals.place as Place;

  const whatIsThere = async () => {
    const [ready, canEnd] = await Promise.all([isReady(db), hasBookingEnds(db)]);
    return { ready, canEnd };
  };

  /* Does the work, then answers with the whole room. */
  const change =
    (work: (tx: Database, place: Place, req: Request, canEnd: boolean) => Promise<unknown>) =>
    async (req: Request, res: Response) => {
      const place = placeOf(res);
      const ready = await whatIsThere();
      const room = await withStudio(db, place.studioId, async (tx) => {
        const added = await work(tx, place, req, ready.canEnd);
        return { ...withVersion(await readRoom(tx, place, ready)), added };
      });
      if (place.news) void alerts.news(place.news, place.studioId, place.enquiryId);
      res.json(room);
    };

  router.get("/", async (req, res) => {
    const place = placeOf(res);
    const ready = await whatIsThere();
    const room = withVersion(await withStudio(db, place.studioId, (tx) => readRoom(tx, place, ready)));
    res.json(req.query.version === room.version ? { version: room.version } : room);
  });

  router.get("/photos/:id", async (req, res) => {
    const place = placeOf(res);
    const id = z.uuid().safeParse(req.params.id);
    const [photo] = id.success
      ? await withStudio(db, place.studioId, (tx) =>
          tx
            .select({ data: roomPhotos.data })
            .from(roomPhotos)
            .where(and(inRoom(roomPhotos, place), eq(roomPhotos.id, id.data))),
        )
      : [];
    if (!photo) throw new HttpError(404, "This photo doesn’t exist.");
    const picture = await files.read(photo.data, roomFile(place.studioId, place.enquiryId, id.data!));
    res.set("Cache-Control", "private, max-age=3600").type("jpeg").send(picture);
  });

  router.post(
    "/messages",
    change(async (tx, place, req) => {
      const { text } = parse(z.object({ text: message.min(1, "Write a message.") }), req.body);
      const { posts } = await lockRoom(tx, place);
      await addPost(tx, place, posts, { kind: "text", text });
    }),
  );

  router.post(
    "/photos",
    change(async (tx, place, req) => {
      const { data, ...photo } = parse(newPhoto, req.body);
      if (photo.kind === "design" && side !== "artist") throw new HttpError(403, "Only the artist adds designs.");
      const { posts } = await lockRoom(tx, place);
      const [now] = await tx
        .select({ total: count() })
        .from(roomPhotos)
        .where(and(inRoom(roomPhotos, place), eq(roomPhotos.author, side)));
      if ((now?.total ?? 0) >= MAX_PHOTOS[side]) {
        throw new HttpError(400, `You can add ${MAX_PHOTOS[side]} photos. Delete one first.`);
      }
      const { studioId, enquiryId } = place;
      const [added] = await tx
        .insert(roomPhotos)
        .values({ ...photo, data, studioId, enquiryId, author: side })
        .returning({ id: roomPhotos.id });
      // A design appears in the chat once the artist has placed it.
      if (photo.kind !== "design") {
        await addPost(tx, place, posts, { kind: "photo", photoId: added!.id });
      }
      return added!.id;
    }),
  );

  /* The artist can delete every photo, a client their own. Designs stay:
     they are what both agreed on. */
  router.delete(
    "/photos/:id",
    change(async (tx, place, req) => {
      const id = z.uuid().safeParse(req.params.id);
      const removed = id.success
        ? await tx
            .delete(roomPhotos)
            .where(
              and(
                inRoom(roomPhotos, place),
                eq(roomPhotos.id, id.data),
                inArray(roomPhotos.kind, ["body", "other"]),
                side === "client" ? eq(roomPhotos.author, "client") : undefined,
              ),
            )
            .returning({ id: roomPhotos.id })
        : [];
      if (!removed.length) throw new HttpError(404, "This photo can’t be deleted.");
      await files.remove(roomFile(place.studioId, place.enquiryId, removed[0]!.id));
    }),
  );

  if (side === "artist") {
    router.post(
      "/designs",
      change(async (tx, place, req) => {
        const { price, text, ...design } = parse(newDesign, req.body);
        const { posts } = await lockRoom(tx, place);
        const photos = await tx
          .select({ id: roomPhotos.id, kind: roomPhotos.kind })
          .from(roomPhotos)
          .where(inRoom(roomPhotos, place));
        const isThere = (id: string, isDesign: boolean) =>
          photos.some((photo) => photo.id === id && (photo.kind === "design") === isDesign);
        if (![design, ...(design.more ?? [])].every(({ photoId }) => isThere(photoId, true))) throw new HttpError(400, "Choose the design.");
        if (design.bodyId && !isThere(design.bodyId, false)) {
          throw new HttpError(409, "That photo was deleted. Choose another one.");
        }
        await addPost(tx, place, posts, {
          kind: "design",
          text,
          design: { ...design, pricePaise: price === null ? null : price * 100 },
        });
      }),
    );

    router.post(
      "/deposit",
      change(async (tx, place, req) => {
        const { amount } = parse(z.object({ amount: depositAmount }), req.body);
        const { status, posts } = await lockRoom(tx, place);
        if (status === "declined" || status === "completed") throw new HttpError(409, "This request is closed.");
        const [studio] = await tx.select({ upiId: studios.upiId }).from(studios).where(eq(studios.id, place.studioId));
        if (!studio?.upiId) throw new HttpError(400, "Add your UPI ID in Settings first.");
        const now = await depositState(tx, place.studioId, place.enquiryId);
        if (now && now.state !== "waived" && now.state !== "refunded") throw new HttpError(409, "You already asked for a deposit.");
        await addPost(tx, place, posts, { kind: "deposit", amountPaise: amount * 100 });
      }),
    );

    /* Only the artist can see whether the money arrived. */
    router.post(
      "/deposit/answer",
      change(async (tx, place, req) => {
        const { deposit: number, answer } = parse(
          z.object({ deposit: postNumber, answer: z.enum(["received", "missing", "waived"]) }),
          req.body,
        );
        const { posts } = await lockRoom(tx, place);
        const now = await depositState(tx, place.studioId, place.enquiryId);
        const isOpen = now?.number === number && (now.state === "paid" || (now.state === "asked" && answer !== "missing"));
        if (!isOpen || (now.state === "paid" && answer === "waived")) {
          throw new HttpError(409, "The deposit changed. Look at it again.");
        }
        await addPost(tx, place, posts, { kind: answer, about: number });
      }),
    );

    /* The artist sent the money back from their own UPI app. */
    router.post(
      "/deposit/refund",
      change(async (tx, place, req) => {
        const { deposit: number } = parse(z.object({ deposit: postNumber }), req.body);
        const { posts } = await lockRoom(tx, place);
        const now = await depositState(tx, place.studioId, place.enquiryId);
        if (now?.number !== number || now.state !== "received") throw new HttpError(409, "The deposit changed. Look at it again.");
        await addPost(tx, place, posts, { kind: "refunded", about: number, amountPaise: now.amountPaise });
      }),
    );

    /* The new date doesn't work, so the booked one stays. Answers without the
       room: this comes from the enquiry, where the chat hasn't been read. */
    router.post("/booking/keep", async (req, res) => {
      const place = placeOf(res);
      const { wish } = parse(z.object({ wish: postNumber }), req.body);
      await withStudio(db, place.studioId, async (tx) => {
        const { posts } = await lockRoom(tx, place);
        if ((await bookingState(tx, place.studioId, place.enquiryId))?.wish?.number !== wish) throw new HttpError(409, "This changed. Look at it again.");
        await addPost(tx, place, posts, { kind: "kept", about: wish });
      });
      res.json({ ok: true });
    });

    /* A new private link. The old one stops at once. */
    router.post("/link", async (_req, res) => {
      if (!(await hasBookingEnds(db))) throw new HttpError(503, "This isn’t ready yet. Please try again later.");
      const place = placeOf(res);
      await withStudio(db, place.studioId, async (tx) => {
        await lockRoom(tx, place);
        await renewLink(tx, place.studioId, place.enquiryId);
      });
      res.json({ ok: true });
    });

    /* Somebody typed the 4 digits wrong too often. */
    router.post(
      "/unlock",
      change((tx, place) => tx.update(rooms).set({ wrongTries: 0 }).where(inRoom(rooms, place))),
    );
    return router;
  }

  /* The booking the client looks at, if it can still be changed. */
  const theirBooking = async (tx: Database, { studioId, enquiryId }: Place, status: string, startsAt: string) => {
    const now = status === "booked" ? await bookingState(tx, studioId, enquiryId) : null;
    if (now?.startsAt.getTime() !== Date.parse(startsAt)) throw new HttpError(409, "Your booking changed. Please look at it again.");
    if (now.startsAt <= new Date()) throw new HttpError(409, "It’s already time for your tattoo. Please write to your artist in the chat.");
    return now;
  };
  const startsAt = z.iso.datetime("Please look at your booking again.");
  const note = z.string().trim().max(300, "Keep the message under 300 characters.").default("");

  /* Only a question. The booking stays until the artist answers. */
  router.post(
    "/booking/move",
    change(async (tx, place, req) => {
      const { startsAt: old, ...wish } = parse(
        z.object({
          startsAt,
          day: z.iso.date("Choose the day.").refine((day) => day >= indiaDay() && day <= indiaDay(new Date(), 366), "Choose a day within the next year."),
          part: z.enum(Object.keys(PARTS) as Part[], "Choose the time."),
          note,
        }),
        req.body,
      );
      const { status, posts } = await lockRoom(tx, place);
      const now = await theirBooking(tx, place, status, old);
      const text = writeWish(wish);
      if (now.wish && writeWish(now.wish) === text) return; // A second tap
      await addPost(tx, place, posts, { kind: "move", text });
    }),
  );

  /* The time is free at once. The artist finds the enquiry under Follow up. */
  router.post(
    "/booking/cancel",
    change(async (tx, place, req, canEnd) => {
      const form = parse(z.object({ startsAt, note }), req.body);
      const { status, posts } = await lockRoom(tx, place);
      const now = await theirBooking(tx, place, status, form.startsAt);
      const { studioId, enquiryId } = place;
      if (canEnd) await tx.insert(bookingEnds).values({ studioId, enquiryId, startsAt: now.startsAt, kind: "client_cancelled" });
      await tx.delete(appointments).where(and(eq(appointments.studioId, studioId), eq(appointments.enquiryId, enquiryId)));
      await tx
        .update(enquiries)
        .set({ status: "quoted", followUpOn: indiaDay() })
        .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, enquiryId)));
      await tx.insert(enquiryEvents).values({ studioId, enquiryId, fromStatus: status, toStatus: "quoted" });
      await automations.cancelPlanned(tx, studioId, enquiryId);
      await addPost(tx, place, posts, { kind: "cancelled", text: form.note });
    }),
  );

  router.post(
    "/approve",
    change(async (tx, place, req) => {
      const { design: number } = parse(z.object({ design: postNumber }), req.body);
      const { status, clientId, posts } = await lockRoom(tx, place);
      const { pricePaise } = await newestDesign(tx, place, number);
      const { studioId, enquiryId } = place;
      if ((await designState(tx, studioId, enquiryId)) === "approved") return; // A second tap
      const last = await addPost(tx, place, posts, { kind: "approved", about: number });
      if (status !== "new" && status !== "quoted") return;

      // Asks for the deposit by itself, if the artist wants that. Only once.
      const [studio] = await tx
        .select({ upiId: studios.upiId, depositPaise: studios.depositPaise })
        .from(studios)
        .where(eq(studios.id, studioId));
      // The advance and terms the artist already offered stay part of the new price.
      const [offer] = await tx
        .select({ details: quoteDetails })
        .from(quotes)
        .where(and(eq(quotes.studioId, studioId), eq(quotes.enquiryId, enquiryId)))
        .orderBy(desc(quotes.createdAt))
        .limit(1);
      const deposit = offer?.details?.advancePaise ?? studio?.depositPaise;
      if (studio?.upiId && deposit && !(await depositState(tx, studioId, enquiryId))) {
        await addPost(tx, { ...place, side: "artist" }, last, {
          kind: "deposit",
          amountPaise: Math.min(deposit, pricePaise ?? deposit),
        });
      }
      if (!pricePaise && status === "new") return;

      // The price is agreed too, so the artist can book a date right away.
      if (pricePaise) {
        const [names] = await tx
          .select({ client: clients.name, studio: studios.name })
          .from(clients)
          .innerJoin(studios, eq(studios.id, clients.studioId))
          .where(and(eq(clients.studioId, studioId), eq(clients.id, clientId)));
        const [saved] = await tx.insert(quotes).values({
          studioId,
          enquiryId,
          amountPaise: pricePaise,
          offeredTime: "",
          message: `Hi ${names!.client.split(/\s+/)[0]}, this is ${names!.studio}. You approved your design for ₹${(pricePaise / 100).toLocaleString("en-IN")}. Which day suits you?`,
        }).returning({ id: quotes.id });
        const details = offer?.details;
        if (details) {
          await saveQuoteDetails(tx, saved!.id, details.advancePaise ? { ...details, advancePaise: Math.min(details.advancePaise, pricePaise) } : details);
        }
      }
      if (status === "new") {
        await tx.insert(enquiryEvents).values({ studioId, enquiryId, fromStatus: status, toStatus: "quoted" });
      }
      await tx
        .update(enquiries)
        .set({ status: "quoted", followUpOn: indiaDay() }) // The artist's turn, today
        .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, enquiryId)));
      await automations.cancelPlanned(tx, studioId, enquiryId);
    }),
  );

  /* Signed on their own phone, before the tattoo. */
  router.post(
    "/consent",
    change(async (tx, place, req) => {
      if (!wasReady(db)) throw new HttpError(503, "The form isn’t ready yet. Please try again later.");
      const { answers, agreed, text, ...form } = parse(consentForm, req.body);
      const { status, clientId } = await lockRoom(tx, place);
      if (status !== "booked" && status !== "completed") throw new HttpError(409, "You can sign this when your tattoo is booked.");
      const { studioId, enquiryId } = place;
      const [about] = await tx
        .select({ studio: studios.name, idea: enquiries.idea, placement: enquiries.placement, size: enquiries.size })
        .from(enquiries)
        .innerJoin(studios, eq(studios.id, enquiries.studioId))
        .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, enquiryId)));
      const texts = await readTexts(tx, studioId, about!.studio);
      if (text !== texts.consent) throw new HttpError(409, "The text changed. Please read it again and then sign.");
      const [added] = await tx
        .insert(consents)
        .values({
          ...form,
          studioId,
          enquiryId,
          clientId,
          tattoo: `${about!.idea} (${about!.placement}, ${about!.size})`,
          answers: QUESTIONS.map((question, index) => ({ question, answer: answers[index]! })),
          text,
        })
        .onConflictDoNothing({ target: [consents.studioId, consents.enquiryId] })
        .returning({ id: consents.id });
      if (added) place.news = "consent";
    }),
  );

  router.post(
    "/review",
    change(async (tx, place, req) => {
      if (!wasReady(db)) throw new HttpError(503, "Reviews aren’t ready yet. Please try again later.");
      const form = parse(
        z.object({
          stars: z.number("Choose the stars.").int().min(1, "Choose the stars.").max(5),
          text: z.string().trim().max(1000, "Keep your review under 1000 characters."),
        }),
        req.body,
      );
      const { status, clientId } = await lockRoom(tx, place);
      if (status !== "completed") throw new HttpError(409, "You can write a review when your tattoo is done.");
      const { studioId, enquiryId } = place;
      const [client] = await tx.select({ name: clients.name }).from(clients).where(eq(clients.id, clientId));
      const [added] = await tx
        .insert(reviews)
        .values({ ...form, studioId, enquiryId, clientId, name: client!.name.trim().split(/\s+/)[0]!.slice(0, 30) })
        .onConflictDoNothing()
        .returning({ stars: reviews.stars });
      if (added) place.news = "review";
    }),
  );

  router.post(
    "/deposit/paid",
    change(async (tx, place, req) => {
      const { deposit: number, note } = parse(
        z.object({ deposit: postNumber, note: z.string().trim().max(40, "That number is too long.") }),
        req.body,
      );
      const { posts } = await lockRoom(tx, place);
      const now = await depositState(tx, place.studioId, place.enquiryId);
      if (now?.number !== number) throw new HttpError(409, "The deposit changed. Look at it again.");
      if (now.state !== "asked") return; // A second tap
      await addPost(tx, place, posts, { kind: "paid", about: number, text: note });
    }),
  );

  router.post(
    "/change",
    change(async (tx, place, req) => {
      const { design: number, text, moved } = parse(
        z.object({ design: postNumber, text: message, moved: placement.extend({ more: z.array(placement).max(MAX_MORE).optional() }).nullable() }),
        req.body,
      );
      if (!text && !moved) throw new HttpError(400, "Say what should change.");
      const { posts } = await lockRoom(tx, place);
      const design = await newestDesign(tx, place, number);
      await addPost(tx, place, posts, {
        kind: "change",
        text,
        about: number,
        design: moved && {
          ...design,
          ...moved,
          more: design.more?.map((one, at) => ({ ...one, ...moved.more?.[at] })),
        },
      });
    }),
  );
  return router;
}

const photoJson = express.json({ limit: "900kb" });

/* The artist's side. Runs after the login check. */
export function artistRoomRoutes(db: Database, automations: Automations, files: Files, alerts: Alerts) {
  const router = Router();
  router.use(
    "/:id",
    (req, res, next) => {
      const id = z.uuid().safeParse(req.params.id);
      if (!id.success) throw gone();
      res.locals.place = { side: "artist", studioId: req.session.studioId, enquiryId: id.data } satisfies Place;
      next();
    },
    photoJson,
    roomActions(db, automations, files, alerts, "artist"),
  );
  return router;
}

/* The pass only goes to this one room, and page scripts can't read it. */
const passOptions = (token: string, config: Config) =>
  ({
    httpOnly: true,
    secure: !config.isDev,
    sameSite: "lax",
    path: `/api/room/${token}`,
  }) as const;

export const givePass = (res: Response, token: string, config: Config) =>
  res.cookie("ink_room", roomPass(token, config.appSecret), {
    ...passOptions(token, config),
    maxAge: ROOM_PASS_MS,
  });

/* One line in the client's list of chats. Looking at it reads nothing. */
async function readSummary(tx: Database, place: Place) {
  const [summary] = await tx
    .select({
      studioName: studios.name,
      idea: sql<string>`left(${enquiries.idea}, 120)`,
      askedAt: enquiries.createdAt,
      posts: rooms.posts,
      clientRead: rooms.clientRead,
      profilePhotoId: photos.id,
    })
    .from(enquiries)
    .innerJoin(studios, eq(studios.id, enquiries.studioId))
    .leftJoin(rooms, and(eq(rooms.studioId, enquiries.studioId), eq(rooms.enquiryId, enquiries.id)))
    .leftJoin(photos, and(eq(photos.studioId, enquiries.studioId), eq(photos.kind, "profile")))
    .where(and(eq(enquiries.studioId, place.studioId), eq(enquiries.id, place.enquiryId)));
  if (!summary) throw gone();
  const { askedAt, posts, clientRead, ...rest } = summary;
  const [last] = await tx
    .select({
      author: roomPosts.author,
      kind: roomPosts.kind,
      text: sql<string>`left(${roomPosts.text}, 120)`,
      createdAt: roomPosts.createdAt,
    })
    .from(roomPosts)
    .where(and(inRoom(roomPosts, place), eq(roomPosts.number, posts ?? 0)));
  const [unread] = await tx
    .select({ total: count() })
    .from(roomPosts)
    .where(and(inRoom(roomPosts, place), eq(roomPosts.author, "artist"), gt(roomPosts.number, clientRead ?? 0)));
  return {
    ...rest,
    at: last?.createdAt ?? askedAt,
    unread: unread?.total ?? 0,
    last: last ? { author: last.author, kind: last.kind, text: last.text } : null,
  };
}

/* The client's side, behind a private link. */
export function clientRoomRoutes(db: Database, config: Config, automations: Automations, files: Files, alerts: Alerts) {
  const router = Router();

  router.use("/:token", (req, res, next) => {
    const { token } = req.params;
    const room = readRoomToken(token, config.appSecret);
    if (!room) throw gone();
    res.locals.place = { side: "client", ...room } satisfies Place;
    const pass = req.headers.cookie
      ?.split(/;\s*/)
      .find((part) => part.startsWith("ink_room="))
      ?.slice("ink_room=".length);
    res.locals.isOpen = isRoomPass(pass ?? "", token, config.appSecret);
    next();
  });
  // Per room and not per address: many phones in India share one address.
  router.use("/:token", limiter(900, 15, { keyGenerator: (req) => String(req.params.token) }));

  /* A link that was switched off, or that nobody used for long. */
  router.use("/:token", async (req, res, next) => {
    const place = res.locals.place as Place & { link: number };
    if (req.path !== "/close") await withStudio(db, place.studioId, (tx) => checkLink(tx, place));
    next();
  });

  /* A forwarded link alone is not enough: it also takes the client's number. */
  router.post("/:token/open", express.json({ limit: "1kb" }), async (req, res) => {
    const place = res.locals.place as Place;
    const { digits } = parse(
      z.object({ digits: z.string().regex(/^\d{4}$/, "Enter the last 4 digits.") }),
      req.body,
    );
    // The count must be saved, so errors come after the transaction.
    const result = await withStudio(db, place.studioId, async (tx) => {
      const [client] = await tx
        .select({ phone: clients.phone })
        .from(enquiries)
        .innerJoin(clients, eq(clients.id, enquiries.clientId))
        .where(and(eq(enquiries.studioId, place.studioId), eq(enquiries.id, place.enquiryId)));
      if (!client) return "gone";
      await tx.insert(rooms).values({ studioId: place.studioId, enquiryId: place.enquiryId }).onConflictDoNothing();
      const [room] = await tx
        .select({ wrongTries: rooms.wrongTries })
        .from(rooms)
        .where(inRoom(rooms, place))
        .for("update");
      if (room!.wrongTries >= MAX_TRIES) return "locked";
      const isRight = client.phone.endsWith(digits);
      await tx
        .update(rooms)
        .set({ wrongTries: isRight ? 0 : room!.wrongTries + 1 })
        .where(inRoom(rooms, place));
      return isRight ? "open" : room!.wrongTries + 1 >= MAX_TRIES ? "locked" : "wrong";
    });
    if (result === "gone") throw gone();
    if (result === "locked") {
      throw new HttpError(429, "Too many wrong tries. Ask your artist to unlock the room.");
    }
    if (result === "wrong") throw new HttpError(400, "Those aren’t the last 4 digits of the number in your request.");
    givePass(res, String(req.params.token), config);
    res.json({ ok: true });
  });

  /* For a borrowed phone: from now on it takes the 4 digits again. */
  router.post("/:token/close", (req, res) => {
    res.clearCookie("ink_room", passOptions(req.params.token, config));
    res.json({ ok: true });
  });

  router.use("/:token", async (req, res, next) => {
    if (res.locals.isOpen) return next();
    if (req.method !== "GET" || !["/", "/summary"].includes(req.path)) throw new HttpError(403, "Open the room first.");
    const { studioId } = res.locals.place as Place;
    const [studio] = await db.select({ studioName: studios.name }).from(studios).where(eq(studios.id, studioId));
    if (!studio) throw gone();
    res.json({ needsDigits: true, ...studio });
  });
  router.get("/:token/summary", async (_req, res) => {
    const place = res.locals.place as Place;
    res.json(await withStudio(db, place.studioId, (tx) => readSummary(tx, place)));
  });
  router.use("/:token", photoJson, roomActions(db, automations, files, alerts, "client"));
  router.use(() => {
    throw new HttpError(404, "Not found.");
  });
  return router;
}
