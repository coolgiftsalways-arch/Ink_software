import { sql } from "drizzle-orm";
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
function hasTable(name: string, ready = new WeakSet<Database>()) {
  const askedAt = new WeakMap<Database, number>();
  return async (db: Database): Promise<boolean> => {
    if (ready.has(db)) return true;
    if (Date.now() - (askedAt.get(db) ?? 0) < 10_000) return false;
    askedAt.set(db, Date.now());
    const { rows } = (await db.execute(
      sql`SELECT to_regclass(${`public.${name}`}) IS NOT NULL AS ready`,
    )) as unknown as { rows: { ready: boolean }[] };
    if (rows[0]?.ready) ready.add(db);
    return ready.has(db);
  };
}
const ready = new WeakSet<Database>();
export const isReady = hasTable("reviews", ready);
export const hasPlans = hasTable("autopays"); // Everything about paying

/* The same without asking, for use inside a transaction, where a second
   question could wait forever for a free connection. */
export const wasReady = (db: Database) => ready.has(db);

/* Postgres error code, for example 23505 when a value already exists. */
export function errorCode(error: unknown): string {
  const { code, cause } = error as { code?: string; cause?: { code?: string } };
  return cause?.code ?? code ?? "";
}
