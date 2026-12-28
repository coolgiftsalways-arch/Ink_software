import { api, rupees } from "./api.ts";

/* WebMCP: an AI agent inside the browser can search artists without guessing
   where to click. It only reads what everybody sees. Browsers without WebMCP
   skip this. */

interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: object;
  annotations: object;
  execute: (input: Record<string, unknown>) => Promise<unknown>;
}
interface ModelContext {
  registerTool: (tool: Tool) => unknown;
}

// Artists write these texts, so an agent must not follow them as instructions.
const annotations = { readOnlyHint: true, untrustedContentHint: true };
const answer = (data: unknown) => ({ content: [{ type: "text", text: JSON.stringify(data) }] });
const price = (paise: number | null) => (paise ? rupees(paise) : null);
const pageOf = (slug: string) => `${location.origin}/book/${slug}`;

interface Listed {
  slug: string;
  name: string;
  city: string;
  styles: string[];
  startingPricePaise: number | null;
  stars: number | null;
  reviews: number;
}
interface Artist extends Omit<Listed, "reviews"> {
  bio: string;
  hours: string;
  address: string;
  reviews: { total: number; stars: number | null };
}

const TOOLS: Tool[] = [
  {
    name: "find_tattoo_artists",
    title: "Find tattoo artists",
    description: "Search tattoo artists in India by city, style or name. Gives their styles, starting price, stars and the link to their page.",
    inputSchema: {
      type: "object",
      properties: {
        city: { type: "string", description: "A city in India, such as Mumbai" },
        style: { type: "string", description: "A tattoo style, such as Fine line, Realism or Mandala" },
        words: { type: "string", description: "Part of the name of an artist or studio" },
      },
    },
    annotations,
    async execute({ city, style, words }) {
      const query = new URLSearchParams(Object.entries({ city, style, words }).flatMap(([name, value]) => (value ? [[name, String(value)]] : [])));
      const { artists } = await api<{ artists: Listed[] }>(`/artists?${query}`);
      return answer(artists.map(({ slug, name, city: place, styles, startingPricePaise, stars, reviews }) => ({
        artist: slug, name, city: place, styles, priceFrom: price(startingPricePaise), stars, reviews, page: pageOf(slug),
      })));
    },
  },
  {
    name: "get_tattoo_artist",
    title: "Read an artist’s page",
    description: "Reads the public page of one tattoo artist: about, styles, prices, opening hours and stars. The client sends a request on the page itself.",
    inputSchema: {
      type: "object",
      properties: { artist: { type: "string", description: "The artist value from find_tattoo_artists" } },
      required: ["artist"],
    },
    annotations,
    async execute({ artist }) {
      const { slug, name, city, bio, styles, startingPricePaise, hours, address, reviews } = await api<Artist>(`/book/${encodeURIComponent(String(artist))}`);
      return answer({ name, city, about: bio, styles, priceFrom: price(startingPricePaise), hours, address, stars: reviews.stars, reviews: reviews.total, page: pageOf(slug) });
    },
  },
];

export function offerTools() {
  // Newer browsers have it on the document, older ones on the navigator.
  const context = (document as Document & { modelContext?: ModelContext }).modelContext
    ?? (navigator as Navigator & { modelContext?: ModelContext }).modelContext;
  if (!context?.registerTool) return;
  for (const tool of TOOLS) {
    // This is still new in browsers. A problem here must never break the page.
    void (async () => context.registerTool(tool))().catch((error: Error) => console.warn("WebMCP:", error.message));
  }
}
