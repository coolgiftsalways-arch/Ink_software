import type { Database } from "./db.ts";
import { HttpError } from "./http.ts";
import { publicPage } from "./portfolio.ts";

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const metaTag = (name: string, value: string) =>
  `<meta ${name.startsWith("og:") ? "property" : "name"}="${name}" content="${escape(value)}" />`;

// Functions, because a $ in a name has a special meaning in replace().
const withTags = (html: string, title: string, tags: string[]) =>
  html
    .replace(/<meta name="robots"[^>]*>/, () => tags.join("\n    "))
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title)}</title>`);

/* The pages Google may show, unlike the ones behind the login. */
export const SITE_PAGES: Record<string, { title: string; text: string }> = {
  "/": {
    title: "Ink Convention",
    text: "Your own page, requests, bookings and designs on your client’s skin. For tattoo artists.",
  },
  "/about": {
    title: "About | Ink Convention",
    text: "Ink Convention brings tattoo artists and the people who love their work together.",
  },
  "/artists": {
    title: "Find a tattoo artist | Ink Convention",
    text: "Search tattoo artists by city and style, see their work and send a request. No login needed.",
  },
  "/privacy-policy": {
    title: "Privacy Policy | Ink Convention",
    text: "What Ink Convention collects, why, and what you can do about it.",
  },
  "/data-deletion": {
    title: "Data Deletion | Ink Convention",
    text: "How to ask Ink Convention to delete your personal information.",
  },
  "/refund-policy": {
    title: "Refund Policy | Ink Convention",
    text: "Refunds for the plans for tattoo artists.",
  },
  "/terms": {
    title: "Terms of Service | Ink Convention",
    text: "The rules for using Ink Convention.",
  },
};

export function siteHtml(origin: string, path: string, html: string) {
  const { title, text } = SITE_PAGES[path]!;
  return withTags(html, title, [
    `<link rel="canonical" href="${escape(origin + path)}" />`,
    metaTag("description", text),
    metaTag("og:type", "website"),
    metaTag("og:title", title),
    metaTag("og:description", text),
    metaTag("og:url", origin + path),
    metaTag("og:image", `${origin}/cover.jpg`),
    metaTag("twitter:card", "summary_large_image"),
  ]);
}

/* Adds the artist's name and photo to the page, so the link looks good in
   WhatsApp and Google can find the artist. */
export async function artistHtml(db: Database, slug: string, origin: string, html: string) {
  let page: Awaited<ReturnType<typeof publicPage>>;
  try {
    page = await publicPage(db, slug);
  } catch (error) {
    if (error instanceof HttpError) return html; // The page itself explains it.
    throw error;
  }
  const url = `${origin}/book/${page.slug}`;
  const title = `${page.name}, tattoo artist in ${page.city}`;
  const about = page.bio.replace(/\s+/g, " ").trim();
  const text = about
    ? about.length > 155 ? `${about.slice(0, 154).trimEnd()}…` : about
    : `See the work of ${page.name} and request a tattoo.`;
  const image = page.photos[0]?.id ?? page.profilePhotoId;
  const tags = [
    `<link rel="canonical" href="${escape(url)}" />`,
    metaTag("description", text),
    metaTag("og:type", "profile"),
    metaTag("og:title", title),
    metaTag("og:description", text),
    metaTag("og:url", url),
    ...(image
      ? [
          metaTag("og:image", `${origin}/api/book/${page.slug}/photos/${image}/large.jpg`),
          metaTag("twitter:card", "summary_large_image"),
        ]
      : []),
  ];
  return withTags(html, title, tags);
}
