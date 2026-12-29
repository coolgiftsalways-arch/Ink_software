/*
  The site owner's login: an email and password from the host's settings,
  or from the admin panel, separate from every artist account. Changing the
  email or password logs everybody else out.
*/
import { createHmac, timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";

import type { Config } from "./config.ts";
import { HttpError, limiter, parse } from "./http.ts";

const HOURS = 12;
export const MIN_PASSWORD = 12;

export const hasAdminLogin = ({ admin }: Config) => Boolean(admin.email && admin.password.length >= MIN_PASSWORD);

const cookieOptions = ({ isDev }: Config) =>
  ({ httpOnly: true, secure: !isDev, sameSite: "strict", path: "/" }) as const;
const cookieName = ({ isDev }: Config) => (isDev ? "ink_admin" : "__Host-ink_admin");

const sign = ({ appSecret, admin }: Config, purpose: string, value: string) =>
  createHmac("sha256", appSecret).update(JSON.stringify([purpose, admin.email, admin.password, value])).digest("base64url");

const same = (one: string, other: string) => {
  const [a, b] = [Buffer.from(one), Buffer.from(other)];
  return a.length === b.length && timingSafeEqual(a, b);
};

export function isAdminLogin(req: Request, config: Config): boolean {
  if (!hasAdminLogin(config)) return false;
  const name = `${cookieName(config)}=`;
  const token = req.headers.cookie?.split(/;\s*/).find((part) => part.startsWith(name))?.slice(name.length) ?? "";
  const [until = "", signature = ""] = token.split(".");
  return same(signature, sign(config, "admin-session", until)) && Number(until) > Date.now();
}

const form = z.object({
  email: z.string("Enter your email.").trim().toLowerCase().min(1, "Enter your email.").max(200),
  password: z.string("Enter your password.").min(1, "Enter your password.").max(200),
});

/* Logs this browser in, with the login that counts now. */
export function startAdmin(res: Response, config: Config) {
  const until = String(Date.now() + HOURS * 3_600_000);
  res.cookie(cookieName(config), `${until}.${sign(config, "admin-session", until)}`, {
    ...cookieOptions(config),
    maxAge: HOURS * 3_600_000,
  });
}

/* Hashed first, so the time it takes says nothing about the password. */
export function isAdminPassword(config: Config, email: string, password: string) {
  const proof = (one: string, two: string) => sign(config, "admin-password", JSON.stringify([one, two]));
  return hasAdminLogin(config) && same(proof(email, password), proof(config.admin.email, config.admin.password));
}

export function adminLoginRoutes(config: Config) {
  const router = Router();

  router.post("/login", limiter(8, 15, { skipSuccessfulRequests: true }), (req, res) => {
    const { email, password } = parse(form, req.body);
    if (!hasAdminLogin(config)) {
      throw new HttpError(503, `Not set up yet. Add ADMIN_EMAIL and ADMIN_PASSWORD (at least ${MIN_PASSWORD} characters) to the host’s settings, then redeploy.`);
    }
    if (!isAdminPassword(config, email, password)) {
      console.warn("Admin: a login failed");
      throw new HttpError(401, "Wrong email or password.");
    }
    startAdmin(res, config);
    res.json({ ok: true });
  });

  router.post("/logout", (_req, res) => {
    res.clearCookie(cookieName(config), cookieOptions(config));
    res.json({ ok: true });
  });
  return router;
}
