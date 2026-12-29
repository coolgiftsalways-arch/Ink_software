import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Router, type Request, type Response } from "express";

import { ARTIST_PAGES } from "../artist-pages.ts";
import type { Config } from "../config.ts";
import type { Database } from "../db.ts";
import { HttpError } from "../http.ts";
import { artistMarkdown, artistsMarkdown, homeMarkdown, toMarkdown } from "../markdown.ts";
import { publicPage } from "../portfolio.ts";
import { findArtists, type FoundArtists } from "../search.ts";
import { artistHtml, SITE_PAGES, siteHtml, withContent, withSite } from "../share.ts";
import { saved, type SavedSite } from "../site.ts";
import { THEME_IDS } from "../themes.ts";
import { artistData, siteData } from "../structured.ts";

/* Draws a page with the same code as the browser. Made by "npm run build". */
export type Draw = (url: string, start: Record<string, unknown>, site: SavedSite) => Promise<string>;

export async function loadDraw(): Promise<{ draw: Draw; stylesOf: (file: string) => string[] }> {
  const { draw } = await import(pathToFileURL(path.resolve("dist/draw/draw.js")).href);
  const manifest: Record<string, { css?: string[]; imports?: string[] }> =
    JSON.parse(await fs.readFile("dist/web/.vite/manifest.json", "utf8"));
  const stylesOf = (file: string, seen = new Set(["index.html"])): string[] => {
    if (seen.has(file)) return [];
    seen.add(file);
    const { css = [], imports = [] } = manifest[file] ?? {};
    return [...imports.flatMap((name) => stylesOf(name, seen)), ...css];
  };
  return { draw, stylesOf: (file) => [...new Set(stylesOf(file))] };
}

/* Pages that need a login or a private link. The browser draws them. */
export const APP_PAGES = [
  "/admin{/*rest}", "/example", "/login", "/reset-password", "/my-chats", "/room/:token",
  "/enquiries{/:id}", "/inbox{/:id}", "/rooms/:id", "/clients{/:id}", "/consents/:id",
  "/reviews", "/calendar", "/my-page", "/automations", "/stats", "/settings{/:part}", "/billing{/:part}",
];

const FILES: Record<string, string> = {
  "/": "src/cover/Cover.tsx",
  "/about": "src/cover/About.tsx",
  "/artists": "src/cover/FindArtist.tsx",
};

export function pageRoutes(
  db: Database,
  config: Config,
  file: string,
  { draw, stylesOf }: Awaited<ReturnType<typeof loadDraw>>,
  hasAi: () => boolean,
) {
  const router = Router();
  const site = config.siteUrl;
  // With what the owner changed in the admin panel, so the browser knows it too.
  const html = () => withSite(file, saved);

  const send = (res: Response, page: string, status = 200) =>
    res.status(status).set("Cache-Control", "no-cache").type("html").send(page);
  const sendMarkdown = (res: Response, text: string) =>
    res.set("Cache-Control", "no-cache").type("text/markdown; charset=utf-8").send(text);
  // A person's browser never asks for Markdown, so it gets the normal page.
  const wantsMarkdown = (req: Request) => req.path.endsWith(".md") || req.accepts(["html", "text/markdown"]) === "text/markdown";
  const announce = (req: Request, res: Response, markdown: string) => {
    // The Markdown copy must not take the place of the page in Google.
    if (req.path.endsWith(".md")) res.set("X-Robots-Tag", "noindex");
    res.vary("Accept").set("Link", [
      `<${site}/llms.txt>; rel="describedby"; type="text/plain"`,
      `<${site}${markdown}>; rel="alternate"; type="text/markdown"`,
      `<${site}/sitemap.xml>; rel="sitemap"; type="application/xml"`,
      `<${site}/.well-known/mcp/server-card.json>; rel="service-desc"; type="application/json"`,
    ].join(", "));
  };

  // Without the drawing a person still gets the page, from the browser.
  const tryDraw = (url: string, start = {}) =>
    draw(url, start, saved).catch((error: Error) => {
      console.error(`Drawing ${url.split("?")[0]}:`, error.message);
      return "";
    });

  for (const page of Object.keys(SITE_PAGES)) {
    const markdown = page === "/" ? "/index.md" : `${page}.md`;
    router.get([page, markdown], async (req, res) => {
      announce(req, res, markdown);
      let found: FoundArtists | undefined;
      const start: Record<string, unknown> = {};
      if (page === "/artists") {
        found = await findArtists(db, req.query).catch((error) => {
          console.error("Find an artist:", error.cause?.message ?? error.message);
          return undefined; // The page asks again, and shows what's wrong.
        });
        // The same address that the page itself asks for.
        const one = (name: string) => (typeof req.query[name] === "string" ? req.query[name] : "");
        const query = new URLSearchParams({ city: one("city"), style: one("style"), words: one("words") });
        if (found && !req.query.page) start[`/artists?${query}`] = found;
      }
      if (wantsMarkdown(req)) {
        if (page === "/") return void sendMarkdown(res, homeMarkdown(site));
        if (page === "/artists") return void sendMarkdown(res, artistsMarkdown(site, found ?? { artists: [] }));
        return void sendMarkdown(res, toMarkdown(site, await tryDraw(page)));
      }
      const search = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
      const body = await tryDraw(page + search, start);
      const tagged = siteHtml(site, page, html());
      if (!body) return void send(res, tagged);
      const styles = page === "/signup" ? [] : stylesOf(FILES[page] ?? "src/cover/Legal.tsx");
      send(res, withContent(tagged, { body, styles, start }, siteData(site, page, found)));
    });
  }

  router.get("/book/:slug{/:page}", async (req, res, next) => {
    const { page } = req.params;
    if (page && !ARTIST_PAGES.includes(page)) return next();
    const slug = req.params.slug.replace(/\.md$/, "");
    let artist: Awaited<ReturnType<typeof publicPage>>;
    try {
      artist = await publicPage(db, slug);
    } catch (error) {
      if (error instanceof HttpError) return void send(res, html(), error.status); // The page itself explains it.
      console.error("Artist page:", (error as Error & { cause?: Error }).cause?.message ?? (error as Error).message);
      return void send(res, html());
    }
    announce(req, res, `/book/${artist.slug}.md`);
    if (wantsMarkdown(req)) return void sendMarkdown(res, artistMarkdown(site, artist));
    // Dates as text, the way the browser gets them.
    const start = { [`/book/${encodeURIComponent(slug)}`]: JSON.parse(JSON.stringify({ ...artist, ai: hasAi() })) };
    const look = THEME_IDS.find((id) => id === req.query.look); // An artist trying a look
    const body = await tryDraw(`/book/${encodeURIComponent(slug)}${page ? `/${page}` : ""}${look ? `?look=${look}` : ""}`, start);
    const tagged = artistHtml(artist, site, html());
    send(res, body ? withContent(tagged, { body, styles: [], start }, artistData(site, artist)) : tagged);
  });

  router.get(APP_PAGES, (_req, res) => void send(res, html()));

  // Everything else doesn't exist, and says so to search engines and agents too.
  router.get("/{*page}", async (req, res) => {
    if (/\.\w{2,5}$/.test(req.path)) return void res.status(404).type("text/plain").send("Not found");
    const body = await tryDraw("/page-not-found");
    send(res, body ? withContent(html(), { body, styles: stylesOf("src/cover/NotFound.tsx"), start: {} }) : html(), 404);
  });

  return router;
}
