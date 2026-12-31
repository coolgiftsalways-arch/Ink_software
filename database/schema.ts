import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid().primaryKey().defaultRandom();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const memberRole = pgEnum("member_role", ["owner", "artist", "desk"]);

export const enquiryStatus = pgEnum("enquiry_status", [
  "new",
  "quoted",
  "booked",
  "completed",
  "declined",
]);

/* What the app can send by itself. */
export const messageKind = pgEnum("message_kind", [
  "request_received",
  "artist_alert",
  "quote_follow_up",
  "booking_confirmed",
  "booking_reminder",
  "aftercare",
  "review_request",
]);

export const messageStatus = pgEnum("message_status", [
  "scheduled",
  "sending",
  "sent",
  "skipped",
  "failed",
  "cancelled",
]);

export const photoKind = pgEnum("photo_kind", ["work", "profile", "hero", "contact", "logo", "style"]);

const bytes = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/* ---------- Accounts ---------- */

export const studios = pgTable("studios", {
  id: id(),
  name: text().notNull(),
  city: text().notNull(),
  address: text().notNull().default(""), // Sent to clients with a booking
  slug: text().notNull().unique(), // The booking link: /book/<slug>
  upiId: text("upi_id").notNull().default(""), // Where deposits go
  depositPaise: integer("deposit_paise").notNull().default(0), // Asked by itself after a yes. 0: by hand
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: id(),
  phone: text().notNull().unique(), // 91XXXXXXXXXX. Not always proven: see server/email-codes.ts
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
});

export const studioMembers = pgTable(
  "studio_members",
  {
    studioId: uuid("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: memberRole().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.studioId, table.userId] }),
    index().on(table.userId),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    tokenHash: text("token_hash").notNull().unique(), // Never the token itself
    userId: uuid("user_id").notNull(),
    studioId: uuid("studio_id").notNull(),
    device: text().notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.userId),
    // Removing someone from a studio also ends their sessions there.
    foreignKey({
      columns: [table.studioId, table.userId],
      foreignColumns: [studioMembers.studioId, studioMembers.userId],
    }).onDelete("cascade"),
  ],
);

/* ---------- A studio's own data ----------
   Every table here has studio_id and a row-level security policy.
   Links between them include studio_id, so a record can never point at
   another studio's record. */

export const clients = pgTable(
  "clients",
  {
    id: id(),
    studioId: uuid("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
    name: text().notNull(),
    phone: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique().on(table.studioId, table.id),
    unique().on(table.studioId, table.phone),
  ],
);

export const enquiries = pgTable(
  "enquiries",
  {
    id: id(),
    studioId: uuid("studio_id").notNull(),
    clientId: uuid("client_id").notNull(),
    status: enquiryStatus().notNull().default("new"),
    source: text().notNull(),
    idea: text().notNull(),
    placement: text().notNull(),
    size: text().notNull(),
    budget: text().notNull(),
    preferredDate: date("preferred_date"),
    adultConfirmed: boolean("adult_confirmed").notNull(),
    // "I want something like this": a photo from the artist's page. It can
    // be gone later, so this is only a hint.
    photoId: uuid("photo_id"),
    // The day this comes back to the artist, while a quote is unanswered.
    followUpOn: date("follow_up_on"),
    createdAt: createdAt(),
  },
  (table) => [
    unique().on(table.studioId, table.id),
    index().on(table.studioId, table.status, table.createdAt),
    index().on(table.studioId, table.createdAt),
    foreignKey({
      columns: [table.studioId, table.clientId],
      foreignColumns: [clients.studioId, clients.id],
    }).onDelete("cascade"),
  ],
);

/* Every price the artist sent. A new price is a new row. */
export const quotes = pgTable(
  "quotes",
  {
    id: id(),
    studioId: uuid("studio_id").notNull(),
    enquiryId: uuid("enquiry_id").notNull(),
    userId: uuid("user_id").references(() => users.id),
    amountPaise: integer("amount_paise").notNull(),
    offeredDate: date("offered_date"),
    offeredTime: text("offered_time").notNull(),
    message: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.studioId, table.enquiryId, table.createdAt),
    check("quotes_amount_positive", sql`${table.amountPaise} > 0`),
    foreignKey({
      columns: [table.studioId, table.enquiryId],
      foreignColumns: [enquiries.studioId, enquiries.id],
    }).onDelete("cascade"),
  ],
);

