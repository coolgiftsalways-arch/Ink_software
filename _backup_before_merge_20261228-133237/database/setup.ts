/*
  npm run db:setup
  Creates or updates the tables, and the limited user the app logs in as.
  Safe to run again: it only applies what is new.
*/
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

import { setUpQueue } from "../server/queue.ts";
import { createPool } from "./connect.ts";

const ENV_FILE = ".env";

function saveToEnv(name: string, value: string) {
  const line = `${name}=${value}`;
  const old = fs.readFileSync(ENV_FILE, "utf8");
  const pattern = new RegExp(`^${name}=.*$`, "m");
  fs.writeFileSync(
    ENV_FILE,
    pattern.test(old)
      ? old.replace(pattern, () => line)
      : `${old.trimEnd()}\n${line}\n`,
  );
}

/* The delete button and the Design Room were made at the same time. A database
   that got the first one alone would skip the older Design Room tables, so
   it forgets that step and gets both in order. Doing it twice is harmless. */
async function fixOrder(pool: ReturnType<typeof createPool>) {
  const { rows } = await pool.query("SELECT to_regclass('drizzle.__drizzle_migrations') AS steps");
  if (!rows[0].steps) return;
  await pool.query(
    `DELETE FROM drizzle.__drizzle_migrations
     WHERE created_at = 1798116000000 AND to_regclass('public.rooms') IS NULL`,
  );
}

/* A new user can take a few seconds to work through Supabase's pooler. */
async function checkAppLogin() {
  const url = /^DATABASE_URL=(.+)$/m.exec(fs.readFileSync(ENV_FILE, "utf8"))?.[1];
  for (let attempt = 1; ; attempt += 1) {
    const pool = createPool(url!.trim(), 1);
    try {
      await pool.query("SELECT count(*) FROM studios");
      console.log("✅ The app can log in to the database");
      return;
    } catch (error) {
      if (attempt === 5) {
        throw new Error(
          `The limited user can't log in (${(error as Error).message}). Empty DATABASE_URL in .env and run this again.`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    } finally {
      await pool.end();
    }
  }
}

async function setup() {
  if (!fs.existsSync(ENV_FILE)) {
    throw new Error("Copy .env.example to .env first, then fill in DATABASE_ADMIN_URL.");
  }
  process.loadEnvFile(ENV_FILE);
  const adminUrl = process.env.DATABASE_ADMIN_URL?.trim();
  if (!adminUrl) throw new Error("DATABASE_ADMIN_URL is empty in .env.");
  if (/YOUR.PASSWORD/i.test(adminUrl)) {
    throw new Error("Replace [YOUR-PASSWORD] in DATABASE_ADMIN_URL with your database password.");
  }
  if (!URL.canParse(adminUrl)) {
    throw new Error("DATABASE_ADMIN_URL is not a valid address. Copy it again from Supabase.");
  }

  const pool = createPool(adminUrl, 2);
  try {
    const { rowCount } = await pool.query(
      "SELECT 1 FROM pg_roles WHERE rolname = 'ink_app'",
    );
    if (!rowCount || !process.env.DATABASE_URL?.trim()) {
      const password = randomBytes(24).toString("hex");
      // Commands like this cannot take $1 values. The password is only hex.
      await pool.query(
        `${rowCount ? "ALTER" : "CREATE"} ROLE ink_app LOGIN PASSWORD '${password}'`,
      );
      // Supabase's pooler needs the project name in the user: ink_app.<project>
      const url = new URL(adminUrl);
      url.username = url.username.replace(/^[^.]+/, "ink_app");
      url.password = password;
      saveToEnv("DATABASE_URL", url.toString());
      console.log("✅ Limited database user ready. DATABASE_URL saved in .env");
    }
    await fixOrder(pool);
    await migrate(drizzle(pool), { migrationsFolder: "database/migrations" });
    await setUpQueue(pool);
    console.log("✅ Tables are up to date");
  } finally {
    await pool.end();
  }

  await checkAppLogin();

  if (!process.env.APP_SECRET?.trim()) {
    saveToEnv("APP_SECRET", randomBytes(32).toString("hex"));
    console.log("✅ APP_SECRET saved in .env");
  }
  console.log("\nNext: npm run dev");
}

setup().catch((error) => {
  console.error("❌ Setup failed:", error.cause?.message || error.message);
  process.exit(1);
});
