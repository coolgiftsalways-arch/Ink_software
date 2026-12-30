import { sql } from "drizzle-orm";
import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import helmet, { contentSecurityPolicy } from "helmet";

import { adminLoginRoutes } from "./admin-login.ts";
import { createAi } from "./ai.ts";
import { createAlerts, type Push } from "./alerts.ts";
import { createBilling } from "./billing.ts";
import { createAutomations } from "./automations.ts";
import type { Config } from "./config.ts";
import type { Database } from "./db.ts";
import { createFiles } from "./files.ts";
import { HttpError, limiter } from "./http.ts";
import { sendMail, type SendMail } from "./mail.ts";
import { needsPlan } from "./plan.ts";
import type { Schedule } from "./queue.ts";
import { adminOnly, adminRoutes } from "./routes/admin.ts";
import { alertRoutes } from "./routes/alerts.ts";
import { artistsRoutes } from "./routes/artists.ts";
import { authRoutes } from "./routes/auth.ts";
import { bookingRoutes } from "./routes/booking.ts";
import { clientsRoutes } from "./routes/clients.ts";
import { openRoutes } from "./routes/open.ts";
import { planRoutes } from "./routes/plan.ts";
import { photoRoutes, portfolioRoutes } from "./routes/portfolio.ts";
import { artistRoomRoutes, clientRoomRoutes } from "./routes/room.ts";
import { studioRoutes } from "./routes/studio.ts";
import { webhookRoutes } from "./routes/webhook.ts";
import { createSessions } from "./session.ts";
import { createSettings } from "./settings.ts";
import { saved } from "./site.ts";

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

export function createApp(db: Database, config: Config, schedule: Schedule, push?: Push, send: SendMail = sendMail) {
  const app = express();
  const automations = createAutomations(db, config, schedule);
  const login = createSessions(db, config);
  const ai = createAi(db, config);
  const alerts = createAlerts(db, config, push);
  const files = createFiles(db, config.photoFolder);
  const settings = createSettings(db, config);
  const inside = [login.require, needsPlan(db, config)];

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

  // One address for everybody: a login on www doesn't count on the other one.
  // The API stays, so messages from Razorpay and Interakt always arrive.
  const { protocol, host, hostname } = new URL(config.siteUrl);
  app.use((req, res, next) => {
    const isPage = (req.method === "GET" || req.method === "HEAD") && !/^\/api(\/|$)/i.test(req.path);
    if (!isPage || req.hostname !== `www.${hostname}`) return next();
    res.redirect(301, `${protocol}//${host}${req.originalUrl}`);
  });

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
  api.use("/book", photoRoutes(db, files)); // Before the limit: a page has many photos.
  api.use("/room", sameSiteOnly, clientRoomRoutes(db, config, automations, files, alerts)); // Has its own limit
  // What the owner changed. The live site already has it inside its pages.
  api.get("/site", (_req, res) => void res.json(saved));
  api.get("/site/photos/:place", async (req, res) => {
    const photo = await settings.readPhoto(Number(req.params.place));
    if (!photo) throw new HttpError(404, "This photo doesn’t exist.");
    res.set("Cache-Control", "public, max-age=31536000, immutable").type("jpeg").send(photo); // The address changes with the photo
  });
  api.use(limiter(1500, 15), sameSiteOnly);
  // Only somebody with a login may send something as large as a photo.
  api.post("/portfolio/photos", inside, express.json({ limit: "2700kb" }));
  api.put("/admin/photos/:place", adminOnly(db, config, login), express.json({ limit: "900kb" }));
  api.use("/rooms", inside, artistRoomRoutes(db, automations, files, alerts));
  api.use(express.json({ limit: "50kb" }));
  api.use("/artists", artistsRoutes(db));
  api.use("/auth", authRoutes(db, config, login, send));
  api.use("/book", bookingRoutes(db, config, automations, ai, alerts));
  api.use("/admin", adminLoginRoutes(config), adminRoutes(db, config, files, login, settings));
  api.use("/portfolio", inside, portfolioRoutes(db, files));
  api.use(inside);
  api.use("/plan", planRoutes(db, config));
  api.use("/alerts", alertRoutes(db, alerts));
  api.use(clientsRoutes(db, files));
  api.use(studioRoutes(db, config, automations, files));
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
  app.use(openRoutes(db, config));

  return { app, ai, automations, files, settings, billing: createBilling(db, config, alerts) };
}
