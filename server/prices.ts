/* What a plan costs and what is in it. The server and the website share it. */
export const TRIAL_DAYS = 15;
export const PLANS = {
  month: { pricePaise: 499_00, months: 1, name: "monthly plan" },
  year: { pricePaise: 4_990_00, months: 12, name: "yearly plan" }, // Two months free
};
export type PlanName = keyof typeof PLANS;
export const PRICES = { month: PLANS.month.pricePaise, year: PLANS.year.pricePaise };

/* Only what really works today. */
export const INCLUDED = [
  "Your own page with up to 40 photos",
  "A place in Find an artist",
  "Requests with the idea, size, spot and budget",
  "Chat with clients, who need no login",
  "The Design Room: your design on their skin",
  "Quotes, bookings and a calendar",
  "Deposits straight to your own UPI",
  "Consent forms and client history",
  "Reviews, only from clients you tattooed",
  "Reminders and aftercare messages",
];
