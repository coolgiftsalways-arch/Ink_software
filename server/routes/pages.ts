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
import { artistHtml, SITE_PAGES, siteHtml, withContent, withFiles, withSite } from "../share.ts";
import { saved, type SavedSite } from "../site.ts";
import { THEME_IDS, type ThemeId } from "../themes.ts";
import { artistData, siteData } from "../structured.ts";

/* Draws a page with the same code as the browser. Made by "npm run build". */
export type Draw = (url: string, start: Record<string, unknown>, site: SavedSite) => Promise<string>;

type Manifest = Record<string, { file: string; css?: string[]; imports?: string[] }>;

/* The fonts, styles and code of a page, from the list that the build makes. */
export function filesOf(manifest: Manifest, names: string[]) {
  const seen = new Set<string>();
  const fonts = new Set<string>();
  const styles = new Set<string>();
  const scripts = new Set<string>();
  const add = (name: string) => {
    const entry = manifest[name];
    if (!entry || seen.has(name)) return;
    seen.add(name);
    entry.imports?.forEach(add);
    entry.css?.forEach((file) => styles.add(file));
    if (entry.file.endsWith(".woff2")) fonts.add(entry.file);
    else if (entry.file.endsWith(".css")) styles.add(entry.file);
    else scripts.add(entry.file);
  };
  // Already in the page, with everything it needs.
  add("index.html");
  fonts.clear();
  styles.clear();
  scripts.clear();
  for (const name of names) {
    // "src/themes/Theme01_*" is every file in that folder.
    if (name.endsWith("*")) Object.keys(manifest).filter((key) => key.startsWith(name.slice(0, -1))).sort().forEach(add);
    else add(name);
  }
  return { fonts: [...fonts], styles: [...styles], scripts: [...scripts] };
}

export async function loadDraw(): Promise<{ draw: Draw; files: (names: string[]) => ReturnType<typeof filesOf> }> {
  const { draw } = await import(pathToFileURL(path.resolve("dist/draw/draw.js")).href);
  const manifest: Manifest = JSON.parse(await fs.readFile("dist/web/.vite/manifest.json", "utf8"));
  return { draw, files: (names) => filesOf(manifest, names) };
}

/* Pages that need a login or a private link. The browser draws them. */
export const APP_PAGES = [
  "/admin{/*rest}", "/example", "/login", "/reset-password", "/my-chats", "/room/:token",
  "/enquiries{/:id}", "/inbox{/:id}", "/rooms/:id", "/clients{/:id}", "/consents/:id",
  "/reviews", "/calendar", "/my-page", "/automations", "/stats", "/settings{/:part}", "/billing{/:part}",
];

const DM_SANS = "../node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2";
const BEBAS = "../node_modules/@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2";
const ANTON = "../node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2";
const MANROPE = "../node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2";

/* The look of an artist. Its folder has its place in the list as a number. */
export const lookFiles = (id: ThemeId) => ["src/themes/homes.ts", `src/themes/Theme${String(THEME_IDS.indexOf(id) + 1).padStart(2, "0")}_*`];
const DEFAULT_LOOK: ThemeId = "awwads-wing"; // As in web/src/themes.ts

// The same files as in web/src/App.tsx, by the first part of the address.
const DASHBOARD = "src/Dashboard.tsx";
const LEGAL = "src/cover/Legal.tsx";
const FILES: Record<string, string[]> = {
  "": ["src/cover/Cover.tsx"],
  book: ["src/pages/Booking.tsx"],
  about: ["src/cover/About.tsx"],
  artists: ["src/cover/FindArtist.tsx"],
  contact: ["src/cover/Contact.tsx"],
  "privacy-policy": [LEGAL], "data-deletion": [LEGAL], terms: [LEGAL], "refund-policy": [LEGAL],
  "my-chats": ["src/pages/MyChats.tsx"],
  admin: ["src/pages/Admin.tsx"],
  example: ["src/pages/Example.tsx", ...lookFiles(DEFAULT_LOOK)],
  room: ["src/pages/Room.tsx"],
  login: ["src/pages/Auth.tsx"], signup: ["src/pages/Auth.tsx"], "reset-password": ["src/pages/Auth.tsx"],
  enquiries: [DASHBOARD, "src/pages/Enquiries.tsx"],
  inbox: [DASHBOARD, "src/pages/Inbox.tsx"],
  rooms: [DASHBOARD, "src/pages/Room.tsx"],
  clients: [DASHBOARD, "src/pages/Clients.tsx"], consents: [DASHBOARD, "src/pages/Clients.tsx"],
  reviews: [DASHBOARD, "src/pages/Reviews.tsx"],
  calendar: [DASHBOARD, "src/pages/Calendar.tsx"],
  "my-page": [DASHBOARD, "src/pages/MyPage.tsx"],
  automations: [DASHBOARD, "src/pages/Automations.tsx"],
  stats: [DASHBOARD, "src/pages/Stats.tsx"],
  settings: [DASHBOARD], billing: [DASHBOARD],
};

export function pageRoutes(
  db: Database,
  config: Config,
  file: string,
  { draw, files }: Awaited<ReturnType<typeof loadDraw>>,
  hasAi: () => boolean,
) {
  const router = Router();
  const site = config.siteUrl;
  // With what the owner changed in the admin panel, so the browser knows it too.
  const html = (path: string, more: string[] = []) => {
    const own = FILES[path.split("/")[1] ?? ""] ?? [];
    const isCover = own[0]?.startsWith("src/cover/");
    return withSite(withFiles(file, files([...(isCover ? [ANTON, MANROPE] : [DM_SANS, BEBAS]), ...own, ...more])), saved);
  };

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
      const tagged = siteHtml(site, page, html(page));
      if (!body) return void send(res, tagged);
      send(res, withContent(tagged, { body, start }, siteData(site, page, found)));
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
      if (error instanceof HttpError) return void send(res, html(req.path), error.status); // The page itself explains it.
      console.error("Artist page:", (error as Error & { cause?: Error }).cause?.message ?? (error as Error).message);
      return void send(res, html(req.path));
    }
    announce(req, res, `/book/${artist.slug}.md`);
    if (wantsMarkdown(req)) return void sendMarkdown(res, artistMarkdown(site, artist));
    // Dates as text, the way the browser gets them.
    const start = { [`/book/${encodeURIComponent(slug)}`]: JSON.parse(JSON.stringify({ ...artist, ai: hasAi() })) };
    const look = THEME_IDS.find((id) => id === req.query.look); // An artist trying a look
    const body = await tryDraw(`/book/${encodeURIComponent(slug)}${page ? `/${page}` : ""}${look ? `?look=${look}` : ""}`, start);
    const worn = look ?? THEME_IDS.find((id) => id === artist.theme) ?? DEFAULT_LOOK;
    const tagged = artistHtml(artist, site, html(req.path, lookFiles(worn)));
    send(res, body ? withContent(tagged, { body, start }, artistData(site, artist)) : tagged);
  });

  router.get(APP_PAGES, (req, res) => void send(res, html(req.path)));

  // Everything else doesn't exist, and says so to search engines and agents too.
  router.get("/{*page}", async (req, res) => {
    if (/\.\w{2,5}$/.test(req.path)) return void res.status(404).type("text/plain").send("Not found");
    const body = await tryDraw("/page-not-found");
    const page = html("/page-not-found", ["src/cover/NotFound.tsx"]);
    send(res, body ? withContent(page, { body, start: {} }) : page, 404);
  });

  return router;
}
