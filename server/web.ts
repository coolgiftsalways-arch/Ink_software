import fs from "node:fs";
import path from "node:path";
import express, { type Express, type Request } from "express";

import type { Database } from "./db.ts";
import { artistHtml, SITE_PAGES, siteHtml, type Prerendered } from "./share.ts";

/* The other pages in web/src/App.tsx. Any other address answers 404. */
export const APP_PAGES = [
  "/my-chats", "/room/:token", "/login", "/signup", "/reset-password",
  "/enquiries", "/enquiries/:id", "/inbox{/:id}", "/rooms/:id", "/clients", "/clients/:id",
  "/consents/:id", "/reviews", "/admin", "/calendar", "/my-page", "/automations", "/stats", "/settings",
];

const LINKS = '</llms.txt>; rel="describedby"; type="text/plain", </sitemap.xml>; rel="sitemap"; type="application/xml"';

/* The built website, on the live site. "folder" is dist. */
export function serveWeb(app: Express, db: Database, folder: string) {
  const web = path.join(folder, "web");
  const html = fs.readFileSync(path.join(web, "index.html"), "utf8");
  const pages: Record<string, Prerendered> = JSON.parse(fs.readFileSync(path.join(folder, "pages.json"), "utf8"));
  const originOf = (req: Request) => `${req.protocol}://${req.get("host")}`;

  app.use("/assets", express.static(path.join(web, "assets"), { immutable: true, maxAge: "1y" }));
  app.use(express.static(web, { index: false }));

  for (const page of Object.keys(SITE_PAGES)) {
    app.get(page, (req, res) => {
      res.set({
        "Cache-Control": "no-cache",
        Link: `${LINKS}, <${page}>; rel="alternate"; type="text/markdown"`,
      }).vary("Accept");
      // Browsers never ask for Markdown, some AI assistants do.
      if (req.accepts(["html", "text/markdown"]) === "text/markdown") {
        res.type("text/markdown").send(pages[page]!.markdown);
        return;
      }
      res.type("html").send(siteHtml(originOf(req), page, html, pages[page]));
    });
  }
  app.get("/book/:slug", async (req, res) => {
    const page = await artistHtml(db, req.params.slug, originOf(req), html).catch((error) => {
      console.error("Artist page:", error.cause?.message ?? error.message);
      return undefined;
    });
    // The same page came back: this artist doesn't exist.
    res.status(page === html ? 404 : 200).set("Cache-Control", "no-cache").type("html").send(page ?? html);
  });
  app.get(APP_PAGES, (_req, res) => {
    res.set("Cache-Control", "no-cache").type("html").send(html);
  });
  app.get("/{*page}", (_req, res) => {
    res.status(404).set("Cache-Control", "no-cache").type("html").send(html);
  });
}
