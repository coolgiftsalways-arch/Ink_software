import type { Database } from "./db.ts";
import { ADDRESS, EMAIL, PHONE, SOCIAL } from "./contact.ts";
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

/* A page from dist/pages.json, which web/src/prerender.tsx writes. */
export interface Prerendered {
  html: string;
  head: string; // Its styles
  markdown: string;
}

// "<" could end the script too early.
const jsonLd = (data: object) =>
  `<script type="application/ld+json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>`;

const EMPTY_ROOT = '<div id="root"></div>';

/* The pages Google may show, unlike the ones behind the login.
   "file" is where the page is in web/src/cover. */
export const SITE_PAGES: Record<string, { file: string; title: string; text: string }> = {
  "/": {
    file: "Cover",
    title: "Ink Convention",
    text: "Your own page, requests, bookings and designs on your client’s skin. For tattoo artists.",
  },
  "/about": {
    file: "About",
    title: "About | Ink Convention",
    text: "Ink Convention brings tattoo artists and the people who love their work together.",
  },
  "/contact": {
    file: "Contact",
    title: "Contact | Ink Convention",
    text: "Email, call or visit Ink Convention in Mumbai.",
  },
  "/privacy-policy": {
    file: "Legal",
    title: "Privacy Policy | Ink Convention",
    text: "What Ink Convention collects, why, and what you can do about it.",
  },
  "/data-deletion": {
    file: "Legal",
    title: "Data Deletion | Ink Convention",
    text: "How to ask Ink Convention to delete your personal information.",
  },
  "/refund-policy": {
    file: "Legal",
    title: "Refund Policy | Ink Convention",
    text: "Refunds for the monthly plan for tattoo artists.",
  },
  "/terms": {
    file: "Legal",
    title: "Terms of Service | Ink Convention",
    text: "The rules for using Ink Convention.",
  },
};

const PAGE_TYPES: Record<string, string> = { "/about": "AboutPage", "/contact": "ContactPage" };

/* Tells Google and AI assistants who is behind the site. */
function siteData(origin: string, path: string) {
  const { title, text } = SITE_PAGES[path]!;
  const organization = { "@id": `${origin}/#organization` };
  const website = { "@id": `${origin}/#website` };
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        ...organization,
        name: "Ink Convention",
        url: `${origin}/`,
        logo: `${origin}/icon-512.png`,
        image: `${origin}/cover.jpg`,
        description: SITE_PAGES["/about"]!.text,
        email: EMAIL,
        telephone: PHONE,
        address: { "@type": "PostalAddress", ...ADDRESS },
        contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: EMAIL, telephone: PHONE },
        ...(SOCIAL.length ? { sameAs: SOCIAL } : {}),
      },
      { "@type": "WebSite", ...website, name: "Ink Convention", url: `${origin}/`, inLanguage: "en", publisher: organization },
      {
        "@type": PAGE_TYPES[path] ?? "WebPage",
        name: title,
        description: text,
        url: origin + path,
        isPartOf: website,
        about: organization,
      },
      ...(path === "/"
        ? [{
            "@type": "Service",
            name: "Ink Convention for tattoo artists",
            serviceType: "Booking and client software for tattoo artists",
            description: text,
            areaServed: "IN",
            provider: organization,
          }]
        : []),
    ],
  };
}

export function siteHtml(origin: string, path: string, html: string, page?: Prerendered) {
  const { title, text } = SITE_PAGES[path]!;
  const filled = page ? html.replace(EMPTY_ROOT, () => `<div id="root">${page.html}</div>`) : html;
  return withTags(filled, title, [
    ...(page?.head ? [page.head] : []),
    jsonLd(siteData(origin, path)),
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
  const data = {
    "@context": "https://schema.org",
    "@type": "TattooParlor",
    name: page.name,
    url,
    description: text,
    address: {
      "@type": "PostalAddress",
      ...(page.address ? { streetAddress: page.address } : {}),
      addressLocality: page.city,
      addressCountry: "IN",
    },
    ...(image ? { image: `${origin}/api/book/${page.slug}/photos/${image}/large.jpg` } : {}),
    ...(page.reviews.total
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: page.reviews.stars, reviewCount: page.reviews.total } }
      : {}),
  };
  // Without JavaScript the page is empty, so say the most important things here.
  const facts = [
    about,
    page.styles.length ? `Styles: ${page.styles.join(", ")}` : "",
    page.startingPricePaise ? `Prices start at ₹${(page.startingPricePaise / 100).toLocaleString("en-IN")}` : "",
    page.hours ? `Hours: ${page.hours}` : "",
    page.address ? `Address: ${page.address}` : "",
    page.reviews.total ? `${page.reviews.stars} out of 5 stars from ${page.reviews.total} reviews` : "",
  ].filter(Boolean);
  const plain = `<noscript><h1>${escape(title)}</h1>${facts.map((fact) => `<p>${escape(fact)}</p>`).join("")}</noscript>`;
  return withTags(html, title, [...tags, jsonLd(data)]).replace(EMPTY_ROOT, () => plain + EMPTY_ROOT);
}
