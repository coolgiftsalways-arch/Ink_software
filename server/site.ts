/* What the owner can change in the admin panel and everybody may see. The
   server, the pages it draws and the browser all read it from here. */
export const DEFAULT_SITE = {
  prices: { month: 499_00, year: 4_990_00, trialDays: 15 }, // In paise. A year has two months free
  contact: {
    email: "ink.convention.expo@gmail.com",
    phone: "+91 70392 35169",
    whatsapp: "https://wa.me/message/U536VCYKIRWMA1",
    street: "Plot C-66, G Block, Bandra Kurla Complex (BKC), Bandra East",
    city: "Mumbai",
    region: "Maharashtra",
    postcode: "400051",
    // Our own pages on other websites. Only real ones: AI agents compare them.
    profiles: [] as string[],
  },
  notice: { text: "", link: "", where: "both" as "site" | "artists" | "both" },
  home: {
    words: "Tattoo / Art / Culture / Music",
    about: "Everything a tattoo artist needs in one place: your own page, requests, bookings, and designs shown on your client’s skin.",
  },
  signUp: { isOpen: true, text: "" },
  looks: { hidden: [] as string[] }, // Themes that can't be chosen any more
  photos: {} as Record<string, number>, // Homepage photos 1 to 4 that were replaced, and when
};
export type Site = typeof DEFAULT_SITE;
export type SavedSite = Partial<Site>;

export let saved: SavedSite = {};
export let site: Site = DEFAULT_SITE;

export function applySite(next: SavedSite) {
  saved = next;
  site = { ...DEFAULT_SITE, ...next };
}

export const HOME_PHOTOS = 4;
