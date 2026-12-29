import TurndownService from "turndown";

import { COMPANY } from "./company.ts";
import { FEATURES, PRICES, trialDays } from "./prices.ts";
import type { publicPage } from "./portfolio.ts";
import type { FoundArtists } from "./search.ts";
import { SITE_PAGES } from "./share.ts";

/* The same pages as plain Markdown, for AI agents. */

type ArtistPage = Awaited<ReturnType<typeof publicPage>>;

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

// Artists write these texts, so they can't start a heading, list or link here.
const plain = (text: string) => text.replace(/\s+/g, " ").trim().replace(/[\\`*_[\]<>#|]/g, "\\$&");

const contact = () => [
  "## Contact",
  "",
  `- Email: [${COMPANY.email}](mailto:${COMPANY.email})`,
  `- Phone: [${COMPANY.phone}](tel:${COMPANY.phone.replaceAll(" ", "")})`,
  `- [WhatsApp](${COMPANY.whatsapp})`,
  `- Office: ${COMPANY.street}, ${COMPANY.city}, ${COMPANY.region} ${COMPANY.postcode}, India`,
];

const link = (site: string, path: string) => `- [${SITE_PAGES[path]!.title.split(" | ")[0]}](${site}${path}): ${SITE_PAGES[path]!.text}`;

export const plans = () =>
  `Artists try everything free for ${trialDays()} days, without a card. After that a plan costs ${rupees(PRICES.month)} a month or ${rupees(PRICES.year)} a year. Clients never pay Ink Convention.`;

/* https://llmstxt.org */
export const llmsText = (site: string) => [
  `# ${COMPANY.name}`,
  "",
  `> ${COMPANY.text}`,
  "",
  plans(),
  "",
  "## For clients",
  "",
  link(site, "/artists"),
  `- Search by address: ${site}/artists?city=Mumbai&style=Fine%20line`,
  `- Every artist has a page at ${site}/book/{artist}, with their work, styles, prices, reviews and a request form. No login needed.`,
  "",
  "## For tattoo artists",
  "",
  link(site, "/signup"),
  link(site, "/about"),
  "",
  "## For AI agents",
  "",
  `- [MCP server](${site}/.well-known/mcp/server-card.json): Search artists and read their pages with tools. The endpoint is ${site}/mcp and needs no key.`,
  `- [Sitemap](${site}/sitemap.xml): Every public page.`,
  "- Every public page is also Markdown: ask with the header `Accept: text/markdown`, or add `.md` to its address.",
  "",
  "## Company and rules",
  "",
  ...["/contact", "/terms", "/privacy-policy", "/refund-policy", "/data-deletion"].map((path) => link(site, path)),
  "",
  ...contact(),
  "",
].join("\n");

export const homeMarkdown = (site: string) => [
  `# ${COMPANY.name}`,
  "",
  COMPANY.text,
  "",
  "## Start here",
  "",
  `- [Find a tattoo artist](${site}/artists)`,
  `- [Join free as an artist](${site}/signup)`,
  `- [About](${site}/about)`,
  `- [Contact](${site}/contact)`,
  `- [Terms](${site}/terms), [Privacy Policy](${site}/privacy-policy), [Refund Policy](${site}/refund-policy)`,
  "",
  "## How it works for artists",
  "",
  "1. Make your page with your photos, styles and prices.",
  "2. Put the link in your Instagram bio. Clients send a request without a login.",
  "3. Show the design on their skin, agree on the price and book the date.",
  "",
  `An [example of an artist’s page](${site}/example).`,
  "",
  "## Price for artists",
  "",
  plans(),
  "",
  "Everything is included:",
  "",
  ...FEATURES.flatMap(({ items }) => items).map((item) => `- ${item}`),
  "",
  ...contact(),
  "",
].join("\n");

export function artistsMarkdown(site: string, found: FoundArtists) {
  const lines = found.artists.map((artist) => {
    const facts = [
      artist.styles.map(plain).join(", "),
      artist.startingPricePaise ? `from ${rupees(artist.startingPricePaise)}` : "",
      artist.stars ? `${artist.stars} of 5 stars from ${artist.reviews} ${artist.reviews === 1 ? "review" : "reviews"}` : "",
    ].filter(Boolean);
    return `- [${plain(artist.name)}](${site}/book/${artist.slug}), ${plain(artist.city)}${facts.length ? `: ${facts.join("; ")}` : ""}`;
  });
  return [
    "# Find a tattoo artist",
    "",
    "Search by address with `city`, `style`, `words` and `page` (from 0), for example `/artists?city=Mumbai`.",
    "",
    ...(lines.length ? lines : ["No artist matches this search yet."]),
    ...("hasMore" in found && found.hasMore ? ["", "There are more artists on the next page."] : []),
    "",
  ].join("\n");
}

export function artistMarkdown(site: string, page: ArtistPage) {
  const facts = [
    `City: ${plain(page.city)}`,
    page.address && `Address: ${plain(page.address)}`,
    page.styles.length && `Styles: ${page.styles.map(plain).join(", ")}`,
    page.startedYear && `Tattooing since ${page.startedYear}`,
    page.startingPricePaise && `Prices from ${rupees(page.startingPricePaise)}`,
    page.hours && `Open: ${plain(page.hours)}`,
    page.instagram && `Instagram: https://www.instagram.com/${page.instagram}/`,
    page.reviews.stars && `Reviews: ${page.reviews.stars} of 5 stars from ${page.reviews.total}`,
  ].filter(Boolean);
  const { photos, questions, reviews: { newest } } = page;
  return [
    `# ${plain(page.name)}, tattoo artist in ${plain(page.city)}`,
    "",
    ...(page.bio ? [plain(page.bio), ""] : []),
    ...facts.map((fact) => `- ${fact}`),
    "",
    `Request a tattoo: ${site}/book/${page.slug} (no login needed, clients must be 18 or older)`,
    ...(photos.length ? ["", "## Work", "", ...photos.map(({ id, title, style }) => `- [${plain(title || style || "Tattoo")}](${site}/api/book/${page.slug}/photos/${id}/large.jpg)`)] : []),
    ...(questions.length ? ["", "## Questions", "", ...questions.map(({ question, answer }) => `- ${plain(question)} ${plain(answer)}`)] : []),
    ...(newest.length ? ["", "## Reviews", "", ...newest.map(({ name, stars, text }) => `- ${plain(name)}, ${stars} of 5${text ? `: ${plain(text)}` : ""}`)] : []),
    "",
  ].join("\n");
}

const turndown = new TurndownService({ headingStyle: "atx", bulletListMarker: "-" });
turndown.remove(["button", "script", "style"]);

/* The other pages are made from what a person sees. */
export function toMarkdown(site: string, html: string) {
  const main = /<main[^>]*>([\s\S]*)<\/main>/.exec(html)?.[1] ?? "";
  const simple = main
    .replace(/<svg[\s\S]*?<\/svg>/g, "")
    .replace(/<li><h[23]>(.*?)<\/h[23]><p>/g, "<li><strong>$1:</strong> <p>") // A card is one line of a list
    .replace(/<li>(<strong>.*?<\/strong>) <p>([\s\S]*?)<\/p><\/li>/g, "<li>$1 $2</li>");
  return `${turndown.turndown(simple).replace(/^-   /gm, "- ").replaceAll("](/", `](${site}/`)}\n`;
}
