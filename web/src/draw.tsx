import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { prerenderToNodeStream } from "react-dom/static";
import { StaticRouter } from "react-router";

import { applySite, type SavedSite } from "../../server/site.ts";
import App from "./App.tsx";
import { Start } from "./start.ts";
import { lookFor } from "./themes.ts";
import { loadLook } from "./themes/homes.ts";

const loaded = new Set<string>();

/* Runs on the server: the HTML of a public page, as the browser would show it. */
export async function draw(url: string, start: Record<string, unknown>, site: SavedSite) {
  applySite(site);
  const artist = Object.entries(start).find(([path]) => path.startsWith("/book/"))?.[1] as { theme?: string } | undefined;
  if (artist) await loadLook(lookFor(url.split("?")[1] ?? "", artist.theme).id);
  const page = (
    <StrictMode>
      <StaticRouter location={url}>
        <Start value={start}>
          <App />
        </Start>
      </StaticRouter>
    </StrictMode>
  );
  // The first time, this waits until the code of the page is loaded.
  const kind = url.split(/[/?]/)[1] ?? "";
  if (!loaded.has(kind)) {
    const { prelude } = await prerenderToNodeStream(page);
    prelude.resume();
    loaded.add(kind);
  }
  // Leaves out what the browser doesn't need, so the page is short for AI agents.
  return renderToString(page)
    .replace(/^(<link rel="preload"[^>]*>)+/, "")
    .replaceAll(' data-discover="true"', "")
    .replaceAll(' xmlns="http://www.w3.org/2000/svg"', "");
}
