import {
  boolean,
  date,
  foreignKey,
  index,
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

/* ---------- Accounts ---------- */

export const studios = pgTable("studios", {
  id: id(),
  name: text().notNull(),
  city: text().notNull(),
  slug: text().notNull().unique(), // The booking link: /book/<slug>
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: id(),
  phone: text().notNull().unique(), // 91XXXXXXXXXX, proven by OTP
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
