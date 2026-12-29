import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "@fontsource/bebas-neue";
import "@fontsource-variable/cormorant-garamond";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/manrope";

import "./Style/Bookings.css";
import "./Style/looks.css";

import { applySite } from "../../server/site.ts";
import App from "./App.tsx";
import { offerTools } from "./agent-tools.ts";
import { isDrawn, Start } from "./start.ts";
import "./style.css";
import "./Style/artist-page.css"; // After style.css, which it changes
import "./Style/artist-colors.css";
import "./Style/site-sections.css";
import "./Style/style-pick.css";
import "./Style/look-covers.css";
import "./themes/themes.css"; // The folder of each look, after what they share
import "./Style/my-page.css";

const root = document.getElementById("root")!;
const start = JSON.parse(document.getElementById("start")?.textContent ?? "{}");
const site = document.getElementById("site")?.textContent;
// With "npm run dev" it isn't in the page yet.
if (import.meta.env.DEV) applySite(await fetch("/api/site").then((answer) => answer.json()).catch(() => ({})));
else if (site) applySite(JSON.parse(site));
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
