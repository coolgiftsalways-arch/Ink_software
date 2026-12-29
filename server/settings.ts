/*
  Everything the owner changes in the admin panel, so nobody has to touch the
  code or the host's settings. One row for each part. Keys and the admin's own
  login are encrypted with APP_SECRET, and never go back to a browser.

  The host's settings still count for whatever the panel leaves empty.
*/
import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { and, eq, notLike } from "drizzle-orm";
import { z } from "zod";

import { ownerSettings } from "../database/schema.ts";
import { MIN_PASSWORD } from "./admin-login.ts";
import { hasOtp, type Config } from "./config.ts";
import { asAdmin, hasSettings, type Database } from "./db.ts";
import { HttpError, parse } from "./http.ts";
import { indianMobile } from "./phone.ts";
import { lock, serverId, unlock } from "./razorpay-keys.ts";
import { applySite, HOME_PHOTOS, saved, type SavedSite } from "./site.ts";
import { THEME_IDS } from "./themes.ts";

const words = (name: string, most: number) => z.string(`Enter ${name}.`).trim().min(1, `Enter ${name}.`).max(most, `Make ${name} shorter.`);
const optional = (most: number) => z.string().trim().max(most, "That text is too long.").default("");
const https = (message: string) => z.string().trim().max(300).refine((text) => /^https:\/\/[^\s/]+\.[^\s]+$/.test(text) && URL.canParse(text), message);
const rupees = (name: string) => z.coerce.number(`Enter ${name}.`).int("Use whole rupees.").min(1, `Enter ${name}.`).max(1_00_000, "That price is too high.").transform((price) => price * 100);

/* Seen by everybody. */
export const PUBLIC_FORMS = {
  prices: z.object({
    month: rupees("the monthly price"),
    year: rupees("the yearly price"),
    trialDays: z.coerce.number("Enter the free days.").int("Use whole days.").min(1, "Give at least 1 free day.").max(365, "Give at most 365 free days."),
  }).refine(({ month, year }) => year <= month * 12, "A year should not cost more than 12 months."),
  contact: z.object({
    email: z.email("Enter the email address."),
    phone: z.string().refine((text) => indianMobile(text), "Enter a mobile number of 10 digits.").transform((text) => indianMobile(text).replace(/^91(\d{5})(\d{5})$/, "+91 $1 $2")),
    whatsapp: https("Enter the WhatsApp link. It starts with https://"),
    street: words("the street", 160),
    city: words("the city", 60),
    region: words("the state", 60),
    postcode: z.string().trim().regex(/^\d{6}$/, "A PIN code has 6 digits."),
    profiles: z.array(https("Every link starts with https://")).max(8, "Add at most 8 links."),
  }),
  notice: z.object({
    text: optional(200),
    link: z.string().trim().max(300).refine((text) => !text || /^\/(?![/\\])\S*$/.test(text) || https("").safeParse(text).success, "The link starts with https:// or with /").default(""),
    where: z.enum(["site", "artists", "both"]),
  }),
  home: z.object({ headline: words("the headline", 80), words: words("the line of words", 60), about: words("the text", 300) }),
  signUp: z.object({ isOpen: z.boolean(), text: optional(200) }),
  looks: z.object({
    hidden: z.array(z.enum(THEME_IDS)).refine((hidden) => new Set(hidden).size < THEME_IDS.length, "Leave at least one theme on."),
  }),
};
export type PublicPart = keyof typeof PUBLIC_FORMS;
export const isPublicPart = (name: string): name is PublicPart => Object.hasOwn(PUBLIC_FORMS, name);

const key = z.string().trim().max(500).regex(/^\S*$/, "A key has no spaces in it. Copy it again.").default("");
const template = z.string().trim().max(100).regex(/^[\w-]*$/, "A template’s name has only letters, numbers and _.").default("");
const TEMPLATES = ["request_received", "artist_alert", "quote_follow_up", "booking_confirmed", "booking_reminder", "aftercare", "review_request", "plan_reminder"] as const;