/* The date of a booked tattoo. A new start time is a new row with a new id,
   so messages about the old time can be recognised. */
export const appointments = pgTable(
  "appointments",
  {
    id: id(),
    studioId: uuid("studio_id").notNull(),
    enquiryId: uuid("enquiry_id").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique().on(table.studioId, table.enquiryId),
    index().on(table.studioId, table.startsAt),
    check("appointments_end_after_start", sql`${table.endsAt} > ${table.startsAt}`),
    foreignKey({
      columns: [table.studioId, table.enquiryId],
      foreignColumns: [enquiries.studioId, enquiries.id],
    }).onDelete("cascade"),
  ],
);

/* Bookings that did not happen, and why. Rows are never changed. */
export const bookingEnds = pgTable(
  "booking_ends",
  {
    id: id(),
    studioId: uuid("studio_id").notNull(),
    enquiryId: uuid("enquiry_id").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }), // When it would have been
    kind: text({ enum: ["client_cancelled", "artist_cancelled", "no_show"] }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.studioId, table.enquiryId),
    foreignKey({
      columns: [table.studioId, table.enquiryId],
      foreignColumns: [enquiries.studioId, enquiries.id],
    }).onDelete("cascade"),
  ],
);

/* Automatic messages: planned, sent, or not sent and why. */
export const messages = pgTable(
  "messages",
  {
    id: id(),
    studioId: uuid("studio_id").notNull(),
    enquiryId: uuid("enquiry_id").notNull(),
    kind: messageKind().notNull(),
    // One message per key, so nothing can be planned twice.
    onceKey: text("once_key").notNull(),
    values: jsonb().$type<string[]>().notNull(),
    body: text().notNull(),
    status: messageStatus().notNull().default("scheduled"),
    reason: text().notNull().default(""),
    sendAt: timestamp("send_at", { withTimezone: true }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    unique().on(table.studioId, table.onceKey),
    index().on(table.studioId, table.enquiryId),
    index().on(table.studioId, table.createdAt),
    foreignKey({
      columns: [table.studioId, table.enquiryId],
      foreignColumns: [enquiries.studioId, enquiries.id],
    }).onDelete("cascade"),
  ],
);

/* A missing row means the message is on. */
export const automationSettings = pgTable(
  "automation_settings",
  {
    studioId: uuid("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
    kind: messageKind().notNull(),
    enabled: boolean().notNull(),
  },
  (table) => [primaryKey({ columns: [table.studioId, table.kind] })],
);

/* Numbers that replied STOP. All studios send from one WhatsApp number, so
   this counts for all of them. The app can only ask about one number. */
export const messageStops = pgTable("message_stops", {
  phone: text().primaryKey(),
  createdAt: createdAt(),
});

/* What happened to an enquiry, in order. Rows are never changed. */
export const enquiryEvents = pgTable(
  "enquiry_events",
  {
    id: id(),
    studioId: uuid("studio_id").notNull(),
    enquiryId: uuid("enquiry_id").notNull(),
    userId: uuid("user_id").references(() => users.id), // Empty: the client
    fromStatus: enquiryStatus("from_status"),
    toStatus: enquiryStatus("to_status").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.studioId, table.enquiryId),
    foreignKey({
      columns: [table.studioId, table.enquiryId],
      foreignColumns: [enquiries.studioId, enquiries.id],
    }).onDelete("cascade"),
  ],
);

/* Who did what in the account. Rows are never changed. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    studioId: uuid("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id),
    action: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.studioId, table.createdAt)],
);

/* ---------- The artist's public page ---------- */

/* Everything here is public, except the address while showAddress is off. */
export const portfolios = pgTable("portfolios", {
  studioId: uuid("studio_id")
    .primaryKey()
    .references(() => studios.id, { onDelete: "cascade" }),
  bio: text().notNull().default(""),
  startedYear: integer("started_year"),
  styles: jsonb().$type<string[]>().notNull().default([]),
  startingPricePaise: integer("starting_price_paise"),
  instagram: text().notNull().default(""), // Only the name, without @
  hours: text().notNull().default(""),
  showAddress: boolean("show_address").notNull().default(false),
  // The artist's own questions and answers for the chat on their page
  questions: jsonb().$type<{ question: string; answer: string }[]>().notNull().default([]),
});

export const photos = pgTable(
  "photos",
  {
    id: id(),
    studioId: uuid("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
    kind: photoKind().notNull(),
    title: text().notNull(),
    style: text().notNull(),
    width: integer().notNull(),
    height: integer().notNull(),
    position: integer().notNull(), // Lowest first
    createdAt: createdAt(),
  },
  (table) => [
    unique().on(table.studioId, table.id),
    index().on(table.studioId, table.kind, table.position),
  ],
);

/* The pictures themselves, apart from their details, so lists stay fast. */
export const photoFiles = pgTable(
  "photo_files",
  {
    studioId: uuid("studio_id").notNull(),
    photoId: uuid("photo_id").notNull(),
    size: text({ enum: ["small", "large"] }).notNull(),
    data: bytes().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.photoId, table.size] }),
    foreignKey({
      columns: [table.studioId, table.photoId],
      foreignColumns: [photos.studioId, photos.id],
    }).onDelete("cascade"),
  ],
);

