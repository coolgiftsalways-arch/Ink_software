import { eq, or } from "drizzle-orm";
import { Router } from "express";

import { alertDevices } from "../../database/schema.ts";
import { deviceForm, type Alerts } from "../alerts.ts";
import { isReady, type Database } from "../db.ts";
import { HttpError, limiter, parse } from "../http.ts";

/* Runs after the login check. */
export function alertRoutes(db: Database, alerts: Alerts) {
  const router = Router();
  const mine = (sessionId: string) => eq(alertDevices.sessionId, sessionId);

  router.get("/", async (req, res) => {
    if (!(await isReady(db))) return void res.json({ publicKey: "", address: null });
    const [device] = await db.select().from(alertDevices).where(mine(req.session.id));
    res.json({ publicKey: alerts.publicKey, address: device?.address ?? null });
  });

  router.use(async (_req, _res, next) => {
    if (!(await isReady(db))) throw new HttpError(503, "Alerts aren’t ready yet. Please try again later.");
    next();
  });

  router.post("/", async (req, res) => {
    const device = parse(deviceForm, req.body);
    const { id: sessionId, studioId } = req.session;
    await db.transaction(async (tx) => {
      // This browser may have belonged to another login before.
      await tx.delete(alertDevices).where(or(mine(sessionId), eq(alertDevices.address, device.address)));
      await tx.insert(alertDevices).values({ ...device, sessionId, studioId });
    });
    res.status(201).json({ ok: true });
  });

  router.delete("/", async (req, res) => {
    await db.delete(alertDevices).where(mine(req.session.id));
    res.json({ ok: true });
  });

  router.post("/test", limiter(20, 60), async (req, res) => {
    await alerts.send(req.session.studioId, {
      title: "Alerts are on",
      body: "New requests and messages will show up like this.",
      url: "/enquiries",
      tag: "test",
    });
    res.json({ ok: true });
  });
  return router;
}
