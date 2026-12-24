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

/* Postgres error code, for example 23505 when a value already exists. */
export function errorCode(error: unknown): string {
  const { code, cause } = error as { code?: string; cause?: { code?: string } };
  return cause?.code ?? code ?? "";
}
