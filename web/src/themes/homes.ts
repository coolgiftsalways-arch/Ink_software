import type { ComponentType } from "react";

import type { ThemeId } from "../../../server/themes.ts";
import type { HomeProps } from "./home.tsx";
import type { Part } from "./look.ts";

interface OwnHome {
  Home: ComponentType<HomeProps>;
  More?: ComponentType<HomeProps>; // Below the request form, which then comes right after Home
  End?: ComponentType<HomeProps>; // Its own footer
  parts?: Part[]; // The shared parts between Home and the end, if not the usual ones
}

/* The styles of each look, and for some a home page of their own (isOnePage in
   their meta.ts). A client's phone only loads the look of that artist. */
const LOOKS: Record<ThemeId, { styles: () => Promise<unknown>; home?: () => Promise<OwnHome> }> = {
  "dark-luxury": {
    styles: () => import("./Theme01_DarkLuxury/theme.css"),
    home: () => import("./Theme01_DarkLuxury/Theme01.tsx").then((file) => ({ Home: file.default })),
  },
  "awwads-wing": {
    styles: () => import("./Theme02_AwwadsWing/theme.css"),
    home: () => import("./Theme02_AwwadsWing/Theme02.tsx").then((file) => ({ Home: file.default, More: file.AwwadsWingMore, End: file.AwwadsWingEnd })),
  },
  "minimal-editorial": {
    styles: () => import("./Theme03_MinimalEditorial/theme.css"),
    home: () => import("./Theme03_MinimalEditorial/Theme03.tsx").then((file) => ({ Home: file.default, End: file.MinimalEditorialEnd })),
  },
  "neo-brutalist": {
    styles: () => import("./Theme04_NeoBrutalist/theme.css"),
    home: () => import("./Theme04_NeoBrutalist/Theme04.tsx").then((file) => ({ Home: file.default, End: file.NeoBrutalistEnd, parts: ["steps", "reviews", "questions"] })),
  },
  "modern-studio": {
    styles: () => import("./Theme05_ModernStudio/theme.css"),
    home: () => import("./Theme05_ModernStudio/Theme05.tsx").then((file) => ({ Home: file.default, End: file.ModernStudioEnd })),
  },
  "monochrome": {
    styles: () => import("./Theme06_Monochrome/theme.css"),
    home: () => import("./Theme06_Monochrome/Theme06.tsx").then((file) => ({ Home: file.default, End: file.MonochromeEnd })),
  },
  "vintage-craft": {
    styles: () => import("./Theme07_VintageCraft/theme.css"),
    home: () => import("./Theme07_VintageCraft/Theme07.tsx").then((file) => ({ Home: file.default, End: file.VintageCraftEnd })),
  },
  "ink-journal": {
    styles: () => import("./Theme08_InkJournal/theme.css"),
    home: () => import("./Theme08_InkJournal/Theme08.tsx").then((file) => ({ Home: file.default })),
  },
  "artistic-collage": {
    styles: () => import("./Theme09_ArtisticCollage/theme.css"),
    home: () => import("./Theme09_ArtisticCollage/Theme09.tsx").then((file) => ({ Home: file.default })),
  },
  "cinematic-photo": { styles: () => import("./Theme10_CinematicPhoto/theme.css") },
  "minimal-dark": { styles: () => import("./Theme11_MinimalDark/theme.css") },
  "clean-white": { styles: () => import("./Theme12_CleanWhite/theme.css") },
  "split-grid": { styles: () => import("./Theme13_SplitGrid/theme.css") },
  "bold-type": { styles: () => import("./Theme14_BoldType/theme.css") },
  "modern-neon": { styles: () => import("./Theme15_ModernNeon/theme.css") },
  "oriental-ink": { styles: () => import("./Theme16_OrientalInk/theme.css") },
  "nature-ink": { styles: () => import("./Theme17_NatureInk/theme.css") },
  "futuristic": { styles: () => import("./Theme18_Futuristic/theme.css") },
  "art-gallery": { styles: () => import("./Theme19_ArtGallery/theme.css") },
  "raw-studio": { styles: () => import("./Theme20_RawStudio/theme.css") },
};

const loaded = new Map<ThemeId, OwnHome | undefined>();

/* Before a page in this look is drawn, in the browser and on the server. */
export async function loadLook(id: ThemeId) {
  if (loaded.has(id)) return;
  const { styles, home } = LOOKS[id];
  const [own] = await Promise.all([home?.(), styles()]);
  loaded.set(id, own);
}

export const isLoaded = (id: ThemeId) => loaded.has(id);
export const homeOf = (id: ThemeId) => loaded.get(id);
