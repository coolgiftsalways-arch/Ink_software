import fs from "node:fs";
import os from "node:os";

import { indianMobile } from "./phone.ts";

if (fs.existsSync(".env")) process.loadEnvFile(".env");

const read = (name: string) => process.env[name]?.trim() ?? "";

/* Only "npm run dev" passes --dev. The live site can never be in test mode. */
export const isDev = process.argv.includes("--dev");

export interface Config {
  isDev: boolean;
  appSecret: string;
  msg91: { authKey: string; widgetId: string; widgetToken: string };
  mail: { host: string; user: string; password: string; from: string }; // The owner's mailbox. From: an alias, or empty
  ai: { apiKey: string; model: string };
  razorpay: { keyId: string; keySecret: string }; // Empty: everything is free
  admin: { email: string; password: string }; // The login for /admin
  adminPhones: string[]; // Artists who may open /admin with their own login
  photoFolder: string; // Empty: photos stay in the database
  siteUrl: string; // For links in messages
  interakt: {
    apiKey: string;
    webhookSecret: string;
    templates: {
      request_received: string;
      artist_alert: string;
      quote_follow_up: string;
      booking_confirmed: string;
      booking_reminder: string;
      aftercare: string;
      review_request: string;
      plan_reminder: string; // To artists. The others belong to a request.
    };
    testNumbers: string[]; // "npm run dev" only sends to these.
  };
}

/* Codes by SMS. Without these and without a mailbox nobody can sign up or
   reset a password. Logging in still works. */
export const hasOtp = ({ msg91 }: Config) =>
  Boolean(msg91.authKey && msg91.widgetId && msg91.widgetToken);

export function loadConfig(): Config & { databaseUrl: string; port: number } {
  const missing = ["DATABASE_URL", "APP_SECRET"].filter((name) => !read(name));
  if (missing.length) {
    throw new Error(`Missing in .env or in the host's environment variables: ${missing.join(", ")}`);
  }
  const port = Number(read("PORT")) || 3000;
  return {
    isDev,
    databaseUrl: read("DATABASE_URL"),
    port,
    appSecret: read("APP_SECRET"),
    msg91: {
      authKey: read("MSG91_AUTH_KEY"),
      widgetId: read("MSG91_WIDGET_ID"),
      widgetToken: read("MSG91_WIDGET_TOKEN"),
    },
    mail: {
      host: read("MAIL_HOST") || "smtp.hostinger.com",
      user: read("MAIL_USER"),
      password: read("MAIL_PASSWORD"),
      from: read("MAIL_FROM"),
    },
    ai: {
      apiKey: read("ANTHROPIC_API_KEY"),
      model: read("AI_MODEL") || "claude-opus-5-6",
    },
    razorpay: { keyId: read("RAZORPAY_KEY_ID"), keySecret: read("RAZORPAY_KEY_SECRET") },
    admin: { email: read("ADMIN_EMAIL").toLowerCase(), password: read("ADMIN_PASSWORD") },
    adminPhones: read("ADMIN_PHONES").split(",").map(indianMobile).filter(Boolean),
    photoFolder: read("PHOTO_FOLDER").replace(/^~(?=\/|$)/, os.homedir()),
    siteUrl: (read("SITE_URL") || (isDev ? `http://localhost:${port}` : "https://inkconvention.com")).replace(/\/+$/, ""),
    interakt: {
      apiKey: read("INTERAKT_API_KEY"),
      webhookSecret: read("INTERAKT_WEBHOOK_SECRET"),
      templates: {
        request_received: read("TEMPLATE_REQUEST_RECEIVED"),
        artist_alert: read("TEMPLATE_ARTIST_ALERT"),
        quote_follow_up: read("TEMPLATE_QUOTE_FOLLOW_UP"),
        booking_confirmed: read("TEMPLATE_BOOKING_CONFIRMED"),
        booking_reminder: read("TEMPLATE_BOOKING_REMINDER"),
        aftercare: read("TEMPLATE_AFTERCARE"),
        review_request: read("TEMPLATE_REVIEW_REQUEST"),
        plan_reminder: read("TEMPLATE_PLAN_REMINDER"),
      },
      testNumbers: read("WHATSAPP_TEST_NUMBERS").split(",").map(indianMobile).filter(Boolean),
    },
  };
}
