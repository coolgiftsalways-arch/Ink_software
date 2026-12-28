/* Runs at the end of "npm run build". Writes the public pages as finished HTML and
   Markdown, for Google and AI assistants that don't run JavaScript. */
import fs from "node:fs";
import { StrictMode } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import { StaticRouter } from "react-router";
import Turndown from "turndown";

import { SITE_PAGES, type Prerendered } from "../../server/share.ts";
import App from "./App.tsx";

interface Chunk { css?: string[]; imports?: string[] }
const manifest: Record<string, Chunk> = JSON.parse(fs.readFileSync("dist/web/.vite/manifest.json", "utf8"));

/* The styles a page needs before its script has loaded. */
function stylesOf(name: string, found = new Set<string>()) {
  const { css = [], imports = [] } = manifest[name]!;
  for (const file of imports) if (file !== "index.html") stylesOf(file, found);
  for (const file of css) found.add(file);
  return [...found];
}

const turndown = new Turndown({ headingStyle: "atx", bulletListMarker: "-" });
const pages: Record<string, Prerendered> = {};

for (const [path, { file }] of Object.entries(SITE_PAGES)) {
  const { prelude } = await prerenderToNodeStream(
    <StrictMode>
      <StaticRouter location={path}>
        <App />
      </StaticRouter>
    </StrictMode>,
    { progressiveChunkSize: Infinity, onError: (error) => { throw error; } }, // In one piece, without scripts
  );
  let html = "";
  for await (const part of prelude) html += part;
  const main = /<main[^>]*>([\s\S]*)<\/main>/.exec(html)?.[1];
  if (!main || !/<h1/.test(main)) throw new Error(`${path} was not rendered.`);
  pages[path] = {
    html,
    head: stylesOf(`src/cover/${file}.tsx`).map((css) => `<link rel="stylesheet" crossorigin href="/${css}">`).join(""),
    markdown: turndown.turndown(main.replace(/<(button|img)\b[^>]*>(?:[\s\S]*?<\/button>)?/g, "")),
  };
}
fs.writeFileSync("dist/pages.json", JSON.stringify(pages));
console.log(`✓ ${Object.keys(pages).length} pages written as HTML`);
