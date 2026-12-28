import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import { COMPANY } from "./company.ts";
import type { Database } from "./db.ts";
import { HttpError } from "./http.ts";
import { artistMarkdown, artistsMarkdown } from "./markdown.ts";
import { publicPage, STYLES } from "./portfolio.ts";
import { findArtists } from "./search.ts";

/* An MCP server: AI agents can search artists and read their pages, with the
   same information that everybody sees on the website. They can't change
   anything, and a request for a tattoo is only sent by the client. */

const NAME = "com.inkconvention/artists";
const VERSION = "1.0.0";
const TITLE = "Ink Convention, tattoo artists in India";
const ABOUT = "Search tattoo artists in India by city and style, and read their public pages.";

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const answer = (text: string) => ({ content: [{ type: "text" as const, text }] });

export function createMcp(db: Database, site: string) {
  const handler = createMcpHandler(() => {
    const server = new McpServer({ name: NAME, version: VERSION, title: TITLE });
    server.registerTool("find_tattoo_artists", {
      title: "Find tattoo artists",
      description: "Search tattoo artists on Ink Convention. Leave everything out for all artists, the best reviewed first. Gives 30 at a time, with a link to each page.",
      inputSchema: z.object({
        city: z.string().max(80).optional().describe("A city in India, such as Mumbai"),
        style: z.string().max(80).optional().describe(`One of: ${STYLES.join(", ")}`),
        words: z.string().max(80).optional().describe("Part of the name of an artist or studio"),
        page: z.number().int().min(0).max(200).optional().describe("0 for the first 30, 1 for the next"),
      }),
      annotations: readOnly,
    }, async (query) => answer(artistsMarkdown(site, await findArtists(db, query))));
    server.registerTool("get_tattoo_artist", {
      title: "Read an artist’s page",
      description: "Everything public about one artist: work, styles, prices, opening hours, answers and reviews, with the link where a client can request a tattoo.",
      inputSchema: z.object({ artist: z.string().max(120).describe("The last part of the page’s address, such as black-lotus from /book/black-lotus") }),
      annotations: readOnly,
    }, async ({ artist }) => {
      try {
        return answer(artistMarkdown(site, await publicPage(db, artist)));
      } catch (error) {
        if (error instanceof HttpError) return { ...answer("This artist doesn’t exist. Search with find_tattoo_artists first."), isError: true };
        console.error("MCP:", (error as Error).message);
        return { ...answer("Something went wrong. Please try again."), isError: true };
      }
    });
    return server;
  });
  return toNodeHandler(handler);
}

/* The card that agents read first. The proposal still changes, so it has the
   fields of SEP-1649 and of the newer SEP-2127. */
export const serverCard = (site: string) => ({
  $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
  name: NAME,
  version: VERSION,
  title: TITLE,
  description: ABOUT,
  websiteUrl: `${site}/`,
  icons: [{ src: `${site}/icon-512.png`, mimeType: "image/png", sizes: ["512x512"] }],
  remotes: [{ type: "streamable-http", url: `${site}/mcp`, supportedProtocolVersions: ["2026-07-28", "2025-11-25", "2025-06-18"] }],
  protocolVersion: "2025-11-25",
  serverInfo: { name: NAME, version: VERSION, title: TITLE },
  endpoint: `${site}/mcp`,
  transport: { type: "streamable-http", endpoint: "/mcp" },
  capabilities: { tools: {} },
  authentication: { required: false },
  documentationUrl: `${site}/llms.txt`,
  contact: { email: COMPANY.email },
});
