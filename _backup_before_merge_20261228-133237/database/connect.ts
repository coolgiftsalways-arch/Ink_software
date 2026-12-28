import fs from "node:fs";
import pg from "pg";

const CERTIFICATE = "database/supabase-ca.crt";

/* Checks that a remote database really is ours before sending a password. */
export function createPool(connectionString: string, max = 10): pg.Pool {
  const url = new URL(connectionString);
  if (["localhost", "127.0.0.1"].includes(url.hostname)) {
    return new pg.Pool({ connectionString, max });
  }
  if (!fs.existsSync(CERTIFICATE)) {
    throw new Error(
      `Missing ${CERTIFICATE}. Download it from Supabase (Database settings > SSL Configuration) and save it there.`,
    );
  }
  url.searchParams.delete("sslmode"); // It would replace the setting below.
  return new pg.Pool({
    connectionString: url.toString(),
    ssl: { ca: fs.readFileSync(CERTIFICATE, "utf8") },
    max,
  });
}
