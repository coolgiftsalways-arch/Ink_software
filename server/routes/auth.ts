import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, ne, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import {
  auditLog,
  sessions,
  studioMembers,
  studioPlans,
  studios,
  users,
} from "../../database/schema.ts";
import { hasOtp, type Config } from "../config.ts";
import { errorCode, hasEmail, isReady, withStudio, type Database } from "../db.ts";
import { createEmailCodes, createEmailTicket, readEmailTicket, userEmail } from "../email-codes.ts";
import { HttpError, limiter, parse } from "../http.ts";
import { hasMail, mailProblem, type SendMail } from "../mail.ts";
import { isPhoneProven } from "../otp.ts";
import { indianMobile } from "../phone.ts";
import { trialEnd } from "../plan.ts";
import {
  checkPassword,
  createTicket,
  hashPassword,
  readTicket,
} from "../secrets.ts";
import type { Sessions } from "../session.ts";
import { site } from "../site.ts";

const phone = z
  .unknown()
  .transform(indianMobile)
  .refine(Boolean, "Enter a valid 10-digit mobile number.");
const email = z
  .string("Enter your email address.")
  .trim()
  .toLowerCase()
  .max(200, "That email address is too long.")
  .pipe(z.email("Enter your email address, for example name@gmail.com."));
const emailCode = z.object({ id: z.uuid("Ask for a new code."), code: z.string("Enter the code.").trim().regex(/^\d{6}$/, "The code has 6 digits.") });
const newPassword = z
  .string("Choose a password.")
  .min(8, "Use at least 8 characters for your password.")
  .max(200, "That password is too long.");
export const studioDetails = {
  name: z
    .string("Enter your artist or studio name.")
    .trim()
    .min(2, "Enter your artist or studio name.")
    .max(80, "That name is too long."),
  city: z
    .string("Enter your city.")
    .trim()
    .min(2, "Enter your city.")
    .max(60, "That city name is too long."),
};

function toSlug(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");
  return slug || "artist";
}