/* ---------- The Design Room ----------
   A private place for one client and their artist, next to one enquiry. */

export const rooms = pgTable(
  "rooms",
  {
    studioId: uuid("studio_id").notNull(),
    enquiryId: uuid("enquiry_id").notNull(),
    posts: integer().notNull().default(0), // Also the number of the newest post
    artistRead: integer("artist_read").notNull().default(0), // The last post they saw
    clientRead: integer("client_read").notNull().default(0),
    wrongTries: integer("wrong_tries").notNull().default(0), // At the 4 digits
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.studioId, table.enquiryId] }),
    foreignKey({
      columns: [table.studioId, table.enquiryId],
      foreignColumns: [enquiries.studioId, enquiries.id],
    }).onDelete("cascade"),
  ],
);

/* Where a design lies on a photo. Everything is a share of the photo's size,
   so it looks the same on every screen. */
export interface Placement {
  x: number; // The middle of the design
  y: number;
  width: number;
  angle: number; // In degrees
}

export interface RoomLayer extends Placement {
  photoId: string;
  // How the artist tattoos it. Older designs have none of this.
  curve?: number; // How far it bends around the arm, 0 is flat
  strength?: number;
  isFlipped?: boolean;
  ink?: string; // A name, or a colour like #c2185b
  fill?: string;
  line?: string;
  shade?: string;
}
export interface RoomDesign extends RoomLayer {
  more?: RoomLayer[]; // Other designs and texts on the same photo
  style?: string;
  needles?: string;
  sessions?: number | null;
  hours?: number | null;
  bodyId: string | null; // Empty: the design by itself
  size: string;
  pricePaise: number | null;
}

