import { COMPANY, profiles } from "./company.ts";
import { PLANS } from "./prices.ts";
import type { publicPage } from "./portfolio.ts";
import type { FoundArtists } from "./search.ts";
import { SITE_PAGES } from "./share.ts";

/* Tells search engines and AI agents what a page is about, with schema.org. */

type Node = Record<string, unknown>;

const graph = (nodes: Node[]) => ({ "@context": "https://schema.org", "@graph": nodes });

const price = (paise: number) => (paise / 100).toFixed(2);

const organization = (site: string): Node => ({
  "@type": "Organization",
  "@id": `${site}/#organization`,
  name: COMPANY.name,
  url: `${site}/`,
  logo: `${site}/icon-512.png`,
  image: `${site}/cover.jpg`,
  description: COMPANY.text,
  email: COMPANY.email,
  telephone: COMPANY.phone.replaceAll(" ", ""),
  address: {
    "@type": "PostalAddress",
    streetAddress: COMPANY.street,
    addressLocality: COMPANY.city,
    addressRegion: COMPANY.region,
    postalCode: COMPANY.postcode,
    addressCountry: "IN",
  },
  contactPoint: {
    "@type": "ContactPoint",
    contactType: "customer support",
    email: COMPANY.email,
    telephone: COMPANY.phone.replaceAll(" ", ""),
    areaServed: "IN",
  },
  sameAs: profiles(),
});

const website = (site: string): Node => ({
  "@type": "WebSite",
  "@id": `${site}/#website`,
  name: COMPANY.name,
  url: `${site}/`,
  inLanguage: "en-IN",
  publisher: { "@id": `${site}/#organization` },
  potentialAction: {
    "@type": "SearchAction",
    target: { "@type": "EntryPoint", urlTemplate: `${site}/artists?words={search_term_string}` },
    "query-input": "required name=search_term_string",
  },
});

const software = (site: string): Node => ({
  "@type": "SoftwareApplication",
  "@id": `${site}/#app`,
  name: "Ink Convention",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  url: `${site}/signup`,
  description: "Requests, chats, designs, quotes and bookings for tattoo artists.",
  publisher: { "@id": `${site}/#organization` },
  offers: Object.values(PLANS).map(({ pricePaise, months }) => ({
    "@type": "Offer",
    name: months === 1 ? "Monthly plan" : "Yearly plan",
    price: price(pricePaise),
    priceCurrency: "INR",
  })),
});

const path = (site: string, steps: [name: string, url: string][]): Node => ({
  "@type": "BreadcrumbList",
  itemListElement: [["Home", `${site}/`], ...steps].map(([name, item], index) => ({ "@type": "ListItem", position: index + 1, name, item })),
});

const KINDS: Record<string, string> = { "/about": "AboutPage", "/contact": "ContactPage", "/artists": "CollectionPage" };

export function siteData(site: string, page: string, found?: FoundArtists) {
  const { title, text } = SITE_PAGES[page]!;
  const own: Node = {
    "@type": KINDS[page] ?? "WebPage",
    "@id": `${site}${page}#page`,
    url: site + page,
    name: title,
    description: text,
    isPartOf: { "@id": `${site}/#website` },
    about: { "@id": `${site}/#organization` },
  };
  if (found) {
    own.mainEntity = {
      "@type": "ItemList",
      itemListElement: found.artists.map(({ slug, name }, index) => ({ "@type": "ListItem", position: index + 1, name, url: `${site}/book/${slug}` })),
    };
  }
  return graph([
    organization(site),
    website(site),
    own,
    page === "/" ? software(site) : path(site, [[title.split(" | ")[0]!, site + page]]),
  ]);
}

export function artistData(site: string, page: Awaited<ReturnType<typeof publicPage>>) {
  const url = `${site}/book/${page.slug}`;
  const { total, stars, newest } = page.reviews;
  return graph([
    {
      "@type": "TattooParlor",
      "@id": `${url}#studio`,
      name: page.name,
      url,
      ...(page.bio && { description: page.bio }),
      image: page.photos.slice(0, 5).map(({ id }) => `${site}/api/book/${page.slug}/photos/${id}/large.jpg`),
      address: {
        "@type": "PostalAddress",
        ...(page.address && { streetAddress: page.address }),
        addressLocality: page.city,
        addressCountry: "IN",
      },
      ...(page.startingPricePaise && { priceRange: `From ₹${(page.startingPricePaise / 100).toLocaleString("en-IN")}` }),
      ...(page.styles.length && { knowsAbout: page.styles.map((style) => `${style} tattoos`) }),
      ...(page.instagram && { sameAs: [`https://www.instagram.com/${page.instagram}/`] }),
      ...(stars && {
        aggregateRating: { "@type": "AggregateRating", ratingValue: stars, reviewCount: total, bestRating: 5 },
        review: newest.slice(0, 5).map(({ name, stars: given, text, createdAt }) => ({
          "@type": "Review",
          author: { "@type": "Person", name },
          datePublished: createdAt,
          reviewRating: { "@type": "Rating", ratingValue: given, bestRating: 5 },
          ...(text && { reviewBody: text }),
        })),
      }),
    },
    path(site, [["Find a tattoo artist", `${site}/artists`], [page.name, url]]),
  ]);
}
