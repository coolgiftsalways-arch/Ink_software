import { sql, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

export type Database = PgDatabase<PgQueryResultHKT>;

/*
  The only way to reach a studio's data. It tells the database which studio
  is asking, for this one transaction. Without it, the database returns
  nothing from clients, enquiries, enquiry_events and audit_log.
*/
export function withStudio<T>(
  db: Database,
  studioId: string,
  work: (tx: Database) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.studio_id', ${studioId}, true)`);
    return work(tx);
  });
}

/* For the admin panel. The database then also shows payments, reviews and
   totals of all studios, but still no clients. */
export function asAdmin<T>(db: Database, work: (tx: Database) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.is_admin', 'yes', true)`);
    return work(tx);
  });
}

/* The new code can be live before "npm run db:setup" made the newest tables.
   Until then everything older keeps working, and what is new stays hidden. */
const hasTable = (name: string, ready = new WeakSet<Database>()) =>
  remember(sql`SELECT to_regclass(${`public.${name}`}) IS NOT NULL AS ready`, ready);
function remember(question: SQL, ready: WeakSet<Database>) {
  const asked = new WeakMap<Database, { at: number; answer: Promise<boolean> }>();
  async function ask(db: Database) {
    const { rows } = (await db.execute(question)) as unknown as { rows: { ready: boolean }[] };
    if (rows[0]?.ready) ready.add(db);
    return ready.has(db);
  }
  return async (db: Database): Promise<boolean> => {
    if (ready.has(db)) return true;
    const last = asked.get(db);
    // Two questions at the same moment get the same answer.
    if (last && Date.now() - last.at < 10_000) return last.answer;
    const answer = ask(db);
    asked.set(db, { at: Date.now(), answer });
    answer.catch(() => asked.delete(db)); // Ask again next time
    return answer;
  };
}
const ready = new WeakSet<Database>();
export const isReady = hasTable("reviews", ready);
export const hasPlans = hasTable("autopays"); // Everything about paying
export const hasSettings = hasTable("owner_settings");
export const hasEmail = hasTable("email_codes"); // An artist's email and codes sent to it
export const hasNotes = hasTable("calendar_notes");
export const hasBookingEnds = hasTable("booking_ends"); // Also the quote's details and new links for a room
// The column and the right to change it: some databases had only the column.
export const hasTheme = remember(sql`SELECT EXISTS (
  SELECT 1 FROM information_schema.column_privileges
  WHERE table_schema = 'public' AND table_name = 'studios' AND column_name = 'theme' AND privilege_type = 'UPDATE'
) AS ready`, new WeakSet());

// The last step of migrations 27 to 30: own pictures, awards and contact details.
export const hasAnswers = remember(sql`SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'enquiries' AND column_name = 'answers'
) AS ready`, new WeakSet());
export const hasExtras = remember(sql`SELECT EXISTS (
  SELECT 1 FROM pg_enum WHERE enumtypid = 'public.photo_kind'::regtype AND enumlabel = 'style'
) AS ready`, new WeakSet());

/* The same without asking, for use inside a transaction, where a second
   question could wait forever for a free connection. */
export const wasReady = (db: Database) => ready.has(db);

/* Postgres error code, for example 23505 when a value already exists. */
export function errorCode(error: unknown): string {
  const { code, cause } = error as { code?: string; cause?: { code?: string } };
  return cause?.code ?? code ?? "";
}
