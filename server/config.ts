import fs from "node:fs";

if (fs.existsSync(".env")) process.loadEnvFile(".env");

const read = (name: string) => process.env[name]?.trim() ?? "";

/* Only "npm run dev" passes --dev. The live site can never be in test mode. */
export const isDev = process.argv.includes("--dev");

export interface Config {
  isDev: boolean;
  appSecret: string;
  msg91: { authKey: string; widgetId: string; widgetToken: string };
}

export function loadConfig(): Config & { databaseUrl: string; port: number } {
  const required = ["DATABASE_URL", "APP_SECRET"];
  if (!isDev) {
    required.push("MSG91_AUTH_KEY", "MSG91_WIDGET_ID", "MSG91_WIDGET_TOKEN");
  }
  const missing = required.filter((name) => !read(name));
  if (missing.length) {
    throw new Error(`Missing in .env: ${missing.join(", ")}`);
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
  };
}
