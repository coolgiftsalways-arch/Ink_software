import { sql } from "drizzle-orm";
import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import helmet, { contentSecurityPolicy } from "helmet";

import { createAi } from "./ai.ts";
import { createAutomations } from "./automations.ts";
import type { Config } from "./config.ts";
import type { Database } from "./db.ts";
import { HttpError, limiter } from "./http.ts";
import type { Schedule } from "./queue.ts";
import { artistsRoutes } from "./routes/artists.ts";
import { authRoutes } from "./routes/auth.ts";
import { bookingRoutes } from "./routes/booking.ts";
import { photoRoutes, portfolioRoutes } from "./routes/portfolio.ts";
import { artistRoomRoutes, clientRoomRoutes } from "./routes/room.ts";
import { studioRoutes } from "./routes/studio.ts";
import { webhookRoutes } from "./routes/webhook.ts";
import { createSessions } from "./session.ts";

/* Other websites may not send changes on behalf of someone logged in here. */
const sameSiteOnly: RequestHandler = (req, _res, next) => {
  const { origin, host } = req.headers;
  const safe = ["GET", "HEAD"].includes(req.method);
  if (!safe && origin && (!URL.canParse(origin) || new URL(origin).host !== host)) {
    throw new HttpError(403, "This request came from another website.");
  }
  next();
};

/* While developing, the phone app can also run in a browser, from Expo's own
   address (port 8081 for customers, 8082 for artists). The live site never allows this. */
const EXPO_PORTS = ["8081", "8082"];
const allowExpo: RequestHandler = (req, res, next) => {
  const { origin } = req.headers;
  res.set("Cross-Origin-Resource-Policy", "cross-origin"); // Photos
  if (!origin || !URL.canParse(origin) || !EXPO_PORTS.includes(new URL(origin).port)) return next();
  res.set({
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Ink-App",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE",
    Vary: "Origin",
  });
  if (req.method === "OPTIONS") return void res.sendStatus(204);
  delete req.headers.origin;
  next();
};

export function createApp(db: Database, config: Config, schedule: Schedule) {
  const app = express();
  const automations = createAutomations(db, config, schedule);
  const login = createSessions(db, config);
  const ai = createAi(db, config);

  // The live site runs behind the host's proxy, which passes on the real IP.
  if (!config.isDev) app.set("trust proxy", 1);
  app.use(
    helmet({
      // The MSG91 widget loads its own scripts and captcha, so scripts are
      // not listed here.
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          "default-src": contentSecurityPolicy.dangerouslyDisableDefaultSrc,
          "frame-ancestors": ["'none'"],
          "base-uri": ["'self'"],
          "object-src": ["'none'"],
          "form-action": ["'self'"],
        },
      },
      strictTransportSecurity: !config.isDev,
      crossOriginOpenerPolicy: false,
    }),
  );

  const api = express.Router();
  if (config.isDev) api.use(allowExpo);
  api.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  api.get("/health", async (_req, res) => {
    await db.execute(sql`SELECT 1`);
    res.json({ ok: true });
  });
  api.use("/webhooks", webhookRoutes(db, config));
  api.use("/book", photoRoutes(db)); // Before the limit: a page has many photos.
  api.use("/room", sameSiteOnly, clientRoomRoutes(db, config, automations)); // Has its own limit
  api.use(limiter(1500, 15), sameSiteOnly);
  // Only somebody with a login may send something as large as a photo.
  api.post("/portfolio/photos", login.require, express.json({ limit: "1400kb" }));
  api.use("/rooms", login.require, artistRoomRoutes(db, automations));
  api.use(express.json({ limit: "50kb" }));
  api.use("/artists", artistsRoutes(db));
  api.use("/auth", authRoutes(db, config, login));
  api.use("/book", bookingRoutes(db, config, automations, ai));
  api.use("/portfolio", login.require, portfolioRoutes(db));
  api.use(login.require, studioRoutes(db, config, automations));
  api.use(() => {
    throw new HttpError(404, "Not found.");
  });
  app.use("/api", api);

  const onError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) {
      res.status(error.status).json({ message: error.message });
      return;
    }
    if (error.status >= 400 && error.status < 500) {
      res.status(error.status).json({ message: "That request isn’t valid." });
      return;
    }
    // The database error can contain client details, so log only its cause.
    console.error("Server error:", error.cause?.message ?? error.stack);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  };
  app.use("/api", onError);

  return { app, automations };
}
