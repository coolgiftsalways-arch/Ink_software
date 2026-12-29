import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import { after, before, test } from "node:test";

import { COMPANY } from "../server/company.ts";
import { toMarkdown } from "../server/markdown.ts";
import { APP_PAGES } from "../server/routes/pages.ts";
import { SITE_PAGES, withContent } from "../server/share.ts";
import { siteData } from "../server/structured.ts";
import { finishPage, startApp } from "./helpers.ts";

let app: Awaited<ReturnType<typeof startApp>>;
let site: string;
let slug: string;
const get = async (path: string) => {
  const response = await fetch(site + path);
  return { status: response.status, type: response.headers.get("content-type") ?? "", text: await response.text() };
};

before(async () => {
  app = await startApp();
  site = app.base.replace(/\/api$/, "");
  const asha = await app.signUp("98765 43210", "Asha [Ink](x)");
  slug = asha.slug;
  await finishPage(asha);
  const jpeg = (size: number) => Buffer.concat([Buffer.from("ffd8ff", "hex"), Buffer.alloc(size, 1)]).toString("base64");
  await asha.send("POST", "/portfolio/photos", { kind: "work", title: "Fern", style: "Fine line", width: 800, height: 1000, small: jpeg(500), large: jpeg(900) });
  const empty = await app.signUp("98765 43211", "No photos yet");
  await empty.send("POST", "/portfolio/photos", { kind: "work", width: 800, height: 1000, small: jpeg(500), large: jpeg(900) });
});
after(() => app.stop());

test("robots.txt names the sitemap, and the sitemap has the pages and listed artists", async () => {
  const robots = await get("/robots.txt");
  assert.match(robots.type, /text\/plain/);
  assert.match(robots.text, /^Sitemap: https:\/\/ink\.test\/sitemap\.xml$/m);
  assert.match(robots.text, /^Content-Signal: .*ai-train=no/m);
  const { type, text } = await get("/sitemap.xml");
  assert.match(type, /xml/);
  for (const page of Object.keys(SITE_PAGES)) assert.ok(text.includes(`<loc>https://ink.test${page}</loc>`), page);
  assert.ok(text.includes(`/book/${slug}<`));
  assert.ok(!text.includes("no-photos-yet"));
});

test("www sends pages to the main address, but the API still answers", async () => {
  const ask = (path: string, method = "GET") =>
    new Promise<{ status?: number; to?: string }>((resolve, reject) => {
      const request = http.request(`${site}${path}`, { method, headers: { Host: "www.ink.test" } }, (response) => {
        response.resume();
        resolve({ status: response.statusCode, to: response.headers.location });
      });
      request.on("error", reject).end();
    });
  assert.deepEqual(await ask("/artists?city=Pune"), { status: 301, to: "https://ink.test/artists?city=Pune" });
  assert.deepEqual(await ask("//evil.test"), { status: 301, to: "https://ink.test//evil.test" });
  assert.equal((await ask("/api/health")).status, 200);
  assert.equal((await ask("/api/webhooks/razorpay", "POST")).to, undefined);
});

test("llms.txt is plain text with a title, a summary and links", async () => {
  const { type, text } = await get("/llms.txt");
  assert.match(type, /text\/plain/);
  assert.match(text, /^# Ink Convention\n\n> /);
  assert.match(text, /\]\(https:\/\/ink\.test\/artists\)/);
});

test("agents can search and read artists over MCP, and a name can't add links", async () => {
  const card = JSON.parse((await get("/.well-known/mcp/server-card.json")).text);
  assert.equal(card.endpoint, "https://ink.test/mcp");
  const call = async (method: string, params: object) => {
    const response = await fetch(`${site}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const text = await response.text();
    return JSON.parse(/^data: (.*)$/m.exec(text)?.[1] ?? text).result;
  };
  const { tools } = await call("tools/list", {});
  assert.deepEqual(tools.map(({ name }: { name: string }) => name), ["find_tattoo_artists", "get_tattoo_artist"]);
  const found = await call("tools/call", { name: "find_tattoo_artists", arguments: { city: "mumbai" } });
  assert.ok(found.content[0].text.includes(`https://ink.test/book/${slug}`));
  assert.ok(found.content[0].text.includes("Asha \\[Ink\\](x)"));
  const page = await call("tools/call", { name: "get_tattoo_artist", arguments: { artist: slug } });
  assert.match(page.content[0].text, /Fern/);
  assert.ok(!page.content[0].text.includes("98765")); // Never the phone number
  assert.equal((await call("tools/call", { name: "get_tattoo_artist", arguments: { artist: "nobody" } })).isError, true);
});

test("the homepage describes the company, and text can't end the script", () => {
  const data = siteData("https://ink.test", "/");
  const types = data["@graph"].map((node) => node["@type"]);
  assert.deepEqual(types, ["Organization", "WebSite", "WebPage", "SoftwareApplication"]);
  assert.equal(data["@graph"][0]!.email, COMPANY.email);
  const html = withContent('<head></head><div id="root"></div>', { body: "<h1>Hi $&</h1>", styles: ["a.css"], start: { x: "</script>" } }, { y: "</script>" });
  assert.equal(html.match(/<\/script>/g)!.length, 2);
  assert.ok(html.includes("<h1>Hi $&</h1>"));
});

test("a page becomes Markdown", () => {
  const text = toMarkdown("https://ink.test", '<main class="x"><h1>About</h1><ul><li><h3>One</h3><p>Two</p></li></ul><a href="/terms">Terms</a></main>');
  assert.equal(text, "# About\n\n- **One:** Two\n\n[Terms](https://ink.test/terms)\n");
});

/* A page that is missing here would answer 404 on the live site. */
test("the server knows every page of the website", () => {
  const known = [...Object.keys(SITE_PAGES), ...APP_PAGES].map((page) => page.split("{")[0]);
  const source = fs.readFileSync("web/src/App.tsx", "utf8");
  const pages = [...source.matchAll(/<Route path="(\/[^"]*)"/g)].map(([, page]) => page!);
  assert.ok(pages.length > 20);
  for (const page of pages) {
    const start = page.replace(/\/\*$/, "").replace(/\/:\w+\?$/, "");
    const parent = start.replace(/\/:\w+$/, "");
    assert.ok(known.includes(start) || known.includes(parent) || start === "/book/:slug", page);
  }
});
