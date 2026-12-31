import type { QuoteDetails } from "../../server/quote-details.ts";
import type { Wish } from "../../server/wish.ts";
import type { RequestAnswers } from "../../server/request-answers.ts";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/* Tells the app that the login has ended. */
export const LOGGED_OUT = "ink:logged-out";

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? "GET",
      headers: options.body ? { "Content-Type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError(0, "No connection. Check your internet and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event(LOGGED_OUT));
    throw new ApiError(
      response.status,
      data?.message ?? "Something went wrong. Please try again.",
    );
  }
  return data as T;
}

export interface Studio {
  name: string;
  city: string;
  address: string;
  slug: string;
  upiId: string;
  depositPaise: number;
  theme: string;
}

/* The artist's own plan. Missing while everything is free. */
export interface Plan {
  state: "trial" | "paid" | "over";
  until: string;
  prices: Record<PlanName, number>;
  autopay: { plan: PlanName; amountPaise: number; isRetrying: boolean; nextChargeAt: string | null } | null;
}
export type PlanName = "month" | "year";

export interface Review {
  id: string;
  name: string;
  stars: number;
  text: string;
  reply: string;
  createdAt: string;
}

export interface DepositState {
  number: number; // The post that asked for it
  amountPaise: number;
  state: "asked" | "paid" | "received" | "waived" | "refunded"; // "paid": the client says so
  isMissing: boolean;
  note: string;
}

export type Status = "new" | "quoted" | "booked" | "completed" | "declined";

export interface EnquiryRow {
  id: string;
  status: Status;
  idea: string;
  budget: string;
  createdAt: string;
  clientName: string;
  pricePaise?: number | null;
  isDue: boolean;
  unread: number; // New posts in the Design Room
  ended?: BookingEnd | null; // Why the last booking didn't happen
  wantsNewDate?: boolean;
}

export type BookingEnd = "client_cancelled" | "artist_cancelled" | "no_show";
export const END_LABELS: Record<BookingEnd, string> = {
  client_cancelled: "Client cancelled",
  artist_cancelled: "You cancelled",
  no_show: "Didn’t come",
};

export interface Enquiry extends Omit<EnquiryRow, "ended"> {
  room: string; // The end of the client's private link
  hasLinkEnded: boolean; // Nothing happened for too long
  source: string; // server/sources.ts
  wish: (Wish & { number: number }) | null; // The new date the client asks for
  lastTerms: string; // From the newest quote that had any
  ended: { kind: BookingEnd; startsAt: string | null; createdAt: string }[]; // Newest first
  design: "design" | "approved" | "change" | null;
  deposit: DepositState | null;
  placement: string;
  size: string;
  consentId: string | null; // The signed form
  review: { stars: number; text: string } | null;
  clientId: string;
  preferredDate: string | null;
  clientPhone: string;
  photoId: string | null; // "I want something like this"
  clientPhotos: string[]; // In the Design Room
  themeId: string | null; // The tattoo style the client picked
  answers: RequestAnswers | null;
  photoTitle: string | null;
  followUpOn: string | null;
  startsAt: string | null; // The booking
  endsAt: string | null;
  events: { id: string; toStatus: Status; createdAt: string; isByHand: boolean }[];
  quotes: Quote[]; // Newest first
  messages: AutoMessage[];
}

export interface Quote {
  id: string;
  amountPaise: number;
  offeredDate: string | null;
  offeredTime: string;
  message: string;
  details: QuoteDetails | null;
  createdAt: string;
}

export interface Photo {
  id: string;
  title: string;
  style: string;
  width: number;
  height: number;
}

/* What an artist can add to their page (server/extras.ts). */
export interface ArtistExtras {
  heroTitle: string;
  heroText: string;
  contactPhone: string; // Public, never the login number
  contactEmail: string;
  awards: { title: string; year: string }[];
}

/* The single pictures of the page. Each holds a photo id, or null. */
export interface ArtistSlots {
  hero: string | null;
  profile: string | null;
  contact: string | null;
  logo: string | null;
}

export interface PortfolioDetails {
  bio: string;
  startedYear: number | null;
  styles: string[];
  startingPricePaise: number | null;
  instagram: string;
  hours: string;
  questions: { question: string; answer: string }[];
}

export interface Appointment {
  enquiryId: string;
  startsAt: string;
  endsAt: string;
  clientName: string;
  idea: string;
  placement: string;
  isDone: boolean;
}

/* The artist's own note on a day. `time` is "16:30", or empty for the whole day. */
export interface CalendarNote {
  id: string;
  day: string;
  time: string;
  text: string;
}

export interface Schedule {
  thisWeek: { from: string; to: string; appointments: Appointment[] };
  lastWeek: { from: string; to: string; appointments: Appointment[] };
}

export interface Stats {
  month: string;
  glance: {
    week: { from: string; to: string; enquiries: number; sessions: number };
    lastWeek: { from: string; to: string; enquiries: number; sessions: number };
    thisMonth: { month: string; enquiries: number; sessions: number };
    lastMonth: { month: string; enquiries: number; sessions: number };
  };
  enquiries: { total: number; new: number; quoted: number; booked: number; completed: number; declined: number };
  bookings: number;
  money: { bookedPaise: number; donePaise: number; unpriced: number; depositsPaise: number; refundedPaise: number };
  cancelled: number;
  noShows: number;
  sources: { name: string; total: number; booked: number }[];
  trend: { month: string; enquiries: number; bookings: number }[];
}

export interface AutoMessage {
  id: string;
  title: string;
  body: string;
  status: "scheduled" | "sending" | "sent" | "skipped" | "failed";
  reason: string;
  sendAt: string;
  sentAt: string | null;
}

export interface Automation {
  kind: string;
  title: string;
  when: string;
  to: "client" | "artist";
  preview: string;
  enabled: boolean;
  sending: "live" | "test" | "not_set_up";
}

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

export const STATUS_LABELS: Record<Status, string> = {
  new: "New",
  quoted: "Quoted",
  booked: "Booked",
  completed: "Completed",
  declined: "Declined",
};

/* ---------- Dates ---------- */

export function timeAgo(value: string): string {
  const minutes = Math.floor((Date.now() - Date.parse(value)) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} hr ago`;
  return new Date(value).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
}

export const dateTime = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

export const dateOf = (value: string) =>
  new Date(value).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

/* A plain day such as 2027-01-08, without time zone surprises. */
export const longDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });

/* Times are always shown in Indian time, wherever the artist is. */
const india = (locale: string, options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", ...options });
  return (value: string | number) => format.format(new Date(value));
};
const isoDay = india("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });

export const indiaDay = (value: string | number = Date.now()) => isoDay(value);
export const clock = india("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
export const clock24 = india("en-GB", { hour: "2-digit", minute: "2-digit" });

export const addDays = (day: string, amount: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + amount * 86_400_000).toISOString().slice(0, 10);

export const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
