import type { ComponentType } from "react";

import type { ThemeId } from "../../../server/themes.ts";
import type { HomeProps } from "./home.tsx";
import type { Part } from "./look.ts";
import DarkLuxury from "./Theme01_DarkLuxury/Theme01.tsx";
import AwwadsWing, { AwwadsWingEnd, AwwadsWingMore } from "./Theme02_AwwadsWing/Theme02.tsx";
import MinimalEditorial, { MinimalEditorialEnd } from "./Theme03_MinimalEditorial/Theme03.tsx";
import NeoBrutalist, { NeoBrutalistEnd } from "./Theme04_NeoBrutalist/Theme04.tsx";
import ModernStudio, { ModernStudioEnd } from "./Theme05_ModernStudio/Theme05.tsx";
import Monochrome, { MonochromeEnd } from "./Theme06_Monochrome/Theme06.tsx";

interface OwnHome {
  Home: ComponentType<HomeProps>;
  More?: ComponentType<HomeProps>; // Below the request form, which then comes right after Home
  End?: ComponentType<HomeProps>; // Its own footer
  parts?: Part[]; // The shared parts between Home and the end, if not the usual ones
}

/* The looks with a home page of their own (isOnePage in their meta.ts). */
export const HOMES: Partial<Record<ThemeId, OwnHome>> = {
  "dark-luxury": { Home: DarkLuxury },
  "awwads-wing": { Home: AwwadsWing, More: AwwadsWingMore, End: AwwadsWingEnd },
  "minimal-editorial": { Home: MinimalEditorial, End: MinimalEditorialEnd },
  "neo-brutalist": { Home: NeoBrutalist, End: NeoBrutalistEnd, parts: ["steps", "reviews", "questions"] }, // Has its own styles
  "modern-studio": { Home: ModernStudio, End: ModernStudioEnd },
  "monochrome": { Home: Monochrome, End: MonochromeEnd },
};
