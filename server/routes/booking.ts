import { and, count, eq, gt } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import {
  clients,
  enquiries,
  enquiryEvents,
} from "../../database/schema.ts";
import type { Ai } from "../ai.ts";
import type { Alerts } from "../alerts.ts";
import type { Automations } from "../automations.ts";
import type { Config } from "../config.ts";
import { hasAnswers, hasExtras, withStudio, type Database } from "../db.ts";
import { HttpError, limiter, parse } from "../http.ts";
import { saveAnswers, savePickedStyle } from "../extras.ts";
import { clientPhone } from "../phone.ts";
import { findStudio, findWork, publicPage } from "../portfolio.ts";
import { REQUEST_QUESTIONS, type RequestAnswers } from "../request-answers.ts";
import { roomToken } from "../secrets.ts";
import { FROM_LINK } from "../sources.ts";
import { indiaDay } from "../time.ts";
import { findTattooStyle } from "../tattoo-styles.ts";
import { givePass } from "./room.ts";

const DAY_MS = 86_400_000;
const MAX_PER_DAY = 5;

const answer = (message: string, max = 60) =>
  z.string(message).trim().min(1, message).max(max, "That answer is too long.");

const choice = (wanted: keyof RequestAnswers) =>
  z.enum(["", ...REQUEST_QUESTIONS.find(({ name }) => name === wanted)!.options], "Choose one of the answers.").default("");

const request = z.object({
  firstTattoo: choice("firstTattoo"),
  coverUp: choice("coverUp"),
  colour: choice("colour"),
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
  photoId: z.union([z.literal(""), z.uuid()]).default(""),
  themeId: z
    .string()
    .refine((value) => value === "" || findTattooStyle(value) !== null, "Choose a tattoo style.")
    .default(""),
  // Only for the artist to know, so an unknown one is no reason to refuse.
  source: z.enum(FROM_LINK).catch("booking_link"),
  adult: z.literal(true, "You must be 18 or older to request a tattoo."),
});

const conversation = z.object({
  messages: z
    .array(z.object({ mine: z.boolean(), text: z.string().trim().min(1).max(1500) }))
    .min(1)
    .max(9)
    .refine(
      (list) => list.every(({ mine }, index) => mine === (index % 2 === 0)) && list.length % 2 === 1,
      "Ask a question.",
    ),
});

/* Public pages. Nothing here may return client data. */
export function bookingRoutes(db: Database, config: Config, automations: Automations, ai: Ai, alerts: Alerts) {
  const router = Router();

  router.get("/:slug", async (req, res) => {
    res.json({ ...(await publicPage(db, req.params.slug)), ai: ai.isOn() });
  });

  // A question for the assistant, with what was said before it.
  router.post("/:slug/ask", limiter(30, 60), async (req, res) => {
    const { messages } = parse(conversation, req.body);
    const studio = await findStudio(db, req.params.slug);
    const answer = await ai.ask(
      studio.id,
      await publicPage(db, studio.slug),
      messages.map(({ mine, text }) => ({ role: mine ? "user" : "assistant", content: text })),
    );
    res.json({ answer });
  });

  router.post("/:slug", limiter(30, 60), async (req, res) => {
    const studio = await findStudio(db, req.params.slug);

    // People never see this field. Bots fill it in, and think it worked.
    if (req.body?.website) {
      console.warn("A request was ignored as spam: the hidden field was filled in.");
      res.status(201).json({ ok: true });
      return;
    }
    const { name, phone, preferredDate, adult, photoId, themeId, firstTattoo, coverUp, colour, source, ...details } = parse(
      request,
      req.body,
    );

    const answers: RequestAnswers = Object.fromEntries(Object.entries({ firstTattoo, coverUp, colour }).filter(([, value]) => value));
    const hasAny = Object.keys(answers).length > 0;
    const canAnswer = hasAny && (await hasAnswers(db));
    // Until "npm run db:setup" ran, the answers go with the idea, so none is lost.
    if (hasAny && !canAnswer) {
      details.idea += `\n${REQUEST_QUESTIONS.flatMap(({ name, label }) => (answers[name] ? `${label}: ${answers[name]}` : [])).join(". ")}`;
    }
    const canPickStyle = themeId !== "" && (await hasExtras(db));
    const enquiryId = await withStudio(db, studio.id, async (tx) => {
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
          source,
          preferredDate: preferredDate || null,
          photoId: photoId ? await findWork(tx, studio.id, photoId) : null,
          adultConfirmed: adult,
        })
        .returning({ id: enquiries.id });
      if (canAnswer) await saveAnswers(tx, enquiry!.id, answers);
      if (canPickStyle) await savePickedStyle(tx, enquiry!.id, themeId);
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
      return enquiry!.id;
    });
    void alerts.news("request", studio.id, enquiryId);
    // This browser sent the request, so it can go straight into its room.
    const room = roomToken(studio.id, enquiryId, config.appSecret);
    givePass(res, room, config);
    res.status(201).json({ ok: true, room });
  });

  return router;
}