export function authRoutes(db: Database, config: Config, login: Sessions, sendMail: SendMail) {
  const router = Router();
  const codes = createEmailCodes(db, config, sendMail);

  // Mobile networks share one IP between many people, so the limits per IP
  // are generous. Guessing one person's password has its own strict limit.
  const perIp = limiter(100, 15);
  const perPhone = limiter(8, 15, {
    keyGenerator: (req) => indianMobile(req.body?.phone) || "invalid",
    skipSuccessfulRequests: true,
  });

  const provenPhone = (ticket: string) => {
    const proven = readTicket(ticket, config.appSecret);
    if (!proven) {
      throw new HttpError(401, "Please verify your mobile number again.");
    }
    return proven;
  };

  const hasSms = () => config.isDev || hasOtp(config);
  const canEmail = async () => (config.isDev || hasMail(config)) && (await hasEmail(db));

  const needOtp = () => {
    if (!hasSms()) {
      throw new HttpError(503, "New accounts and new passwords aren’t open yet. Please try again later.");
    }
  };

  /* What the browser needs to show the right OTP screen. */
  router.get("/otp-settings", async (_req, res) => {
    const byEmail = await canEmail();
    if (!byEmail) needOtp();
    res.json({
      testMode: config.isDev,
      email: byEmail,
      sms: hasSms(),
      widgetId: config.isDev ? "" : config.msg91.widgetId,
      widgetToken: config.isDev ? "" : config.msg91.widgetToken,
    });
  });

  /* ---------- Codes by email ---------- */

  // A mailbox can only send so many emails in a day, and nobody may use it to
  // bother somebody else.
  const sendPerIp = limiter(20, 15);
  const sendPerPhone = limiter(6, 60, { keyGenerator: (req) => indianMobile(req.body?.phone) || "invalid" });
  const sendPerEmail = limiter(6, 60, {
    keyGenerator: (req) => String(req.body?.email ?? "").trim().toLowerCase(),
    skip: (req) => !req.body?.email,
  });
  const sendInTotal = limiter(150, 60, { keyGenerator: () => "all", message: { message: "We’re sending a lot of codes right now. Please try again in an hour." } });
  const needEmail = async () => {
    if (!(await canEmail())) throw new HttpError(503, "Codes by email aren’t available right now.");
  };
  const mailFailed = (error: Error) => {
    console.error("Mail:", mailProblem(error));
    throw new HttpError(502, "The email couldn’t be sent. Check the address and try again.");
  };

  router.post("/email-code", sendPerIp, sendPerPhone, sendPerEmail, sendInTotal, async (req, res) => {
    await needEmail();
    const { purpose } = parse(z.object({ purpose: z.enum(["signup", "reset"]) }), req.body);
    if (purpose === "signup") {
      if (!site.signUp.isOpen) throw new HttpError(403, site.signUp.text || "New accounts aren’t open right now. Please try again later.");
      const body = parse(z.object({ phone, email }), req.body);
      return void res.json({ id: await codes.send("signup", body.phone, body.email).catch(mailFailed), isTest: codes.isTest() });
    }
    // Only to the address of the account. The answer is always the same, so
    // nobody learns who has an account.
    const body = parse(z.object({ phone }), req.body);
    const [user] = await db.select({ email: userEmail }).from(users).where(eq(users.phone, body.phone));
    const id = await codes.save("reset", body.phone, user?.email ?? "");
    res.json({ id, isTest: codes.isTest() });
  });

  router.post("/verify-email", perIp, async (req, res) => {
    await needEmail();
    const body = parse(emailCode, req.body);
    const proven = await codes.check(body.id, body.code, ["signup", "reset"]);
    const [byPhone] = await db.select({ id: users.id }).from(users).where(eq(users.phone, proven.phone));
    const [byEmail] = await db.select({ id: users.id }).from(users).where(eq(userEmail, proven.email));
    res.json({
      ticket: createEmailTicket(proven, config.appSecret),
      hasAccount: Boolean(byPhone || byEmail),
      phone: proven.phone.slice(-10), // The link in the email can open in another browser
    });
  });

  /* An artist adds or changes their own email. */
  const perAccount = limiter(8, 60, { keyGenerator: (req) => req.session.userId });
  router.post("/email", login.require, perAccount, sendPerEmail, sendInTotal, async (req, res) => {
    await needEmail();
    const body = parse(z.object({ email, password: z.string("Enter your password.").max(200) }), req.body);
    const [user] = await db.select().from(users).where(eq(users.id, req.session.userId));
    if (!user || !(await checkPassword(body.password, user.passwordHash))) throw new HttpError(400, "The password is wrong.");
    res.json({ id: await codes.send("change", user.phone, body.email).catch(mailFailed), isTest: codes.isTest() });
  });
  router.post("/email/confirm", login.require, perIp, async (req, res) => {
    await needEmail();
    const body = parse(emailCode, req.body);
    const proven = await codes.check(body.id, body.code, ["change"]);
    const { userId, studioId } = req.session;
    const [user] = await db.select({ phone: users.phone, email: userEmail }).from(users).where(eq(users.id, userId));
    if (user?.phone !== proven.phone) throw new HttpError(400, "Ask for a new code.");
    try {
      await withStudio(db, studioId, async (tx) => {
        await tx.execute(sql`UPDATE users SET email = ${proven.email} WHERE id = ${userId}`);
        await tx.insert(auditLog).values({ studioId, userId, action: "changed_email" });
      });
    } catch (error) {
      if (errorCode(error) === "23505") throw new HttpError(409, "Another account already uses this email.");
      throw error;
    }
    // The old address hears about it, in case it wasn't the artist.
    if (!codes.isTest() && user.email && user.email !== proven.email) {
      void sendMail(config.mail, {
        to: user.email,
        subject: "Your Ink Convention email was changed",
        text: `Your account now uses another email address.\n\nWasn’t this you? Write to ${site.contact.email} right away.`,
      }).catch((error: Error) => console.error("Mail:", mailProblem(error)));
    }
    res.json({ email: proven.email });
  });

  router.post("/verify-phone", perIp, perPhone, async (req, res) => {
    needOtp();
    const body = parse(
      z.object({ phone, proof: z.string("Enter the OTP.").max(5000) }),
      req.body,
    );
    const proven = await isPhoneProven(body.phone, body.proof, config).catch(
      (error: Error) => {
        console.error("MSG91:", error.message);
        throw new HttpError(502, "The OTP service isn’t answering. Try again.");
      },
    );
    if (!proven) throw new HttpError(400, "That OTP didn’t work. Try again.");

    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.phone, body.phone));
    res.json({
      ticket: createTicket(body.phone, config.appSecret),
      hasAccount: Boolean(user),
    });
  });

  router.post("/signup", perIp, async (req, res) => {
    if (!site.signUp.isOpen) throw new HttpError(403, site.signUp.text || "New accounts aren’t open right now. Please try again later.");
    const body = parse(
      z.object({ ticket: z.string(), password: newPassword, ...studioDetails }),
      req.body,
    );
    const byEmail = readEmailTicket(body.ticket, "signup", config.appSecret);
    const verified = byEmail?.phone ?? provenPhone(body.ticket);
    const passwordHash = await hashPassword(body.password);
    const studioId = randomUUID();
    const userId = randomUUID();
    const slug = toSlug(body.name);
    const ready = await isReady(db);

    try {
      await withStudio(db, studioId, async (tx) => {
        await tx.insert(users).values({ id: userId, phone: verified, passwordHash });
        if (byEmail) await tx.execute(sql`UPDATE users SET email = ${byEmail.email}, phone_proven = false WHERE id = ${userId}`);

        // First free link: black-lotus, black-lotus-2, ... then a random one.
        for (let attempt = 1; ; attempt += 1) {
          const suffix =
            attempt === 1 ? ""
            : attempt < 10 ? `-${attempt}`
            : `-${randomUUID().slice(0, 8)}`;
          const added = await tx
            .insert(studios)
            .values({
              id: studioId,
              name: body.name,
              city: body.city,
              slug: slug + suffix,
            })
            .onConflictDoNothing({ target: studios.slug })
            .returning({ id: studios.id });
          if (added.length) break;
        }
        await tx.insert(studioMembers).values({ studioId, userId, role: "owner" });
        await tx.insert(auditLog).values({ studioId, userId, action: "signed_up" });
        if (ready) await tx.insert(studioPlans).values({ studioId, trialEndsAt: trialEnd() });
      });
    } catch (error) {
      if (errorCode(error) === "23505") {
        throw new HttpError(409, byEmail ? "This number or email already has an account. Please log in." : "This number already has an account. Please log in.");
      }
      throw error;
    }

    await login.start(req, res, { userId, studioId });
    res.status(201).json({ ok: true });
  });

  /* The studio someone belongs to. Everyone has one for now. */
  async function firstStudio(userId: string) {
    const [member] = await db
      .select({ studioId: studioMembers.studioId })
      .from(studioMembers)
      .where(eq(studioMembers.userId, userId))
      .orderBy(studioMembers.createdAt)
      .limit(1);
    if (!member) throw new HttpError(403, "This account has no studio.");
    return member.studioId;
  }

  router.post("/login", perIp, perPhone, async (req, res) => {
    const body = parse(
      z.object({ phone, password: z.string("Enter your password.").max(200) }),
      req.body,
    );
    const [user] = await db.select().from(users).where(eq(users.phone, body.phone));
    const correct = await checkPassword(body.password, user?.passwordHash);
    if (!user || !correct) {
      throw new HttpError(401, "The mobile number or password is wrong.");
    }
    const studioId = await firstStudio(user.id);
    const app = await login.start(req, res, { userId: user.id, studioId });
    await withStudio(db, studioId, (tx) =>
      tx.insert(auditLog).values({ studioId, userId: user.id, action: "logged_in" }),
    );
    res.json({ ok: true, ...app });
  });

  router.post("/reset-password", perIp, async (req, res) => {
    const body = parse(
      z.object({ ticket: z.string(), password: newPassword }),
      req.body,
    );
    const byEmail = readEmailTicket(body.ticket, "reset", config.appSecret);
    const verified = byEmail?.phone ?? provenPhone(body.ticket);
    const passwordHash = await hashPassword(body.password);
    const [user] = await db
      .update(users)
      .set({ passwordHash })
      .where(and(eq(users.phone, verified), byEmail && eq(userEmail, byEmail.email)))
      .returning({ id: users.id });
    if (!user) throw new HttpError(404, "This number has no account yet.");

    // An SMS proves whose number it is. If somebody else made the account with
    // this number, their email must not open it any longer.
    if (!byEmail && (await hasEmail(db))) {
      await db.execute(sql`UPDATE users SET email = NULL, phone_proven = true WHERE id = ${user.id} AND NOT phone_proven`);
    }

    // Whoever knew the old password is logged out everywhere.
    await db.delete(sessions).where(eq(sessions.userId, user.id));
    const studioId = await firstStudio(user.id);
    await login.start(req, res, { userId: user.id, studioId });
    await withStudio(db, studioId, (tx) =>
      tx
        .insert(auditLog)
        .values({ studioId, userId: user.id, action: "reset_password" }),
    );
    res.json({ ok: true });
  });

  /* ---------- Logged in ---------- */

  router.post("/logout", login.require, async (req, res) => {
    await db.delete(sessions).where(eq(sessions.id, req.session.id));
    login.clear(res);
    res.json({ ok: true });
  });

  /* Only with the password of now. A lost phone that is still logged in can't
     take over the account, and all other devices are logged out. */
  const perUser = limiter(8, 15, {
    keyGenerator: (req) => req.session.userId,
    skipSuccessfulRequests: true,
  });
  router.post("/change-password", login.require, perUser, async (req, res) => {
    const body = parse(
      z.object({ current: z.string("Enter your password.").max(200), password: newPassword }),
      req.body,
    );
    const { userId, studioId, id } = req.session;
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    // Not 401: that would send the browser to the login page.
    if (!(await checkPassword(body.current, user?.passwordHash))) {
      throw new HttpError(400, "The password you use now is wrong.");
    }
    const passwordHash = await hashPassword(body.password);
    await withStudio(db, studioId, async (tx) => {
      await tx.update(users).set({ passwordHash }).where(eq(users.id, userId));
      await tx.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, id)));
      await tx.insert(auditLog).values({ studioId, userId, action: "changed_password" });
    });
    res.json({ ok: true });
  });

  router.get("/devices", login.require, async (req, res) => {
    const rows = await db
      .select({
        id: sessions.id,
        device: sessions.device,
        lastSeenAt: sessions.lastSeenAt,
      })
      .from(sessions)
      .where(
        and(
          eq(sessions.userId, req.session.userId),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(sessions.lastSeenAt));
    res.json({
      devices: rows.map((row) => ({ ...row, current: row.id === req.session.id })),
    });
  });

  router.post("/logout-others", login.require, async (req, res) => {
    const { userId, studioId, id } = req.session;
    await db
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), ne(sessions.id, id)));
    await withStudio(db, studioId, (tx) =>
      tx
        .insert(auditLog)
        .values({ studioId, userId, action: "logged_out_other_devices" }),
    );
    res.json({ ok: true });
  });

  return router;
}