/* An empty key means: keep the one from before. */
export const CONNECTION_FORMS = {
  whatsapp: z.object({ apiKey: key, webhookSecret: key, templates: z.object(Object.fromEntries(TEMPLATES.map((name) => [name, template])) as Record<(typeof TEMPLATES)[number], typeof template>) }),
  ai: z.object({ apiKey: key, model: z.string().regex(/^claude-[\w.-]{3,60}$/, "Choose a model.") }),
  otp: z.object({ authKey: key, widgetId: key, widgetToken: key }),
};
export type Connection = keyof typeof CONNECTION_FORMS;
export const isConnection = (name: string): name is Connection => Object.hasOwn(CONNECTION_FORMS, name);
type Connections = { [Name in Connection]: z.infer<(typeof CONNECTION_FORMS)[Name]> };
interface AdminLogin { email: string; password: string; host: string }

const orElse = <T extends Record<string, string>>(own: Partial<T> | undefined, host: T) =>
  Object.fromEntries(Object.entries(host).map(([name, value]) => [name, own?.[name as keyof T] || value])) as T;

async function checkAi(apiKey: string, model: string) {
  try {
    await new Anthropic({ apiKey, timeout: 15_000, maxRetries: 1 }).models.retrieve(model);
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new HttpError(400, "Claude doesn’t accept this key. Copy it again.");
    if (error instanceof Anthropic.NotFoundError) throw new HttpError(400, "This key can’t use that model. Choose another one.");
    console.error("AI:", (error as Error).message);
    throw new HttpError(502, "Claude isn’t answering, so the key can’t be checked. Try again in a minute.");
  }
}

