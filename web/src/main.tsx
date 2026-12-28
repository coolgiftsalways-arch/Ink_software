import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "@fontsource/bebas-neue";
import "@fontsource-variable/dm-sans";

import App from "./App.tsx";
import { offerTools } from "./agent-tools.ts";
import "./style.css";

const root = document.getElementById("root")!;
const site = (
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);

// The public pages arrive as finished HTML, the others are empty.
if (root.hasChildNodes()) hydrateRoot(root, site);
else createRoot(root).render(site);

offerTools();
