import { and, eq, gt } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";

import { sessions } from "../database/schema.ts";
import type { Config } from "./config.ts";
import type { Database } from "./db.ts";
import { HttpError } from "./http.ts";
import { hashToken, newToken } from "./secrets.ts";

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
      const token = newToken();
      await db.insert(sessions).values({
        ...member,
        tokenHash: hashToken(token),
        device: deviceName(req.headers["user-agent"]),
        expiresAt: new Date(Date.now() + DAYS * DAY_MS),
      });
      res.cookie(cookie, token, { ...options, maxAge: DAYS * DAY_MS });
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
