/*
  Alerts on the artist's phone or computer, also when Ink Convention is closed.
  Browsers use web push, the phone app uses Expo's service.
*/
import { createECDH, createHmac } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { sendNotification } from "web-push";
import { z } from "zod";

import { alertDevices, clients, enquiries } from "../database/schema.ts";
import type { Config } from "./config.ts";
import { isReady, withStudio, type Database } from "./db.ts";

export interface Alert {
  title: string;
  body: string;
  url: string;
  tag: string; // A newer alert with the same tag takes its place
}
type Device = Pick<typeof alertDevices.$inferSelect, "kind" | "address" | "keys">;
export type Push = (device: Device, alert: Alert) => Promise<"sent" | "gone">;

/* The server sends to this address, so it has to be a real push service. */
const PUSH_HOSTS = /^(fcm\.googleapis\.com|[\w.-]+\.push\.services\.mozilla\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/;

export const deviceForm = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("web"),
    address: z.url().max(1000).refine((address) => {
      const { protocol, hostname, port } = new URL(address);
      return protocol === "https:" && !port && PUSH_HOSTS.test(hostname);
    }, "This browser can’t get alerts."),
    keys: z.object({ p256dh: z.string().regex(/^[\w-]{87}=?$/), auth: z.string().regex(/^[\w-]{22}(==)?$/) }),
  }),
  z.object({
    kind: z.literal("app"),
    address: z.string().regex(/^Expo(nent)?PushToken\[[\w-]{10,100}\]$/),
    keys: z.null().default(null),
  }),
], "This device can’t get alerts.");

/* Made from APP_SECRET, so there is nothing extra to set up. */
export function pushKeys(appSecret: string) {
  const pair = createECDH("prime256v1");
  pair.setPrivateKey(createHmac("sha256", appSecret).update("web-push").digest());
  return {
    publicKey: pair.getPublicKey("base64url"),
    privateKey: pair.getPrivateKey().toString("base64url").padStart(43, "A"),
  };
}

const realPush = (config: Config): Push => {
  const vapidDetails = { subject: "https://inkconvention.com", ...pushKeys(config.appSecret) };
  return async ({ kind, address, keys }, alert) => {
    if (kind === "web") {
      try {
        await sendNotification({ endpoint: address, keys: keys! }, JSON.stringify(alert), {
          vapidDetails,
          TTL: 86_400,
          urgency: "high",
          timeout: 15_000,
        });
        return "sent";
      } catch (error) {
        if ([403, 404, 410].includes((error as { statusCode?: number }).statusCode ?? 0)) return "gone";
        throw error;
      }
    }
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: address,
        title: alert.title,
        body: alert.body,
        data: { url: alert.url },
        priority: "high",
        channelId: "default",
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const { data } = (await response.json()) as { data?: { status: string; message?: string; details?: { error?: string } } };
    if (data?.details?.error === "DeviceNotRegistered") return "gone";
    if (data?.status !== "ok") throw new Error(data?.message ?? `Expo said ${response.status}`);
    return "sent";
  };
};

const NEWS: Record<string, (name: string) => string> = {
  request: (name) => `New request from ${name}`,
  text: (name) => `New message from ${name}`,
  photo: (name) => `${name} sent a photo`,
  approved: (name) => `${name} approved your design`,
  change: (name) => `${name} wants a change to the design`,
  paid: (name) => `${name} says the deposit is paid`,
  move: (name) => `${name} asks for a new date`,
  cancelled: (name) => `${name} cancelled the booking`,
  consent: (name) => `${name} signed the consent form`,
  review: (name) => `${name} wrote a review`,
};

export function createAlerts(db: Database, config: Config, push: Push = realPush(config)) {
  async function send(studioId: string, alert: Alert) {
    const devices = await db.select().from(alertDevices).where(eq(alertDevices.studioId, studioId));
    let sent = 0;
    await Promise.all(
      devices.map(async (device) => {
        try {
          if ((await push(device, alert)) === "gone") {
            await db.delete(alertDevices).where(eq(alertDevices.id, device.id));
          } else sent += 1;
        } catch (error) {
          console.error("Alert:", (error as Error).message);
        }
      }),
    );
    return sent;
  }

  return {
    publicKey: pushKeys(config.appSecret).publicKey,
    send,

    /* A client did something. Nobody waits for this, and it can't break what
       the client did. It says who, never what they wrote. */
    async news(kind: string, studioId: string, enquiryId: string) {
      try {
        if (!NEWS[kind] || !(await isReady(db))) return;
        const [client] = await withStudio(db, studioId, (tx) =>
          tx
            .select({ name: clients.name })
            .from(enquiries)
            .innerJoin(clients, eq(clients.id, enquiries.clientId))
            .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, enquiryId))),
        );
        if (!client) return;
        const isChat = ["text", "photo", "approved", "change", "paid"].includes(kind);
        await send(studioId, {
          title: NEWS[kind](client.name.trim().split(/\s+/)[0]!.slice(0, 30)),
          body: "Tap to open it.",
          url: kind === "review" ? "/reviews" : `/${isChat ? "inbox" : "enquiries"}/${enquiryId}`,
          tag: `${isChat ? "chat" : kind}-${enquiryId}`,
        });
      } catch (error) {
        console.error("Alert:", (error as Error).message);
      }
    },
  };
}

export type Alerts = ReturnType<typeof createAlerts>;
