/*
  Codes by email, for a new account, a forgotten password or a new address.

  A code proves the email address, never the mobile number. So a ticket for a
  new account can't change the password of an account that already exists.
*/
import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";

import { users } from "../database/schema.ts";
import type { Config } from "./config.ts";
import type { Database } from "./db.ts";
import { HttpError } from "./http.ts";
import { hasMail, mailProblem, type SendMail } from "./mail.ts";
import { TEST_CODE } from "./otp.ts";

export type Purpose = "signup" | "reset" | "change";
interface CodeRow { phone: string; email: string; code_hash: string }

const MINUTES = 10;
const MAX_TRIES = 5;

/* Read as JSON, because these columns come with "npm run db:setup". */
export const userEmail = sql<string | null>`to_jsonb(${users}) ->> 'email'`;
export const isPhoneTrusted = sql<boolean>`coalesce((to_jsonb(${users}) ->> 'phone_proven')::boolean, true)`;

function sameText(one: string, other: string) {
  const [a, b] = [Buffer.from(one), Buffer.from(other)];
  return a.length === b.length && timingSafeEqual(a, b);
}

const showPhone = (phone: string) => phone.replace(/^91(\d{5})(\d{5})$/, "+91 $1 $2");

const REASON: Record<Purpose, string> = {
  signup: "Use this code to create your artist account.",
  reset: "Use this code to choose a new password.",
  change: "Use this code to add this email to your account.",
};

/* Opens the page with the code filled in. The code stands behind the #, so it
   never reaches a server log. The person still has to tap Continue there: some
   mail programs open every link by themselves. */
const PAGES: Partial<Record<Purpose, string>> = { signup: "/signup", reset: "/reset-password" };
export const codeLink = (siteUrl: string, purpose: Purpose, id: string, code: string) =>
  PAGES[purpose] && `${siteUrl}${PAGES[purpose]}#id=${id}&code=${code}`;

export function codeMail(code: string, purpose: Purpose, phone: string, link?: string) {
  const login = `The account’s mobile number: ${showPhone(phone)}`;
  const end = `It works for ${MINUTES} minutes. Never share it. If you didn’t ask for it, you can ignore this email.`;
  return {
    subject: `${code} is your Ink Convention code`,
    text: `${REASON[purpose]}\n\n${code}\n\n${link ? `Or open this link, and the code is filled in for you:\n${link}\n\n` : ""}${login}\n\n${end}`,
    html: `<div style="background:#f4f0e8;padding:32px 16px;font-family:Arial,sans-serif;color:#12161c">
<div style="max-width:440px;margin:0 auto;background:#fff;border-radius:14px;padding:30px">
<p style="margin:0 0 20px;font-size:14px;font-weight:bold;letter-spacing:2px">INK CONVENTION</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.5">${REASON[purpose]}</p>
<p style="margin:0 0 18px;padding:16px;background:#f4f0e8;border-radius:10px;text-align:center;font-size:32px;font-weight:bold;letter-spacing:8px">${code}</p>
${link ? `<p style="margin:0 0 20px;text-align:center"><a href="${link.replaceAll("&", "&amp;")}" style="display:block;padding:15px;background:#12161c;border-radius:10px;color:#fff;font-size:16px;font-weight:bold;text-decoration:none">Open with the code filled in</a></p>
` : ""}<p style="margin:0 0 12px;font-size:14px;line-height:1.5">${login}</p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#5b5e65">${end}</p>
</div></div>`,
  };
}

export function createEmailCodes(db: Database, config: Config, sendMail: SendMail) {
  const hash = (id: string, code: string) =>
    createHmac("sha256", config.appSecret).update(`email-code:${id}:${code}`).digest("base64url");

  // "npm run dev" without a mailbox. With one it sends real emails.
  const isTest = () => config.isDev && !hasMail(config);

  async function create(purpose: Purpose, phone: string, email: string, isWaiting: boolean): Promise<string> {
    const id = randomUUID();
    const code = isTest() ? TEST_CODE : String(randomInt(1_000_000)).padStart(6, "0");
    await db.execute(sql`DELETE FROM email_codes WHERE expires_at < now()`);
    await db.execute(sql`INSERT INTO email_codes (id, purpose, phone, email, code_hash, expires_at)
      VALUES (${id}, ${purpose}, ${phone}, ${email}, ${email ? hash(id, code) : ""}, now() + make_interval(mins => ${MINUTES}))`);
    if (!isTest() && email) {
      const sending = sendMail(config.mail, { to: email, ...codeMail(code, purpose, phone, codeLink(config.siteUrl, purpose, id, code)) });
      if (isWaiting) await sending;
      else sending.catch((error: Error) => console.error("Mail:", mailProblem(error)));
    }
    return id;
  }

  return {
    isTest,
    send: (purpose: Purpose, phone: string, email: string) => create(purpose, phone, email, true),
    /* For a forgotten password. It takes as long with an account as without
       one: the email goes out afterwards. */
    save: (purpose: Purpose, phone: string, email: string) => create(purpose, phone, email, false),

    /* Every try counts, also a right one. A code works once. */
    async check(id: string, code: string, purposes: Purpose[]) {
      const wrong = new HttpError(400, "That code is wrong or too old. Check it, or ask for a new one.");
      const { rows } = (await db.execute(sql`UPDATE email_codes SET tries = tries + 1
        WHERE id = ${id} AND expires_at > now() AND tries < ${MAX_TRIES}
        RETURNING purpose, phone, email, code_hash`)) as unknown as { rows: (CodeRow & { purpose: Purpose })[] };
      const row = rows[0];
      if (!row || !purposes.includes(row.purpose) || !sameText(row.code_hash, hash(id, code))) throw wrong;
      const used = (await db.execute(sql`DELETE FROM email_codes WHERE id = ${id} RETURNING id`)) as unknown as { rows: unknown[] };
      if (!used.rows.length) throw wrong;
      return { purpose: row.purpose, phone: row.phone, email: row.email };
    },
  };
}

/* ---------- Ticket: "this browser just proved this email" ---------- */

const TICKET_MS = 20 * 60_000;
interface Ticket { purpose: Purpose; phone: string; email: string; expires: number }

const sign = (payload: string, secret: string) =>
  createHmac("sha256", secret).update(`email-ticket:${payload}`).digest("base64url");

export function createEmailTicket(proven: Omit<Ticket, "expires">, secret: string): string {
  const payload = Buffer.from(JSON.stringify({ ...proven, expires: Date.now() + TICKET_MS })).toString("base64url");
  return `email.${payload}.${sign(payload, secret)}`;
}

/* Undefined when the ticket is fake, too old or meant for something else. */
export function readEmailTicket(ticket: string, purpose: Purpose, secret: string): Ticket | undefined {
  const [kind, payload = "", signature = ""] = ticket.split(".");
  if (kind !== "email" || !sameText(signature, sign(payload, secret))) return undefined;
  const read = JSON.parse(Buffer.from(payload, "base64url").toString()) as Ticket;
  return read.purpose === purpose && read.expires > Date.now() ? read : undefined;
}
