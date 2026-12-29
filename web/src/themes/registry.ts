/* The 20 themes, in the order of My page. To add one: a folder like the others,
   a line here and in themes.css, and its id in server/themes.ts. */
import type { Look } from "./look.ts";
import { meta as m01 } from "./Theme01_DarkLuxury/meta.ts";
import { meta as m02 } from "./Theme02_AwwadsWing/meta.ts";
import { meta as m03 } from "./Theme03_MinimalEditorial/meta.ts";
import { meta as m04 } from "./Theme04_NeoBrutalist/meta.ts";
import { meta as m05 } from "./Theme05_ModernStudio/meta.ts";
import { meta as m06 } from "./Theme06_Monochrome/meta.ts";
import { meta as m07 } from "./Theme07_VintageCraft/meta.ts";
import { meta as m08 } from "./Theme08_InkJournal/meta.ts";
import { meta as m09 } from "./Theme09_ArtisticCollage/meta.ts";
import { meta as m10 } from "./Theme10_CinematicPhoto/meta.ts";
import { meta as m11 } from "./Theme11_MinimalDark/meta.ts";
import { meta as m12 } from "./Theme12_CleanWhite/meta.ts";
import { meta as m13 } from "./Theme13_SplitGrid/meta.ts";
import { meta as m14 } from "./Theme14_BoldType/meta.ts";
import { meta as m15 } from "./Theme15_ModernNeon/meta.ts";
import { meta as m16 } from "./Theme16_OrientalInk/meta.ts";
import { meta as m17 } from "./Theme17_NatureInk/meta.ts";
import { meta as m18 } from "./Theme18_Futuristic/meta.ts";
import { meta as m19 } from "./Theme19_ArtGallery/meta.ts";
import { meta as m20 } from "./Theme20_RawStudio/meta.ts";

export const THEMES: Look[] = [
  m01, m02, m03, m04, m05, m06, m07, m08, m09, m10,
  m11, m12, m13, m14, m15, m16, m17, m18, m19, m20,
];
