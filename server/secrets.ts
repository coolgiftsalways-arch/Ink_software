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

/* ---------- The Design Room ---------- */

const signRoom = (purpose: string, payload: string | Buffer, secret: string) =>
  createHmac("sha256", secret).update(`${purpose}:`).update(payload).digest();

const same = (one: Buffer, other: Buffer) =>
  one.length === other.length && timingSafeEqual(one, other);

const uuidBytes = (id: string) => Buffer.from(id.replaceAll("-", ""), "hex");
const uuidText = (bytes: Buffer) =>
  bytes.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");

/* The end of a private link: which room it is, and proof that we made it. The
   first link of a room has no number, later ones say which one they are. */
export function roomToken(studioId: string, enquiryId: string, secret: string, link = 0): string {
  const number = Buffer.alloc(link ? 4 : 0);
  if (link) number.writeUInt32BE(link);
  const room = Buffer.concat([uuidBytes(studioId), uuidBytes(enquiryId), number]);
  return Buffer.concat([room, signRoom("room-link", room, secret).subarray(0, 16)]).toString("base64url");
}

export function readRoomToken(token: string, secret: string) {
  const bytes = Buffer.from(token, "base64url");
  const room = bytes.subarray(0, -16);
  if (
    (bytes.length !== 48 && bytes.length !== 52) ||
    bytes.toString("base64url") !== token ||
    !same(bytes.subarray(-16), signRoom("room-link", room, secret).subarray(0, 16))
  ) {
    return undefined;
  }
  return {
    studioId: uuidText(room.subarray(0, 16)),
    enquiryId: uuidText(room.subarray(16, 32)),
    link: room.length > 32 ? room.readUInt32BE(32) : 0,
  };
}

export const ROOM_PASS_MS = 90 * 86_400_000;

/* "This browser may open this room." Kept in a cookie. */
export function roomPass(token: string, secret: string): string {
  const expires = Date.now() + ROOM_PASS_MS;
  return `${expires}.${signRoom("room-pass", `${token}.${expires}`, secret).toString("base64url")}`;
}

export function isRoomPass(pass: string, token: string, secret: string): boolean {
  const [expires = "", signature = ""] = pass.split(".");
  const expected = signRoom("room-pass", `${token}.${expires}`, secret);
  return same(Buffer.from(signature, "base64url"), expected) && Number(expires) > Date.now();
}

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
