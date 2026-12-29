import { site } from "./site.ts";

/* What a plan costs and what is in it. The server and the website share it.
   The owner changes the prices and the free days in the admin panel. */
export const trialDays = () => site.prices.trialDays;
export const PLANS = {
  month: { get pricePaise() { return site.prices.month; }, months: 1, name: "monthly plan" },
  year: { get pricePaise() { return site.prices.year; }, months: 12, name: "yearly plan" },
};
export type PlanName = keyof typeof PLANS;
export const PRICES = {
  get month() { return site.prices.month; },
  get year() { return site.prices.year; },
};

/* Only what really works today. The same in every plan. */
export const FEATURES = [
  {
    name: "Your page",
    items: ["Your own page with up to 40 photos", "A place in Find an artist", "Reviews, only from clients you tattooed"],
  },
  {
    name: "Your clients",
    items: [
      "Requests with the idea, size, spot and budget",
      "Chat with clients, who need no login",
      "The Design Room: your design on their skin",
    ],
  },
  {
    name: "Your business",
    items: [
      "Quotes, bookings and a calendar",
      "Deposits straight to your own UPI",
      "Consent forms and client history",
      "Reminders and aftercare messages",
    ],
  },
];
