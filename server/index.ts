import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";

import { createPool } from "../database/connect.ts";
import { createApp } from "./app.ts";
import { hasOtp, loadConfig } from "./config.ts";
import { TEST_CODE } from "./otp.ts";
import { startQueue } from "./queue.ts";
import { isReady } from "./db.ts";
import { canPay } from "./plan.ts";
import { serveWeb } from "./web.ts";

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
  const { app, automations, files } = createApp(db, config, queue.schedule);
  await queue.work(automations.send);
  const stopFiles = await files.start();

  if (config.isDev) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    serveWeb(app, db, path.resolve("dist"));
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
    void isReady(db).then((ready) => {
      if (!ready) console.warn("   ⚠ New tables are missing, so the newest features are hidden. Run: npm run db:setup");
    });
    console.log(`   Payments: ${canPay(config) ? "on" : "off, everything is free"}`);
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
