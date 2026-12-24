import type { AddressInfo } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { indiaDay } from "../server/time.ts";
import { createApp } from "../server/app.ts";
import { createAutomations } from "../server/automations.ts";
import type { Config } from "../server/config.ts";
import type { MessageJob, Schedule } from "../server/queue.ts";

export const WEBHOOK_SECRET = "webhook-secret";

/* The real app on a real, empty Postgres that lives in memory. */
export async function startApp(ai: Partial<Config["ai"]> = {}) {
  const pglite = new PGlite();
  await pglite.exec("CREATE ROLE ink_app");
  const db = drizzle(pglite);
  await migrate(db, { migrationsFolder: "database/migrations" });
  await pglite.exec("SET ROLE ink_app"); // Same limits as on the live site.

  const config: Config = {
    isDev: true,
    appSecret: "test-secret",
    msg91: { authKey: "", widgetId: "", widgetToken: "" },
    ai: { apiKey: "", model: "claude-opus-5-6", ...ai },
    interakt: {
      apiKey: "test-key",
      webhookSecret: WEBHOOK_SECRET,
      templates: { request_received: "received", artist_alert: "alert", quote_follow_up: "follow", booking_confirmed: "confirmed", booking_reminder: "reminder" },
      testNumbers: [],
    },
  };
  // The queue's jobs, so a test decides when each one runs.
  const jobs: { job: MessageJob; at: Date }[] = [];
  const schedule: Schedule = async (_tx, job, at) => void jobs.push({ job, at });

  const { app, automations } = createApp(db, config, schedule);
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

  /* A browser with its own cookies. */
  function browser() {
    let cookie = "";
    return async (
      method: string,
      path: string,
      body?: unknown,
      headers: Record<string, string> = {},
    ) => {
      const response = await fetch(base + path, {
        method,
        headers: { "Content-Type": "application/json", cookie, ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const set = response.headers.getSetCookie()[0];
      if (set) cookie = set.split(";")[0]!;
      const data = (await response.json()) as any;
      return { status: response.status, data, setCookie: set ?? "" };
    };
  }

  async function signUp(phone: string, name: string) {
    const send = browser();
    const { data } = await send("POST", "/auth/verify-phone", {
      phone,
      proof: "123456",
    });
    const result = await send("POST", "/auth/signup", {
      ticket: data.ticket,
      name,
      city: "Mumbai",
      password: "correct-horse",
    });
    if (result.status !== 201) throw new Error(result.data.message);
    const me = await send("GET", "/me");
    return { send, slug: me.data.studio.slug as string };
  }

  return {
    base,
    jobs,
    automations,
    liveAutomations: createAutomations(db, { ...config, isDev: false }, schedule),
    pglite,
    browser,
    signUp,
    stop: async () => {
      server.closeAllConnections();
      server.close();
      await pglite.close();
    },
  };
}

export const tattooRequest = {
  idea: "Black and grey fern",
  placement: "Inner forearm",
  size: "5 to 10 cm",
  budget: "₹5,000 to ₹10,000",
  preferredDate: "",
  name: "Riya Sharma",
  phone: "98200 11122",
  adult: true,
};

/* Every call is a different day, so bookings never overlap by accident. */
let daysAhead = 10;
export const booking = (change = {}) => ({
  day: indiaDay(new Date(), (daysAhead += 1)),
  time: "16:00",
  minutes: 120,
  ...change,
});
