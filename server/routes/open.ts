import express, { Router, type RequestHandler } from "express";

import type { Config } from "../config.ts";
import type { Database } from "../db.ts";
import { limiter } from "../http.ts";
import { llmsText } from "../markdown.ts";
import { createMcp, serverCard } from "../mcp.ts";
import { listedSlugs } from "../search.ts";
import { SITE_PAGES } from "../share.ts";

// Agents on other websites may read these. Nothing here needs a login.
const forEverybody: RequestHandler = (req, res, next) => {
  res.set({
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Accept, Content-Type, Last-Event-ID, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  if (req.method === "OPTIONS") return void res.sendStatus(204);
  next();
};

const xml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/* Files for search engines and AI agents. */
export function openRoutes(db: Database, config: Config) {
  const router = Router();
  const site = config.siteUrl;

  // Search and answers may use the site. Artists' work is not for training AI.
  router.get("/robots.txt", (_req, res) => {
    res.type("text/plain").send(
      `User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=no\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`,
    );
  });

  router.get("/sitemap.xml", async (_req, res) => {
    const slugs = await listedSlugs(db).catch((error) => {
      console.error("Sitemap:", error.cause?.message ?? error.message);
      return [];
    });
    const pages = [...Object.keys(SITE_PAGES), ...slugs.map((slug) => `/book/${slug}`)];
    res.set("Cache-Control", "public, max-age=600").type("application/xml").send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
        .map((page) => `  <url><loc>${xml(site + page)}</loc></url>`)
        .join("\n")}\n</urlset>\n`,
    );
  });

  router.get("/llms.txt", (_req, res) => {
    res.type("text/plain").send(llmsText(site));
  });

  router.use(["/mcp", "/.well-known/mcp"], forEverybody);
  router.get(["/.well-known/mcp/server-card.json", "/mcp/server-card"], (_req, res) => {
    res.set("Cache-Control", "public, max-age=3600").json(serverCard(site));
  });
  const mcp = createMcp(db, site);
  router.all("/mcp", limiter(300, 15), express.json({ limit: "50kb" }), (req, res) => mcp(req, res, req.body));

  return router;
}
