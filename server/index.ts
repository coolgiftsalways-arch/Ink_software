import fs from "node:fs/promises";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import express from "express";

import { createPool } from "../database/connect.ts";
import { createApp } from "./app.ts";
import { hasOtp, loadConfig } from "./config.ts";
import { checkMailbox, hasMail, mailProblem } from "./mail.ts";
import { TEST_CODE } from "./otp.ts";
import { startQueue } from "./queue.ts";
import { hasPlans, isReady } from "./db.ts";
import { readKeys } from "./razorpay-keys.ts";
import { loadDraw, pageRoutes } from "./routes/pages.ts";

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
  const { app, ai, automations, files, billing, settings } = createApp(db, config, queue.schedule);
  // A change in the admin panel counts at once here, and soon in another copy.
  const loadSettings = () => settings.load().catch((error) => console.error("Settings:", error.cause?.message ?? error.message));
  await loadSettings();
  const settingsTimer = setInterval(loadSettings, 30_000);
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
    // Without it the site still works, but only in browsers with JavaScript.
    const drawing = await loadDraw().catch((error: Error) => {
      console.error("Drawing pages on the server is off. Run: npm run build.", error.message);
      return { draw: async () => "", files: () => ({ fonts: [], styles: [], scripts: [] }) };
    });
    app.use(pageRoutes(db, config, html, drawing, ai.isOn));
  }

  // Express also calls this when it could not start.
  const server = app.listen(config.port, (error?: Error & { code?: string }) => {
    if (error) {
      const isTaken = error.code === "EADDRINUSE";
      console.error(
        isTaken
          ? `❌ Port ${config.port} is in use. Ink Convention is probably already running in another terminal. Stop it there with Ctrl + C, then start again.`
          : `❌ Could not start: ${error.message}`,
      );
      process.exit(1);
    }
    console.log(`✅ Ink Convention: http://localhost:${config.port}`);
    void Promise.all([isReady(db), hasPlans(db)]).then(async (ready) => {
      if (ready.includes(false)) console.warn("   ⚠ New tables are missing, so the newest features are hidden. Run: npm run db:setup");
      const keys = await readKeys(db, config);
      console.log(`   Payments: ${keys ? (keys.keyId.startsWith("rzp_live_") ? "on" : "test mode") : "off, everything is free"}`);
    }).catch((error: Error) => console.error("Payments:", error.message));
    console.log(`   AI assistant: ${config.ai.apiKey ? `on (${config.ai.model})` : "off, fixed answers only"}`);
    if (!config.isDev && !hasOtp(config) && !hasMail(config)) {
      console.warn("   ⚠ Sign-up is off: add MAIL_USER and MAIL_PASSWORD to the host's settings, or the MSG91 keys in the admin panel.");
    }
    if (hasMail(config)) {
      checkMailbox(config.mail)
        .then(() => console.log(`   Codes by email: on, from ${config.mail.from || config.mail.user}`))
        .catch((error: Error) => console.warn(`   ⚠ Codes by email don't work: ${mailProblem(error)}`));
    }
    if (config.isDev) {
      console.log(hasMail(config) ? `   Test mode: the code by SMS is always ${TEST_CODE}. Emails are real.` : `   Test mode: the code is always ${TEST_CODE}`);
    }
  });

  // Finish the message being sent before the host restarts the app.
  const stop = async () => {
    server.close();
    server.closeIdleConnections();
    clearInterval(settingsTimer);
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
