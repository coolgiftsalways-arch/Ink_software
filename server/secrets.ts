import {
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";

/* ---------- Passwords ---------- */

const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, COST, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

/* Takes equally long when the account doesn't exist, so that stays private. */
export async function checkPassword(
  password: string,
  stored: string | undefined,
): Promise<boolean> {
  const [, salt = "", key = ""] = (stored ?? "").split("$");
  const expected = Buffer.from(key, "base64");
  const actual = await derive(
    password,
    salt ? Buffer.from(salt, "base64") : randomBytes(16),
  );
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/* ---------- Session tokens ---------- */

export const newToken = () => randomBytes(32).toString("base64url");

export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

/* ---------- Phone ticket: "this browser just proved this number" ---------- */

const TICKET_MS = 20 * 60_000;

const sign = (payload: string, secret: string) =>
  createHmac("sha256", secret).update(`phone-ticket:${payload}`).digest("base64url");

export function createTicket(phone: string, secret: string): string {
  const payload = `${phone}.${Date.now() + TICKET_MS}`;
  return `${payload}.${sign(payload, secret)}`;
}

/* The proven phone number, or "" when the ticket is fake or too old. */
export function readTicket(ticket: string, secret: string): string {
  const [phone = "", expires = "", signature = ""] = ticket.split(".");
  const expected = Buffer.from(sign(`${phone}.${expires}`, secret));
  const actual = Buffer.from(signature);
  const valid =
    expected.length === actual.length && timingSafeEqual(expected, actual);
  return valid && Number(expires) > Date.now() ? phone : "";
}