/* What was said, shown and agreed, in order. Rows are never changed. */
export const roomPosts = pgTable(
  "room_posts",
  {
    studioId: uuid("studio_id").notNull(),
    enquiryId: uuid("enquiry_id").notNull(),
    number: integer().notNull(),
    author: text({ enum: ["artist", "client"] }).notNull(),
    // The last six are about the deposit: asked, "I've paid", what the
    // artist answered, and sent back. The last four are about the booking: the
    // client asks for a new date (server/wish.ts), the artist keeps the old one
    // or books the new one, the client cancels.
    kind: text({
      enum: ["text", "photo", "design", "approved", "change", "deposit", "paid", "received", "missing", "waived", "refunded", "move", "kept", "moved", "cancelled"],
    }).notNull(),
    text: text().notNull().default(""),
    photoId: uuid("photo_id"), // Can be deleted later
    design: jsonb().$type<RoomDesign>(),
    about: integer(), // The design or deposit that this answers
    amountPaise: integer("amount_paise"), // Of a deposit
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.studioId, table.enquiryId, table.number] }),
    foreignKey({
      columns: [table.studioId, table.enquiryId],
      foreignColumns: [rooms.studioId, rooms.enquiryId],
    }).onDelete("cascade"),
  ],
);

/* Private pictures. "body" is where the tattoo goes. */
export const roomPhotos = pgTable(
  "room_photos",
  {
    id: id(),
    studioId: uuid("studio_id").notNull(),
    enquiryId: uuid("enquiry_id").notNull(),
    author: text({ enum: ["artist", "client"] }).notNull(),
    kind: text({ enum: ["body", "design", "other"] }).notNull(),
    width: integer().notNull(),
    height: integer().notNull(),
    data: bytes().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.studioId, table.enquiryId),
    foreignKey({
      columns: [table.studioId, table.enquiryId],
      foreignColumns: [rooms.studioId, rooms.enquiryId],
    }).onDelete("cascade"),
  ],
);

/* Questions the AI answered for each artist on one day, to limit the cost. */
export const aiUsage = pgTable(
  "ai_usage",
  {
    studioId: uuid("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
    day: date({ mode: "string" }).notNull(),
    questions: integer().notNull(),
  },
  (table) => [primaryKey({ columns: [table.studioId, table.day] })],
);

/* ---------- The plan, alerts, consent forms and reviews ----------
   Newer than the rest. server/ready.ts says whether they exist yet. */

/* What the artist may use, and until when. No client data, so the login and
   the public pages can read it. */
export const studioPlans = pgTable("studio_plans", {
  studioId: uuid("studio_id")
    .primaryKey()
    .references(() => studios.id, { onDelete: "cascade" }),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }).notNull(),
  paidUntil: timestamp("paid_until", { withTimezone: true }),
  blockedAt: timestamp("blocked_at", { withTimezone: true }),
});

/* One row for each time an artist started to pay. */
export const payments = pgTable(
  "payments",
  {
    id: id(),
    studioId: uuid("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
    orderId: text("order_id").notNull().unique(), // Razorpay's payment link, or an order
    paymentId: text("payment_id").unique(),
    amountPaise: integer("amount_paise").notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }), // Empty: not finished
    createdAt: createdAt(),
    plan: text("plan").$type<"month" | "year">().notNull().default("month"),
    receiptNo: integer("receipt_no").unique(), // Counts up, from the first payment
  },
  (table) => [index().on(table.studioId, table.createdAt)],
);

/* Automatic payment: a subscription at Razorpay. */
export const autopays = pgTable(
  "autopays",
  {
    subscriptionId: text("subscription_id").primaryKey(), // Razorpay's
    studioId: uuid("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
    mode: text("mode").$type<"test" | "live">().notNull(),
    razorpayPlanId: text("razorpay_plan_id").notNull(),
    plan: text("plan").$type<"month" | "year">().notNull(),
    amountPaise: integer("amount_paise").notNull(),
    status: text("status").notNull().default("created"), // Razorpay's word for it
    nextChargeAt: timestamp("next_charge_at", { withTimezone: true }),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.studioId)],
);

