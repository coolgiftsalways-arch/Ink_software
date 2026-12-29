import { and, eq, gt, isNotNull } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";

import { sessions, studioPlans } from "../database/schema.ts";
import type { Config } from "./config.ts";
import { isReady, type Database } from "./db.ts";
import { HttpError } from "./http.ts";
import { hashToken, newToken } from "./secrets.ts";
import { site } from "./site.ts";

const DAYS = 30;
const DAY_MS = 86_400_000;

export interface Session {
  id: string;
  userId: string;
  studioId: string;
}

declare global {
  namespace Express {
    interface Request {
      session: Session;
    }
  }
}

/* The phone app says which system it runs on. It has no cookies, so it gets
   the login token itself and sends it back with every request. */
const appSystem = (req: Request) => {
  const system = req.headers["x-ink-app"];
  return ["Android", "iPhone", "Browser"].find((name) => name === system);
};

function deviceName(userAgent = ""): string {
  const browser =
    /Edg\//.test(userAgent) ? "Edge"
    : /OPR\//.test(userAgent) ? "Opera"
    : /SamsungBrowser/.test(userAgent) ? "Samsung Internet"
    : /Firefox|FxiOS/.test(userAgent) ? "Firefox"
    : /Chrome|CriOS/.test(userAgent) ? "Chrome"
    : /Safari/.test(userAgent) ? "Safari"
    : "Browser";
  const system =
    /iPhone/.test(userAgent) ? "iPhone"
    : /iPad/.test(userAgent) ? "iPad"
    : /Android/.test(userAgent) ? "Android"
    : /Windows/.test(userAgent) ? "Windows"
    : /Mac OS/.test(userAgent) ? "Mac"
    : /Linux/.test(userAgent) ? "Linux"
    : "";
  return system ? `${browser} on ${system}` : browser;
}

export function createSessions(db: Database, config: Config) {
  // Browsers only accept a __Host- cookie over https, from this exact site.
  const cookie = config.isDev ? "ink_session" : "__Host-ink_session";
  const options = {
    httpOnly: true, // Page scripts cannot read it.
    secure: !config.isDev,
    sameSite: "lax",
    path: "/",
  } as const;

  function readToken(req: Request): string {
    const [, token] = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "") ?? [];
    if (token) return token;
    const found = req.headers.cookie
      ?.split(/;\s*/)
      .find((part) => part.startsWith(`${cookie}=`));
    return found?.slice(cookie.length + 1) ?? "";
  }

  return {
    async start(
      req: Request,
      res: Response,
      member: { userId: string; studioId: string },
    ) {
      const [blocked] = (await isReady(db))
        ? await db
            .select({ id: studioPlans.studioId })
            .from(studioPlans)
            .where(and(eq(studioPlans.studioId, member.studioId), isNotNull(studioPlans.blockedAt)))
        : [];
      if (blocked) {
        throw new HttpError(403, `This account is blocked. If you think that’s a mistake, write to ${site.contact.email}.`);
      }
      const token = newToken();
      const app = appSystem(req);
      await db.insert(sessions).values({
        ...member,
        tokenHash: hashToken(token),
        device: app ? `Ink app on ${app}` : deviceName(req.headers["user-agent"]),
        expiresAt: new Date(Date.now() + DAYS * DAY_MS),
      });
      if (app) return { token };
      res.cookie(cookie, token, { ...options, maxAge: DAYS * DAY_MS });
      return {};
    },

    clear(res: Response) {
      res.clearCookie(cookie, options);
    },

    /* The studio always comes from here, never from what the browser sends. */
    async require(req: Request, _res: Response, next: NextFunction) {
      const token = readToken(req);
      const [session] = token
        ? await db
            .select()
            .from(sessions)
            .where(
              and(
                eq(sessions.tokenHash, hashToken(token)),
                gt(sessions.expiresAt, new Date()),
              ),
            )
        : [];
      if (!session) throw new HttpError(401, "Please log in.");

      if (Date.now() - session.lastSeenAt.getTime() > 60 * 60_000) {
        await db
          .update(sessions)
          .set({ lastSeenAt: new Date() })
          .where(eq(sessions.id, session.id));
      }
      req.session = {
        id: session.id,
        userId: session.userId,
        studioId: session.studioId,
      };
      next();
    },
  };
}

export type Sessions = ReturnType<typeof createSessions>;
