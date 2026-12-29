/*
  The Razorpay keys. The owner saves them in the admin panel, or sets them in
  the host's settings. The ones from the panel go first.
  The secret is encrypted with APP_SECRET, so the database alone is not enough
  to use it. It never goes back to a browser.
*/
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";

import { razorpayKeys } from "../database/schema.ts";
import type { Config } from "./config.ts";
import { asAdmin, hasPlans, type Database } from "./db.ts";

export type Keys = Config["razorpay"];

const derive = ({ appSecret }: Config, purpose: string) => createHmac("sha256", appSecret).update(`razorpay ${purpose}`).digest();
export const serverId = (config: Config) => derive(config, "server").toString("hex").slice(0, 16);

export function lock(config: Config, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derive(config, "box"), iv);
  const locked = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), locked]).toString("base64");
}

export function unlock(config: Config, box: string) {
  const bytes = Buffer.from(box, "base64");
  const decipher = createDecipheriv("aes-256-gcm", derive(config, "box"), bytes.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
}

export const modeOf = ({ keyId }: Keys) => (keyId.startsWith("rzp_live_") ? "live" : "test");

const KEEP_MS = 30_000; // Asked on every change an artist makes
const kept = new WeakMap<Database, { saved: Keys | undefined; at: number }>();

export async function savedKeys(db: Database, config: Config): Promise<Keys | undefined> {
  const last = kept.get(db);
  if (last && Date.now() - last.at < KEEP_MS) return last.saved;
  if (!(await hasPlans(db))) return undefined;
  const [row] = await asAdmin(db, (tx) => tx.select().from(razorpayKeys).where(eq(razorpayKeys.server, serverId(config))));
  const saved = row && { keyId: row.keyId, keySecret: unlock(config, row.secretBox) };
  kept.set(db, { saved, at: Date.now() });
  return saved;
}

/* Undefined: nobody can pay, so everything is free. */
export async function readKeys(db: Database, config: Config): Promise<Keys | undefined> {
  if (!(await hasPlans(db))) return undefined;
  const { razorpay } = config;
  return (await savedKeys(db, config)) ?? (razorpay.keyId && razorpay.keySecret ? razorpay : undefined);
}

/* Without keys: takes them away. */
export async function saveKeys(db: Database, config: Config, keys?: Keys) {
  const server = serverId(config);
  await asAdmin(db, async (tx) => {
    await tx.delete(razorpayKeys).where(eq(razorpayKeys.server, server));
    if (keys) await tx.insert(razorpayKeys).values({ server, keyId: keys.keyId, secretBox: lock(config, keys.keySecret) });
  });
  kept.delete(db);
}
