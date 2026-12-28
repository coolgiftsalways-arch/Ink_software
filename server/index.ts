import fs from "node:fs/promises";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import express from "express";

import { createPool } from "../database/connect.ts";
import { createApp } from "./app.ts";
import { hasOtp, loadConfig } from "./config.ts";
import { TEST_CODE } from "./otp.ts";
import { startQueue } from "./queue.ts";
import { hasPlans, isReady } from "./db.ts";
import { readKeys } from "./razorpay-keys.ts";
import { artistHtml, SITE_PAGES, siteHtml } from "./share.ts";

async function start() {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  // A dropped idle connection is replaced by itself. Don't stop the server.
  pool.on("error", (error) => console.error("Database:", error.message));
  await pool.query("SELECT 1");

  const queue = await startQueue(pool).catch((error) => {
    throw new Error(`The job queue is not ready (${error.message}). Run: npm run db:setup`);
  });
  const db = drizzle(pool);
  const { app, automations, files, billing } = createApp(db, config, queue.schedule);
  await queue.work(automations.send);
  const stopFiles = await files.start();
  // Only the live site: a laptop with the same database must not remind anybody.
  const stopBilling = config.isDev ? () => {} : billing.start();

  if (config.isDev) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const web = path.resolve("dist/web");
    app.use(
      "/assets",
      express.static(path.join(web, "assets"), { immutable: true, maxAge: "1y" }),
    );
    app.use(express.static(web, { index: false }));
    const html = await fs.readFile(path.join(web, "index.html"), "utf8");
    const originOf = (req: express.Request) => `${req.protocol}://${req.get("host")}`;
    for (const page of Object.keys(SITE_PAGES)) {
      app.get(page, (req, res) => {
        res.set("Cache-Control", "no-cache").type("html").send(siteHtml(originOf(req), page, html));
      });
    }
    app.get("/book/:slug", async (req, res) => {
      const page = await artistHtml(db, req.params.slug, originOf(req), html).catch((error) => {
        console.error("Artist page:", error.cause?.message ?? error.message);
        return html;
      });
      res.set("Cache-Control", "no-cache").type("html").send(page);
    });
    app.get("/{*page}", (_req, res) => {
      res.set("Cache-Control", "no-cache").sendFile(path.join(web, "index.html"));
    });
  }

  // Express also calls this when it could not start.
  const server = app.listen(config.port, (error?: Error & { code?: string }) => {
    if (error) {
      const isTaken = error.code === "EADDRINUSE";
      console.error(
        isTaken
          ? `❌ Port ${config.port} is in use. Ink Studio is probably already running in another terminal. Stop it there with Ctrl + C, then start again.`
          : `❌ Could not start: ${error.message}`,
      );
      process.exit(1);
    }
    console.log(`✅ Ink Studio: http://localhost:${config.port}`);
    void Promise.all([isReady(db), hasPlans(db)]).then(async (ready) => {
      if (ready.includes(false)) console.warn("   ⚠ New tables are missing, so the newest features are hidden. Run: npm run db:setup");
      const keys = await readKeys(db, config);
      console.log(`   Payments: ${keys ? (keys.keyId.startsWith("rzp_live_") ? "on" : "test mode") : "off, everything is free"}`);
    }).catch((error: Error) => console.error("Payments:", error.message));
    console.log(`   AI assistant: ${config.ai.apiKey ? `on (${config.ai.model})` : "off, fixed answers only"}`);
    if (!config.isDev && !hasOtp(config)) {
      console.warn("   ⚠ Sign-up is off: set MSG91_AUTH_KEY, MSG91_WIDGET_ID and MSG91_WIDGET_TOKEN.");
    }
    if (config.isDev) console.log(`   Test mode: the OTP is always ${TEST_CODE}`);
  });

  // Finish the message being sent before the host restarts the app.
  const stop = async () => {
    server.close();
    server.closeIdleConnections();
    stopFiles();
    stopBilling();
    await queue.stop().catch(() => {});
    await pool.end();
    process.exit(0);
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

start().catch((error) => {
  console.error("❌ Could not start:", error.cause?.message ?? error.message);
  process.exit(1);
});
