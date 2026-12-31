import { eq, sql } from "drizzle-orm";

import { enquiries, portfolios, quotes } from "../database/schema.ts";
import { hasExtras, type Database } from "./db.ts";
import { HttpError } from "./http.ts";
import type { QuoteDetails } from "./quote-details.ts";
import type { RequestAnswers } from "./request-answers.ts";

/* What the artist can add to their page since looks 1 and 2. These columns are
   not in database/schema.ts, because then every new request and every saved page
   would fail until "npm run db:setup" added them. Read as JSON, a column that
   isn't there yet is simply empty. */
export interface Extras {
  heroTitle: string;
  heroText: string;
  contactPhone: string; // A business number, never the login phone
  contactEmail: string;
  awards: { title: string; year: string }[];
}

const column = (name: string) => sql<string | null>`to_jsonb(portfolios) ->> ${name}`;

export async function readExtras(tx: Database, studioId: string): Promise<Extras> {
  const [row] = await tx
    .select({
      heroTitle: column("hero_title"),
      heroText: column("hero_text"),
      contactPhone: column("contact_phone"),
      contactEmail: column("contact_email"),
      awards: sql<Extras["awards"] | null>`to_jsonb(portfolios) -> 'awards'`,
    })
    .from(portfolios)
    .where(eq(portfolios.studioId, studioId));
  return {
    heroTitle: row?.heroTitle ?? "",
    heroText: row?.heroText ?? "",
    contactPhone: row?.contactPhone ?? "",
    contactEmail: row?.contactEmail ?? "",
    awards: row?.awards ?? [],
  };
}

export const writeExtras = (tx: Database, studioId: string, extras: Extras) =>
  tx.execute(sql`UPDATE portfolios SET hero_title = ${extras.heroTitle}, hero_text = ${extras.heroText},
    contact_phone = ${extras.contactPhone}, contact_email = ${extras.contactEmail},
    awards = ${JSON.stringify(extras.awards)}::jsonb WHERE studio_id = ${studioId}`);

/* The tattoo style a client picked (tattoo-styles.ts). */
export const pickedStyle = sql<string | null>`to_jsonb(${enquiries}) ->> 'theme_id'`;
export const savePickedStyle = (tx: Database, enquiryId: string, themeId: string) =>
  tx.execute(sql`UPDATE enquiries SET theme_id = ${themeId} WHERE id = ${enquiryId}`);

/* Answers to the extra questions (request-answers.ts). */
export const requestAnswers = sql<RequestAnswers | null>`to_jsonb(${enquiries}) -> 'answers'`;
export const saveAnswers = (tx: Database, enquiryId: string, answers: RequestAnswers) =>
  tx.execute(sql`UPDATE enquiries SET answers = ${JSON.stringify(answers)}::jsonb WHERE id = ${enquiryId}`);

/* The advance, sittings and terms of a quote (quote-details.ts). */
export const quoteDetails = sql<QuoteDetails | null>`to_jsonb(${quotes}) -> 'details'`;
export const saveQuoteDetails = (tx: Database, quoteId: string, details: QuoteDetails) =>
  tx.execute(sql`UPDATE quotes SET details = ${JSON.stringify(details)}::jsonb WHERE id = ${quoteId}`);

export async function needExtras(db: Database) {
  if (!(await hasExtras(db))) throw new HttpError(503, "This part of your page is almost ready. Please try again later.");
}
