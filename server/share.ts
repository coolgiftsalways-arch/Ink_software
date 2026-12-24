import type { Database } from "./db.ts";
import { HttpError } from "./http.ts";
import { publicPage } from "./portfolio.ts";

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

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
  const meta = (name: string, value: string) =>
    `<meta ${name.startsWith("og:") ? "property" : "name"}="${name}" content="${escape(value)}" />`;
  const tags = [
    `<link rel="canonical" href="${escape(url)}" />`,
    meta("description", text),
    meta("og:type", "profile"),
    meta("og:title", title),
    meta("og:description", text),
    meta("og:url", url),
    ...(image
      ? [
          meta("og:image", `${origin}/api/book/${page.slug}/photos/${image}/large.jpg`),
          meta("twitter:card", "summary_large_image"),
        ]
      : []),
  ];
  // Functions, because a $ in a name has a special meaning in replace().
  return html
    .replace(/<meta name="robots"[^>]*>/, () => tags.join("\n    "))
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title)}</title>`);
}
