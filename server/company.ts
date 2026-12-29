import { site } from "./site.ts";

/* Who we are. The website, the structured data and the texts for AI agents
   share it. The owner changes the contact details in the admin panel. */
export const COMPANY = {
  name: "Ink Convention",
  text: "Ink Convention helps tattoo artists in India get booked, and helps people find a tattoo artist. Artists get their own page, requests, chat, bookings and designs shown on the client’s skin.",
  get email() { return site.contact.email; },
  get phone() { return site.contact.phone; },
  get whatsapp() { return site.contact.whatsapp; },
  get street() { return site.contact.street; },
  get city() { return site.contact.city; },
  get region() { return site.contact.region; },
  get postcode() { return site.contact.postcode; },
};

export const profiles = () => [COMPANY.whatsapp, ...site.contact.profiles].filter(Boolean);

// In the browser tab and in Google
export const HOME_TITLE = "Ink Convention | Website and booking software for tattoo artists";