/* Which reminders an artist got, so each one goes out once. */
export const planReminders = pgTable(
  "plan_reminders",
  {
    studioId: uuid("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    until: timestamp("until", { withTimezone: true }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.studioId, table.kind, table.until] })],
);

/* Artists who don't want to be on the "Find an artist" page. */
export const unlistedStudios = pgTable("unlisted_studios", {
  studioId: uuid("studio_id")
    .primaryKey()
    .references(() => studios.id, { onDelete: "cascade" }),
});

/* What an artist writes on a day of their own calendar. */
export const calendarNotes = pgTable(
  "calendar_notes",
  {
    id: id(),
    studioId: uuid("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    time: text("time").notNull().default(""), // Such as 16:30. Empty: the whole day
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.studioId, table.day)],
);

/* The owner's Razorpay keys, saved in the admin panel. One row for each
   APP_SECRET, so test keys on a laptop never reach the live site. */
export const razorpayKeys = pgTable("razorpay_keys", {
  server: text("server").primaryKey(),
  keyId: text("key_id").notNull(),
  secretBox: text("secret_box").notNull(), // Encrypted
  savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
});

/* What the owner changed in the admin panel. server/settings.ts says how. */
export const ownerSettings = pgTable(
  "owner_settings",
  {
    server: text("server").notNull(),
    name: text("name").notNull(),
    value: text("value").notNull(), // JSON. Encrypted if the name starts with "key-"
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.server, table.name] })],
);

/* Browsers and phones that get an alert. Logging out there ends it. */
export const alertDevices = pgTable("alert_devices", {
  id: id(),
  studioId: uuid("studio_id").notNull(),
  sessionId: uuid("session_id")
    .notNull()
    .unique()
    .references(() => sessions.id, { onDelete: "cascade" }),
  kind: text({ enum: ["web", "app"] }).notNull(),
  address: text().notNull().unique(), // The browser's address, or the app's token
  keys: jsonb().$type<{ p256dh: string; auth: string }>(),
  createdAt: createdAt(),
}, (table) => [index().on(table.studioId)]);

/* The artist's own texts. Empty: the standard text. */
export const studioTexts = pgTable("studio_texts", {
  studioId: uuid("studio_id")
    .primaryKey()
    .references(() => studios.id, { onDelete: "cascade" }),
  consent: text().notNull().default(""),
  aftercare: text().notNull().default(""),
});

/* Signed consent, with the exact text that was signed. Rows are never changed.
   They stay when the enquiry is deleted, and go with the client. */
export const consents = pgTable(
  "consents",
  {
    id: id(),
    studioId: uuid("studio_id").notNull(),
    clientId: uuid("client_id").notNull(),
    enquiryId: uuid("enquiry_id").notNull(),
    tattoo: text().notNull(), // What it was for
    legalName: text("legal_name").notNull(),
    birthDate: date("birth_date", { mode: "string" }).notNull(),
    emergency: text().notNull(),
    answers: jsonb().$type<{ question: string; answer: boolean }[]>().notNull(),
    notes: text().notNull(),
    text: text().notNull(),
    signature: text().notNull(), // The drawn line, as an SVG path
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.studioId, table.clientId),
    unique().on(table.studioId, table.enquiryId),
    foreignKey({
      columns: [table.studioId, table.clientId],
      foreignColumns: [clients.studioId, clients.id],
    }).onDelete("cascade"),
  ],
);

/* Only clients whose tattoo is done can write one, once. */
export const reviews = pgTable(
  "reviews",
  {
    studioId: uuid("studio_id").notNull(),
    clientId: uuid("client_id").notNull(), // Stays when the enquiry is deleted
    enquiryId: uuid("enquiry_id").notNull(),
    name: text().notNull(), // First name only, because this is public
    stars: integer().notNull(),
    text: text().notNull(),
    reply: text().notNull().default(""),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }), // Only an admin can
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.studioId, table.enquiryId] }),
    check("reviews_stars", sql`${table.stars} BETWEEN 1 AND 5`),
    foreignKey({
      columns: [table.studioId, table.clientId],
      foreignColumns: [clients.studioId, clients.id],
    }).onDelete("cascade"),
  ],
);
