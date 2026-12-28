import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { drizzle } from "drizzle-orm/pglite";
import express from "express";

import { SITE_PAGES } from "../server/share.ts";
import { APP_PAGES, serveWeb } from "../server/web.ts";
import { startApp } from "./helpers.ts";

let app: Awaited<ReturnType<typeof startApp>>;
let asha: Awaited<ReturnType<typeof app.signUp>>;
let site: Server;
let web: string;
let root: string;

before(async () => {
  app = await startApp();
  asha = await app.signUp("9876543210", "Black Lotus Tattoo");
  root = app.base.replace("/api", "");

  // A small copy of what "npm run build" writes.
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "ink-web-"));
  fs.mkdirSync(path.join(folder, "web"));
  fs.writeFileSync(
    path.join(folder, "web/index.html"),
    '<head><meta name="robots" content="noindex" /><title>Ink Studio</title></head><div id="root"></div>',
  );
  const pages = Object.keys(SITE_PAGES).map((page) => [page, { html: `<h1>Page ${page}</h1>`, head: "", markdown: `# Page ${page}` }]);
  fs.writeFileSync(path.join(folder, "pages.json"), JSON.stringify(Object.fromEntries(pages)));
  const server = express();
  serveWeb(server, drizzle(app.pglite), folder);
  site = server.listen(0);
  await new Promise((resolve) => site.once("listening", resolve));
  web = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});
after(async () => {
  site.closeAllConnections();
  site.close();
  await app.stop();
});

const mcp = async (method: string, params?: object) => {
  const response = await fetch(`${root}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return (await response.json()) as any;
};

test("public pages can be read without JavaScript, and say who we are", async () => {
  for (const page of Object.keys(SITE_PAGES)) {
    const response = await fetch(web + page, { headers: { Accept: "*/*" } });
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type")!, /html/);
    assert.match(response.headers.get("link")!, /llms\.txt/);
    assert.ok(html.includes(`<div id="root"><h1>Page ${page}</h1></div>`) && !html.includes("noindex"));
    const data = JSON.parse(/ld\+json">(.*?)<\/script>/.exec(html)![1]!);
    assert.deepEqual(data["@graph"].slice(0, 2).map((item: any) => item["@type"]), ["Organization", "WebSite"]);
  }
});

test("an assistant that asks for Markdown gets it, a browser doesn't", async () => {
  const markdown = await fetch(`${web}/about`, { headers: { Accept: "text/markdown, text/html;q=0.8" } });
  assert.match(markdown.headers.get("content-type")!, /text\/markdown/);
  assert.equal(await markdown.text(), "# Page /about");
  const browser = await fetch(`${web}/about`, { headers: { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" } });
  assert.match(browser.headers.get("content-type")!, /html/);
});

test("only addresses that exist answer 200", async () => {
  const status = async (page: string) => (await fetch(web + page)).status;
  assert.equal(await status("/nothing-here"), 404);
  assert.equal(await status("/llms-full.txt"), 404);
  assert.equal(await status("/book/nobody"), 404);
  assert.equal(await status(`/book/${asha.slug}`), 200);
  for (const page of ["/login", "/inbox", "/inbox/1", "/room/abc", "/Settings/"]) assert.equal(await status(page), 200, page);
});

test("every page of the app is known to the server", () => {
  const source = fs.readFileSync("web/src/App.tsx", "utf8");
  const routes = [...source.matchAll(/<Route path="(\/[^"]*)"/g)].map(([, route]) => route!.replace("/:id?", "{/:id}"));
  const known = [...Object.keys(SITE_PAGES), ...APP_PAGES, "/book/:slug"];
  assert.ok(routes.length > 15);
  assert.deepEqual(routes.filter((route) => !known.includes(route)), []);
});

test("robots.txt, the sitemap and llms.txt are real files", async () => {
  const read = async (file: string) => {
    const response = await fetch(root + file);
    return [response.headers.get("content-type")!, await response.text()] as const;
  };
  const [robotsType, robots] = await read("/robots.txt");
  assert.match(robotsType, /text\/plain/);
  assert.match(robots, /Content-Signal: [\s\S]*Sitemap: https:\/\/ink\.test\/sitemap\.xml/);
  const [sitemapType, sitemap] = await read("/sitemap.xml");
  assert.match(sitemapType, /xml/);
  assert.ok(sitemap.includes("<loc>https://ink.test/about</loc>"));
  assert.ok(!sitemap.includes(asha.slug), "An artist without photos isn't listed");
  const [llmsType, llms] = await read("/llms.txt");
  assert.match(llmsType, /text\/plain/);
  assert.match(llms, /^# .+\n\n> .+\n[\s\S]*\n## Pages\n\n- \[.+\]\(https:/);
});

test("the MCP server only reads public pages", async () => {
  const card = (await (await fetch(`${root}/.well-known/mcp/server-card.json`)).json()) as any;
  assert.equal(card.url, "https://ink.test/mcp");
  const { result } = await mcp("initialize", { protocolVersion: "2025-06-18" });
  assert.equal(result.protocolVersion, "2025-06-18");
  assert.equal((await mcp("tools/list")).result.tools.length, 2);
  const artist = await mcp("tools/call", { name: "get_artist", arguments: { artist: asha.slug } });
  const page = JSON.parse(artist.result.content[0].text);
  assert.equal(page.name, "Black Lotus Tattoo");
  assert.ok(!artist.result.content[0].text.includes("9876543210"));
  assert.equal((await mcp("tools/call", { name: "get_artist", arguments: { artist: "nobody" } })).result.isError, true);
  assert.equal((await mcp("tools/call", { name: "delete_artist" })).error.code, -32602);
  assert.equal((await mcp("nonsense")).error.code, -32601);
  const news = await fetch(`${root}/mcp`, { method: "POST", body: '{"jsonrpc":"2.0","method":"notifications/initialized"}' });
  assert.equal(news.status, 202);
  assert.equal((await fetch(`${root}/mcp`, { method: "POST", body: "{" })).status, 400);
  assert.equal((await fetch(`${root}/mcp`)).status, 405);
});
