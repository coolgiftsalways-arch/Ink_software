import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, ne } from "drizzle-orm";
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
import { errorCode, isReady, withStudio, type Database } from "../db.ts";
import { HttpError, limiter, parse } from "../http.ts";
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

export function authRoutes(db: Database, config: Config, login: Sessions) {
  const router = Router();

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

  const needOtp = () => {
    if (!config.isDev && !hasOtp(config)) {
      throw new HttpError(503, "New accounts and new passwords aren’t open yet. Please try again later.");
    }
  };

  /* What the browser needs to show the right OTP screen. */
  router.get("/otp-settings", (_req, res) => {
    needOtp();
    res.json(
      config.isDev
        ? { testMode: true }
        : {
            testMode: false,
            widgetId: config.msg91.widgetId,
            widgetToken: config.msg91.widgetToken,
          },
    );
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
    const verified = provenPhone(body.ticket);
    const passwordHash = await hashPassword(body.password);
    const studioId = randomUUID();
    const userId = randomUUID();
    const slug = toSlug(body.name);
    const ready = await isReady(db);

    try {
      await withStudio(db, studioId, async (tx) => {
        await tx.insert(users).values({ id: userId, phone: verified, passwordHash });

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
        throw new HttpError(409, "This number already has an account. Please log in.");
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
    const verified = provenPhone(body.ticket);
    const passwordHash = await hashPassword(body.password);
    const [user] = await db
      .update(users)
      .set({ passwordHash })
      .where(eq(users.phone, verified))
      .returning({ id: users.id });
    if (!user) throw new HttpError(404, "This number has no account yet.");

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
