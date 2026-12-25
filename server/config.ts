import fs from "node:fs";

import { indianMobile } from "./phone.ts";

if (fs.existsSync(".env")) process.loadEnvFile(".env");

const read = (name: string) => process.env[name]?.trim() ?? "";

/* Only "npm run dev" passes --dev. The live site can never be in test mode. */
export const isDev = process.argv.includes("--dev");

export interface Config {
  isDev: boolean;
  appSecret: string;
  msg91: { authKey: string; widgetId: string; widgetToken: string };
  ai: { apiKey: string; model: string };
  interakt: {
    apiKey: string;
    webhookSecret: string;
    templates: {
      request_received: string;
      artist_alert: string;
      quote_follow_up: string;
      booking_confirmed: string;
      booking_reminder: string;
    };
    testNumbers: string[]; // "npm run dev" only sends to these.
  };
}

/* Without these nobody can sign up or reset a password. Logging in still works. */
export const hasOtp = ({ msg91 }: Config) =>
  Boolean(msg91.authKey && msg91.widgetId && msg91.widgetToken);

export function loadConfig(): Config & { databaseUrl: string; port: number } {
  const missing = ["DATABASE_URL", "APP_SECRET"].filter((name) => !read(name));
  if (missing.length) {
    throw new Error(`Missing in .env or in the host's environment variables: ${missing.join(", ")}`);
  }
  return {
    isDev,
    databaseUrl: read("DATABASE_URL"),
    port: Number(read("PORT")) || 3000,
    appSecret: read("APP_SECRET"),
    msg91: {
      authKey: read("MSG91_AUTH_KEY"),
      widgetId: read("MSG91_WIDGET_ID"),
      widgetToken: read("MSG91_WIDGET_TOKEN"),
    },
    ai: {
      apiKey: read("ANTHROPIC_API_KEY"),
      model: read("AI_MODEL") || "claude-opus-5-6",
    },
    interakt: {
      apiKey: read("INTERAKT_API_KEY"),
      webhookSecret: read("INTERAKT_WEBHOOK_SECRET"),
      templates: {
        request_received: read("TEMPLATE_REQUEST_RECEIVED"),
        artist_alert: read("TEMPLATE_ARTIST_ALERT"),
        quote_follow_up: read("TEMPLATE_QUOTE_FOLLOW_UP"),
        booking_confirmed: read("TEMPLATE_BOOKING_CONFIRMED"),
        booking_reminder: read("TEMPLATE_BOOKING_REMINDER"),
      },
      testNumbers: read("WHATSAPP_TEST_NUMBERS").split(",").map(indianMobile).filter(Boolean),
    },
  };
}
