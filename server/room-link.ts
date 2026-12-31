import { sql } from "drizzle-orm";

import type { Database } from "./db.ts";
import { HttpError } from "./http.ts";

/* A client's private link ends when nothing happened for this long. */
export const LINK_DAYS = 180;

/* Which link of a room works now, and whether it still does. The columns are
   read as JSON, so this also works before "npm run db:setup" added them. */
export async function readLink(tx: Database, studioId: string, enquiryId: string) {
  const { rows } = (await tx.execute(sql`
    SELECT coalesce((to_jsonb(r) ->> 'link_no')::int, 0) AS number,
      greatest(
        e.created_at,
        (to_jsonb(r) ->> 'link_made_at')::timestamptz,
        (SELECT max(p.created_at) FROM room_posts p WHERE p.studio_id = e.studio_id AND p.enquiry_id = e.id),
        (SELECT max(v.created_at) FROM enquiry_events v WHERE v.studio_id = e.studio_id AND v.enquiry_id = e.id),
        (SELECT a.ends_at FROM appointments a WHERE a.studio_id = e.studio_id AND a.enquiry_id = e.id)
      ) < now() - make_interval(days => ${LINK_DAYS}::int) AS ended
    FROM enquiries e
    LEFT JOIN rooms r ON r.studio_id = e.studio_id AND r.enquiry_id = e.id
    WHERE e.studio_id = ${studioId} AND e.id = ${enquiryId}`)) as unknown as { rows: { number: number; ended: boolean }[] };
  return rows[0] ? { number: Number(rows[0].number), hasEnded: rows[0].ended } : { number: 0, hasEnded: false };
}

/* Stops a link that was switched off or is too old. */
export async function checkLink(tx: Database, place: { studioId: string; enquiryId: string; link: number }) {
  const { number, hasEnded } = await readLink(tx, place.studioId, place.enquiryId);
  if (number !== place.link) throw new HttpError(410, "This link was switched off. Ask your artist for the new one.");
  if (hasEnded) throw new HttpError(410, "This link has ended, because nothing happened here for a long time. Ask your artist for a new one.");
}

/* The old link stops at once, for everybody who has it. */
export const renewLink = (tx: Database, studioId: string, enquiryId: string) =>
  tx.execute(sql`UPDATE rooms SET link_no = link_no + 1, link_made_at = now(), wrong_tries = 0
    WHERE studio_id = ${studioId} AND enquiry_id = ${enquiryId}`);
