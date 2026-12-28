/*
  The job queue. Jobs are rows in our own database (schema "pgboss"), so they
  survive a restart, and a job is saved together with the enquiry it is for.
*/
import { sql } from "drizzle-orm";
import type { Pool } from "pg";
import { fromDrizzle, PgBoss, type JobWithMetadata } from "pg-boss";

import type { Database } from "./db.ts";

const MESSAGES = "messages";
const RETRIES = 4;

/* Only ids: no client details in the queue. */
export interface MessageJob {
  studioId: string;
  messageId: string;
}

export type Schedule = (tx: Database, job: MessageJob, at: Date) => Promise<void>;

function createBoss(pool: Pool, isSetup: boolean) {
  const boss = new PgBoss({
    db: { executeSql: (text, values) => pool.query(text, values) },
    // Only "npm run db:setup" may create or change the queue's tables.
    migrate: isSetup,
    createSchema: isSetup,
    supervise: !isSetup,
    schedule: false,
    reindex: false,
  });
  boss.on("error", (error) => console.error("Queue:", error.message));
  return boss;
}

export async function setUpQueue(admin: Pool) {
  const boss = createBoss(admin, true);
  await boss.start();
  const options = {
    retryLimit: RETRIES,
    retryDelay: 60,
    retryBackoff: true,
    expireInSeconds: 120,
  };
  if (await boss.getQueue(MESSAGES)) await boss.updateQueue(MESSAGES, options);
  else await boss.createQueue(MESSAGES, options);
  await boss.stop({ graceful: false });

  await admin.query(`
    GRANT USAGE ON SCHEMA pgboss TO ink_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pgboss TO ink_app;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA pgboss TO ink_app;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pgboss TO ink_app;
  `);
}

export async function startQueue(pool: Pool) {
  const boss = createBoss(pool, false);
  await boss.start();

  const schedule: Schedule = async (tx, job, at) => {
    const id = await boss.send(MESSAGES, job, {
      startAfter: at,
      db: fromDrizzle(tx as unknown as Parameters<typeof fromDrizzle>[0], sql),
    });
    if (!id) throw new Error("The job was not saved.");
  };

  return {
    schedule,
    work: (send: (job: MessageJob, isLastTry: boolean) => Promise<void>) =>
      boss.work(
        MESSAGES,
        { includeMetadata: true, pollingIntervalSeconds: 5 },
        async ([job]: JobWithMetadata<MessageJob>[]) => {
          if (job) await send(job.data, job.retryCount >= job.retryLimit);
        },
      ),
    stop: () => boss.stop({ timeout: 25_000 }),
  };
}
