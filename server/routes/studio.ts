import { and, asc, count, desc, eq, lt } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import {
  auditLog,
  clients,
  enquiries,
  enquiryEvents,
  enquiryStatus,
  studios,
} from "../../database/schema.ts";
import { withStudio, type Database } from "../db.ts";
import { HttpError, parse } from "../http.ts";
import { studioDetails } from "./auth.ts";

const PAGE_SIZE = 30;

const listQuery = z.object({
  status: z.enum(enquiryStatus.enumValues).optional(),
  before: z.iso.datetime().optional(),
});

/* Quotes and bookings get their own steps later. */
const statusChange = z.object({
  status: z.enum(["new", "declined"], "That change isn’t possible."),
});

/* Everything here belongs to the studio that is logged in. */
export function studioRoutes(db: Database) {
  const router = Router();

  router.get("/me", async (req, res) => {
    const [studio] = await db
      .select({ name: studios.name, city: studios.city, slug: studios.slug })
      .from(studios)
      .where(eq(studios.id, req.session.studioId));
    res.json({ studio });
  });

  router.patch("/studio", async (req, res) => {
    const { studioId, userId } = req.session;
    const details = parse(z.object(studioDetails), req.body);
    const [studio] = await withStudio(db, studioId, async (tx) => {
      await tx
        .insert(auditLog)
        .values({ studioId, userId, action: "changed_studio_details" });
      return tx
        .update(studios)
        .set(details)
        .where(eq(studios.id, studioId))
        .returning({ name: studios.name, city: studios.city, slug: studios.slug });
    });
    res.json({ studio });
  });

  /* The database adds "only this studio" to every query below by itself.
     The studioId checks say the same thing again, on purpose. */

  router.get("/enquiries", async (req, res) => {
    const { studioId } = req.session;
    const { status, before } = parse(listQuery, req.query);

    const result = await withStudio(db, studioId, async (tx) => {
      const rows = await tx
        .select({
          id: enquiries.id,
          status: enquiries.status,
          idea: enquiries.idea,
          budget: enquiries.budget,
          createdAt: enquiries.createdAt,
          clientName: clients.name,
        })
        .from(enquiries)
        .innerJoin(clients, eq(clients.id, enquiries.clientId))
        .where(
          and(
            eq(enquiries.studioId, studioId),
            status && eq(enquiries.status, status),
            before ? lt(enquiries.createdAt, new Date(before)) : undefined,
          ),
        )
        .orderBy(desc(enquiries.createdAt))
        .limit(PAGE_SIZE + 1);
      const totals = await tx
        .select({ status: enquiries.status, total: count() })
        .from(enquiries)
        .where(eq(enquiries.studioId, studioId))
        .groupBy(enquiries.status);
      return { rows, totals };
    });

    res.json({
      enquiries: result.rows.slice(0, PAGE_SIZE),
      hasMore: result.rows.length > PAGE_SIZE,
      counts: Object.fromEntries(
        result.totals.map((row) => [row.status, row.total]),
      ),
    });
  });

  async function readEnquiry(tx: Database, studioId: string, id: string) {
    const [enquiry] = await tx
      .select({
        id: enquiries.id,
        status: enquiries.status,
        idea: enquiries.idea,
        placement: enquiries.placement,
        size: enquiries.size,
        budget: enquiries.budget,
        preferredDate: enquiries.preferredDate,
        createdAt: enquiries.createdAt,
        clientName: clients.name,
        clientPhone: clients.phone,
      })
      .from(enquiries)
      .innerJoin(clients, eq(clients.id, enquiries.clientId))
      .where(and(eq(enquiries.studioId, studioId), eq(enquiries.id, id)));
    if (!enquiry) throw new HttpError(404, "This enquiry doesn’t exist.");
    const events = await tx
      .select({
        id: enquiryEvents.id,
        toStatus: enquiryEvents.toStatus,
        createdAt: enquiryEvents.createdAt,
      })
      .from(enquiryEvents)
      .where(
        and(
          eq(enquiryEvents.studioId, studioId),
          eq(enquiryEvents.enquiryId, id),
        ),
      )
      .orderBy(asc(enquiryEvents.createdAt));
    return { ...enquiry, events };
  }

  const enquiryId = (value: unknown) => {
    const id = z.uuid().safeParse(value);
    if (!id.success) throw new HttpError(404, "This enquiry doesn’t exist.");
    return id.data;
  };

  router.get("/enquiries/:id", async (req, res) => {
    const { studioId } = req.session;
    const id = enquiryId(req.params.id);
    res.json({
      enquiry: await withStudio(db, studioId, (tx) =>
        readEnquiry(tx, studioId, id),
      ),
    });
  });

  router.patch("/enquiries/:id", async (req, res) => {
    const { studioId, userId } = req.session;
    const id = enquiryId(req.params.id);
    const { status } = parse(statusChange, req.body);
    const from = status === "declined" ? "new" : "declined";

    const enquiry = await withStudio(db, studioId, async (tx) => {
      const changed = await tx
        .update(enquiries)
        .set({ status })
        .where(
          and(
            eq(enquiries.studioId, studioId),
            eq(enquiries.id, id),
            eq(enquiries.status, from),
          ),
        )
        .returning({ id: enquiries.id });
      if (changed.length) {
        await tx.insert(enquiryEvents).values({
          studioId,
          enquiryId: id,
          userId,
          fromStatus: from,
          toStatus: status,
        });
      }
      return readEnquiry(tx, studioId, id);
    });
    res.json({ enquiry });
  });

  return router;
}
