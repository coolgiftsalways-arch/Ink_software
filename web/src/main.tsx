import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "@fontsource/bebas-neue";
import "@fontsource-variable/cormorant-garamond";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/manrope";

import "./Style/fonts.css";
import "./Style/Bookings.css";
import "./Style/looks.css";

import { applySite } from "../../server/site.ts";
import App from "./App.tsx";
import { offerTools } from "./agent-tools.ts";
import { reloadAfterUpdate } from "./load.ts";
import { isDrawn, Start } from "./start.ts";
import "./style.css";
import "./Style/artist-page.css"; // After style.css, which it changes
import "./Style/artist-colors.css";
import "./Style/site-sections.css";
import "./Style/style-pick.css";
import "./Style/look-covers.css";
import "./Style/my-page.css";

const root = document.getElementById("root")!;
const start = JSON.parse(document.getElementById("start")?.textContent ?? "{}");
const site = document.getElementById("site")?.textContent;
// With "npm run dev" it isn't in the page yet.
if (import.meta.env.DEV) applySite(await fetch("/api/site").then((answer) => answer.json()).catch(() => ({})));
else if (site) applySite(JSON.parse(site));
reloadAfterUpdate();

// The look of the artist, so the page that is already on the screen can wake up as it is.
const artist = Object.entries(start).find(([path]) => path.startsWith("/book/"))?.[1] as { theme?: string } | undefined;
if (artist) {
  const [{ lookFor }, { loadLook }] = await Promise.all([import("./themes.ts"), import("./themes/homes.ts")]);
  await loadLook(lookFor(location.search, artist.theme).id).catch(() => {}); // The page then tries again
}

const page = (
  <StrictMode>
    <BrowserRouter>
      <Start value={start}>
        <App />
      </Start>
    </BrowserRouter>
  </StrictMode>
);

if (isDrawn()) hydrateRoot(root, page);
else createRoot(root).render(page);

offerTools();
