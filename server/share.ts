import { HOME_TITLE } from "./company.ts";
import type { publicPage } from "./portfolio.ts";
import { trialDays } from "./prices.ts";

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
    title: HOME_TITLE,
    text: "Your own page, requests, bookings and designs on your client’s skin. For tattoo artists.",
  },
  "/about": {
    title: "About | Ink Convention",
    text: "Ink Convention brings tattoo artists and the people who love their work together.",
  },
  "/contact": {
    title: "Contact | Ink Convention",
    text: "Email, phone, WhatsApp and office address of Ink Convention.",
  },
  "/signup": {
    title: "Join as a tattoo artist | Ink Convention",
    get text() { return `Make your own page in a few minutes. Free for ${trialDays()} days, without a card.`; },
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

/* Text inside a <script>. A name with "</script>" in it can't end it. */
const json = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");

/* What the browser shows before any JavaScript runs, and what search engines
   and AI agents read. `start` is what the page already knows, by API address. */
export interface Drawn {
  body: string;
  start: Record<string, unknown>;
}

export function withContent(html: string, { body, start }: Drawn, structured?: unknown) {
  const head = structured ? `<script type="application/ld+json">${json(structured)}</script>` : "";
  const data = Object.keys(start).length ? `<script type="application/json" id="start">${json(start)}</script>` : "";
  return html
    .replace("</head>", () => `  ${head}\n  </head>`)
    .replace('<div id="root"></div>', () => `<div id="root" data-drawn>${body}</div>${data}`);
}

/* What a page loads (filesOf in routes/pages.ts). The browser asks for all of it
   at once, instead of finding out file by file. */
export const withFiles = (html: string, { fonts, styles, scripts }: { fonts: string[]; styles: string[]; scripts: string[] }) =>
  html.replace("</head>", () => `  ${[
    ...fonts.map((file) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/${file}" />`),
    ...styles.map((file) => `<link rel="stylesheet" href="/${file}" />`),
    ...scripts.map((file) => `<link rel="modulepreload" crossorigin href="/${file}" />`),
  ].join("\n    ")}\n  </head>`);

/* What the owner changed in the admin panel, for the browser. */
export const withSite = (html: string, saved: object) =>
  Object.keys(saved).length
    ? html.replace('<div id="root"></div>', () => `<div id="root"></div><script type="application/json" id="site">${json(saved)}</script>`)
    : html;

const markdownLink = (url: string) => `<link rel="alternate" type="text/markdown" href="${escape(url)}" />`;

export function siteHtml(origin: string, path: string, html: string) {
  const { title, text } = SITE_PAGES[path]!;
  return withTags(html, title, [
    `<link rel="canonical" href="${escape(origin + path)}" />`,
    markdownLink(`${origin}${path === "/" ? "/index" : path}.md`),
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
export function artistHtml(page: Awaited<ReturnType<typeof publicPage>>, origin: string, html: string) {
  const url = `${origin}/book/${page.slug}`;
  const title = `${page.name}, tattoo artist in ${page.city}`;
  const about = page.bio.replace(/\s+/g, " ").trim();
  const text = about
    ? about.length > 155 ? `${about.slice(0, 154).trimEnd()}…` : about
    : `See the work of ${page.name} and request a tattoo.`;
  const image = page.photos[0]?.id ?? page.profilePhotoId;
  const tags = [
    `<link rel="canonical" href="${escape(url)}" />`,
    markdownLink(`${url}.md`),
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
