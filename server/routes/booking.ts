import { and, count, eq, gt } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import {
  clients,
  enquiries,
  enquiryEvents,
  studios,
} from "../../database/schema.ts";
import type { Automations } from "../automations.ts";
import { withStudio, type Database } from "../db.ts";
import { HttpError, limiter, parse } from "../http.ts";
import { clientPhone } from "../phone.ts";
import { indiaDay } from "../time.ts";

const DAY_MS = 86_400_000;
const MAX_PER_DAY = 5;

const answer = (message: string, max = 60) =>
  z.string(message).trim().min(1, message).max(max, "That answer is too long.");

const request = z.object({
  idea: answer("Describe your tattoo idea.", 1500),
  placement: answer("Tell us where on your body."),
  size: answer("Choose a size."),
  budget: answer("Choose a budget."),
  preferredDate: z
    .union([z.literal(""), z.iso.date("Choose a valid date.")])
    .default("")
    .refine((day) => !day || day >= indiaDay(), "Choose a date from today onwards."),
  name: answer("Enter your name.", 80),
  phone: z
    .unknown()
    .transform(clientPhone)
    .refine(Boolean, "Enter a valid WhatsApp number."),
  adult: z.literal(true, "You must be 18 or older to request a tattoo."),
});

/* Public pages. Nothing here may return client data. */
export function bookingRoutes(db: Database, automations: Automations) {
  const router = Router();

  async function findStudio(slug: unknown) {
    const [studio] = await db
      .select({ id: studios.id, name: studios.name, city: studios.city })
      .from(studios)
      .where(eq(studios.slug, String(slug).toLowerCase()));
    if (!studio) throw new HttpError(404, "This booking page doesn’t exist.");
    return studio;
  }

  router.get("/:slug", async (req, res) => {
    const { name, city } = await findStudio(req.params.slug);
    res.json({ name, city });
  });

  router.post("/:slug", limiter(30, 60), async (req, res) => {
    const studio = await findStudio(req.params.slug);

    // People never see this field. Bots fill it in, and think it worked.
    if (req.body?.website) {
      res.status(201).json({ ok: true });
      return;
    }
    const { name, phone, preferredDate, adult, ...details } = parse(
      request,
      req.body,
    );

    await withStudio(db, studio.id, async (tx) => {
      // A known number keeps its saved name: strangers can't rename clients.
      await tx
        .insert(clients)
        .values({ studioId: studio.id, name, phone })
        .onConflictDoNothing({ target: [clients.studioId, clients.phone] });
      // The lock makes two requests at the same moment count one by one.
      const [client] = await tx
        .select({ id: clients.id, name: clients.name })
        .from(clients)
        .where(eq(clients.phone, phone))
        .for("update");
      if (!client) throw new Error("Client was not saved.");

      const [recent] = await tx
        .select({ total: count() })
        .from(enquiries)
        .where(
          and(
            eq(enquiries.clientId, client.id),
            gt(enquiries.createdAt, new Date(Date.now() - DAY_MS)),
          ),
        );
      if ((recent?.total ?? 0) >= MAX_PER_DAY) {
        throw new HttpError(
          429,
          "You’ve sent several requests today. The artist will reply to you soon.",
        );
      }

      const [enquiry] = await tx
        .insert(enquiries)
        .values({
          ...details,
          studioId: studio.id,
          clientId: client.id,
          source: "booking_link",
          preferredDate: preferredDate || null,
          adultConfirmed: adult,
        })
        .returning({ id: enquiries.id });
      await tx.insert(enquiryEvents).values({
        studioId: studio.id,
        enquiryId: enquiry!.id,
        toStatus: "new",
      });
      await automations.onRequest(tx, {
        studioId: studio.id,
        studioName: studio.name,
        enquiryId: enquiry!.id,
        clientId: client.id,
        clientName: client.name,
        idea: details.idea,
        budget: details.budget,
      });
    });
    res.status(201).json({ ok: true });
  });

  return router;
}
