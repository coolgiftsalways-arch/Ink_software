import express, { Router } from "express";

import type { Config } from "./config.ts";
import { EMAIL, PHONE } from "./contact.ts";
import type { Database } from "./db.ts";
import { HttpError, limiter } from "./http.ts";
import { publicPage, shownArtists } from "./portfolio.ts";
import { SITE_PAGES } from "./share.ts";
import { TOOLS } from "./tools.ts";

const ARTISTS_MS = 10 * 60_000;
const MCP_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const SERVER = { name: "ink-convention", title: "Ink Convention", version: "1.0.0" };

const xml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/* What search engines and AI assistants look for. Only public information. */
export function agentRoutes(db: Database, config: Config) {
  const router = Router();
  const site = config.siteUrl;

  // Reading every artist takes many queries, so keep the answer for a while.
  let saved: { artists: ReturnType<typeof shownArtists>; until: number } | undefined;
  const artists = () => {
    if (!saved || saved.until < Date.now()) {
      const fresh = { artists: shownArtists(db), until: Date.now() + ARTISTS_MS };
      fresh.artists.catch(() => {
        if (saved === fresh) saved = undefined;
      });
      saved = fresh;
    }
    return saved.artists;
  };

  router.get("/robots.txt", (_req, res) => {
    res.type("text/plain").send(
      `User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=no\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`,
    );
  });

  router.get("/sitemap.xml", async (_req, res) => {
    const paths = [...Object.keys(SITE_PAGES), ...(await artists()).map(({ slug }) => `/book/${slug}`)];
    const urls = paths.map((path) => `  <url><loc>${xml(site + path)}</loc></url>\n`).join("");
    res.type("application/xml").send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`,
    );
  });

  router.get("/llms.txt", (_req, res) => {
    const pages = Object.entries(SITE_PAGES).map(
      ([path, { title, text }]) => `- [${title.replace(" | Ink Convention", "")}](${site}${path}): ${text}`,
    );
    res.type("text/plain").send(`# Ink Convention

> ${SITE_PAGES["/about"]!.text} Artists get their own page, requests, bookings and a chat where a design is shown on the client’s skin.

Contact: ${EMAIL}, ${PHONE}. Every page below is also sent as Markdown to a request with "Accept: text/markdown".

## Pages

${pages.join("\n")}

## Artists

- [All artist pages](${site}/sitemap.xml): The links that start with /book/
- [Artists as JSON](${site}/api/artists): Name, city, styles, starting price in paise and rating
- [MCP server](${site}/.well-known/mcp/server-card.json): The same information as tools
`);
  });

  router.get("/.well-known/mcp/server-card.json", (_req, res) => {
    res.set("Access-Control-Allow-Origin", "*").json({
      ...SERVER,
      protocolVersion: MCP_VERSIONS[0],
      serverInfo: SERVER,
      description: "Find tattoo artists on Ink Convention. Read only, without a login.",
      url: `${site}/mcp`,
      transport: { type: "streamable-http", endpoint: `${site}/mcp` },
      capabilities: { tools: {} },
      authentication: { required: false },
      tools: TOOLS,
    });
  });

  async function callTool(name: unknown, input: { artist?: unknown } | undefined) {
    if (name === "list_artists") return { artists: await artists() };
    return publicPage(db, input?.artist);
  }

  /* A small MCP server: one question, one answer, nothing to remember. */
  router.post("/mcp", limiter(120, 15), express.json({ limit: "20kb", type: () => true }), async (req, res) => {
    const { id, method, params } = req.body ?? {};
    const fail = (code: number, message: string, status = 200) =>
      void res.status(status).json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
    const reply = (result: object) => void res.json({ jsonrpc: "2.0", id, result });

    if (typeof method !== "string") return fail(-32600, "Send one JSON-RPC request.", 400);
    if (id === undefined) return void res.status(202).end(); // Only news, no answer needed
    if (method === "ping") return reply({});
    if (method === "tools/list") return reply({ tools: TOOLS });
    if (method === "initialize") {
      const asked = params?.protocolVersion;
      return reply({
        protocolVersion: MCP_VERSIONS.includes(asked) ? asked : MCP_VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: SERVER,
      });
    }
    if (method !== "tools/call") return fail(-32601, "Unknown method.");
    if (!TOOLS.some(({ name }) => name === params?.name)) return fail(-32602, "Unknown tool.");
    try {
      const text = JSON.stringify(await callTool(params.name, params.arguments));
      reply({ content: [{ type: "text", text }] });
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      reply({ content: [{ type: "text", text: error.message }], isError: true });
    }
  });
  router.all("/mcp", (_req, res) => void res.set("Allow", "POST").sendStatus(405));

  return router;
}
