import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import express from "express";

import { createPool } from "../database/connect.ts";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { TEST_CODE } from "./otp.ts";

async function start() {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  // A dropped idle connection is replaced by itself. Don't stop the server.
  pool.on("error", (error) => console.error("Database:", error.message));
  await pool.query("SELECT 1");

  const app = createApp(drizzle(pool), config);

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
    app.get("/{*page}", (_req, res) => {
      res.set("Cache-Control", "no-cache").sendFile(path.join(web, "index.html"));
    });
  }

  app.listen(config.port, () => {
    console.log(`✅ Ink Studio: http://localhost:${config.port}`);
    if (config.isDev) console.log(`   Test mode: the OTP is always ${TEST_CODE}`);
  });
}

start().catch((error) => {
  console.error("❌ Could not start:", error.cause?.message ?? error.message);
  process.exit(1);
});
