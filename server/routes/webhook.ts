import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import express, { Router } from "express";

import type { Config } from "../config.ts";
import type { Database } from "../db.ts";
import { HttpError, limiter } from "../http.ts";
import { indianMobile } from "../phone.ts";

const STOP = /^(stop|unsubscribe|बंद|रोको)[.!]?$/i;
const START = /^start[.!]?$/i;

/* Interakt tells us here when a client writes back. We only read STOP and
   START. Nothing else from the message is saved. */
export function webhookRoutes(db: Database, config: Config) {
  const router = Router();

  router.post(
    "/interakt",
    limiter(6000, 15),
    express.raw({ type: () => true, limit: "200kb" }),
    async (req, res) => {
      const secret = config.interakt.webhookSecret;
      if (!secret) throw new HttpError(404, "Not found.");
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const expected = Buffer.from(
        `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
      );
      const actual = Buffer.from(req.get("Interakt-Signature") ?? "");
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        throw new HttpError(401, "Wrong signature.");
      }

      let event: any;
      try {
        event = JSON.parse(body.toString("utf8"));
      } catch {
        throw new HttpError(400, "Not JSON.");
      }
      if (event?.type === "message_received") {
        const text = String(event.data?.message?.message ?? "").trim();
        const phone = indianMobile(event.data?.customer?.channel_phone_number);
        if (!phone || !text) {
          console.error("Interakt: a client message had an unknown format.");
        } else if (STOP.test(text) || START.test(text)) {
          await db.execute(sql`SELECT set_stopped(${phone}, ${STOP.test(text)})`);
        }
      }
      res.json({ ok: true });
    },
  );

  return router;
}