export function createSettings(db: Database, config: Config) {
  const server = serverId(config);
  // What the host says. `config` itself always has what counts now.
  const host = structuredClone({ whatsapp: config.interakt, ai: config.ai, otp: config.msg91, admin: config.admin });
  // A new login in the host's settings beats the one from the panel, so a
  // forgotten password never locks the owner out.
  const hostLogin = createHash("sha256").update(JSON.stringify([config.appSecret, host.admin.email, host.admin.password])).digest("hex");
  let own: Partial<Connections> = {};
  let ownAdmin: AdminLogin | undefined;

  function use() {
    Object.assign(config.interakt, orElse({ apiKey: own.whatsapp?.apiKey, webhookSecret: own.whatsapp?.webhookSecret }, { apiKey: host.whatsapp.apiKey, webhookSecret: host.whatsapp.webhookSecret }));
    Object.assign(config.interakt.templates, orElse(own.whatsapp?.templates, host.whatsapp.templates));
    Object.assign(config.ai, orElse(own.ai, host.ai));
    Object.assign(config.msg91, orElse(own.otp, host.otp));
    const { email, password } = ownAdmin?.host === hostLogin ? ownAdmin : host.admin;
    Object.assign(config.admin, { email, password });
  }

  async function load() {
    if (!(await hasSettings(db))) return;
    const rows = await asAdmin(db, (tx) =>
      tx.select({ name: ownerSettings.name, value: ownerSettings.value }).from(ownerSettings).where(and(eq(ownerSettings.server, server), notLike(ownerSettings.name, "photo-%"))),
    );
    const site: SavedSite = {};
    const secret: Record<string, unknown> = {};
    for (const { name, value } of rows) {
      if (name.startsWith("key-")) secret[name.slice(4)] = JSON.parse(unlock(config, value));
      else Object.assign(site, { [name]: JSON.parse(value) });
    }
    const { admin, ...connections } = secret as Partial<Connections> & { admin?: AdminLogin };
    own = connections;
    ownAdmin = admin;
    applySite(site);
    use();
  }

  /* Without a value: back to how it was. */
  async function write(name: string, value?: string) {
    if (!(await hasSettings(db))) throw new HttpError(503, "First run npm run db:setup on your computer. It adds the new table.");
    await asAdmin(db, async (tx) => {
      const row = and(eq(ownerSettings.server, server), eq(ownerSettings.name, name));
      if (value === undefined) return void (await tx.delete(ownerSettings).where(row));
      await tx
        .insert(ownerSettings)
        .values({ server, name, value })
        .onConflictDoUpdate({ target: [ownerSettings.server, ownerSettings.name], set: { value, savedAt: new Date() } });
    });
  }

  async function change(name: string, value?: string) {
    await write(name, value);
    await load();
    console.log(`Admin: "${name}" was ${value === undefined ? "reset" : "changed"}`);
  }

  return {
    load,
    isReady: () => hasSettings(db),

    savePublic: (name: PublicPart, body: unknown) => change(name, JSON.stringify(parse<unknown>(PUBLIC_FORMS[name], body))),
    /* Back to how it was before the panel. */
    reset: (name: PublicPart | Connection) => change(isPublicPart(name) ? name : `key-${name}`),

    async saveConnection(name: Connection, body: unknown) {
      const value = parse<object>(CONNECTION_FORMS[name], body);
      await load(); // Another copy of the site may have changed it
      const old = own[name] as Record<string, unknown> | undefined;
      const next: Record<string, unknown> = { ...value } as Record<string, unknown>;
      for (const field of ["apiKey", "webhookSecret", "authKey", "widgetToken"]) {
        if (field in next && !next[field]) next[field] = old?.[field] ?? "";
      }
      if (name === "ai") {
        const apiKey = (next.apiKey as string) || host.ai.apiKey;
        if (!apiKey) throw new HttpError(400, "Enter the API key.");
        await checkAi(apiKey, next.model as string);
      }
      if (name === "whatsapp" && !next.apiKey && !host.whatsapp.apiKey) throw new HttpError(400, "Enter the API key.");
      if (name === "otp" && ["authKey", "widgetId", "widgetToken"].some((field) => !next[field] && !host.otp[field as keyof typeof host.otp])) {
        throw new HttpError(400, "Enter all three. Sign-up only works with all of them.");
      }
      await change(`key-${name}`, lock(config, JSON.stringify(next)));
    },

    saveLogin: (email: string, password: string) =>
      change("key-admin", lock(config, JSON.stringify({ email, password, host: hostLogin } satisfies AdminLogin))),

    async savePhoto(place: number, data?: Buffer) {
      const photos = { ...saved.photos };
      if (data) photos[place] = Date.now();
      else delete photos[place];
      await write(`photo-${place}`, data?.toString("base64"));
      await change("photos", JSON.stringify(photos));
    },
    async readPhoto(place: number) {
      if (!saved.photos?.[place] || place > HOME_PHOTOS) return undefined;
      const [row] = await asAdmin(db, (tx) =>
        tx.select({ value: ownerSettings.value }).from(ownerSettings).where(and(eq(ownerSettings.server, server), eq(ownerSettings.name, `photo-${place}`))),
      );
      return row && Buffer.from(row.value, "base64");
    },

    /* For the panel. Says which keys are there, never what they are. */
    view: () => ({
      whatsapp: {
        isFromPanel: Boolean(own.whatsapp),
        isReady: Boolean(config.interakt.apiKey),
        hasWebhookSecret: Boolean(config.interakt.webhookSecret),
        templates: { ...config.interakt.templates },
        webhook: `${config.siteUrl}/api/webhooks/interakt`,
      },
      ai: { isFromPanel: Boolean(own.ai), isReady: Boolean(config.ai.apiKey), model: config.ai.model },
      otp: { isFromPanel: Boolean(own.otp), isReady: hasOtp(config), widgetId: config.msg91.widgetId },
      login: { email: config.admin.email, isFromPanel: ownAdmin?.host === hostLogin, minPassword: MIN_PASSWORD },
    }),
  };
}
export type Settings = ReturnType<typeof createSettings>;
