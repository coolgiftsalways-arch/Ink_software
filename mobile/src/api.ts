import Constants from "expo-constants";
import { Platform } from "react-native";

/* While developing, the backend runs on the same computer as Expo, so the
   phone finds both at the same address. A finished app uses the live site. */
const LIVE = "https://inkconvention.com";
const computer = Constants.expoConfig?.hostUri?.split(":")[0] ?? "localhost";
export const SERVER = process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? `http://${computer}:3000` : LIVE);
const isLive = SERVER.startsWith("https:");

const SYSTEM = { android: "Android", ios: "iPhone" }[Platform.OS as string] ?? "Browser";
const TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/* The two apps of this project. */
export const IS_PRO = process.env.EXPO_PUBLIC_APP === "pro";

let token = "";
let onLoggedOut = () => {};
export const whenLoggedOut = (work: () => void) => {
  onLoggedOut = work;
};
export const setToken = (value: string) => {
  token = value;
};

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${SERVER}/api${path}`, {
      method,
      signal: stop.signal,
      credentials: "omit", // The app logs in with its token, never with cookies.
      headers: {
        "X-Ink-App": SYSTEM,
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && token) onLoggedOut(); // Logged out from another device
    if (!response.ok) throw new ApiError(data.message ?? "Something went wrong. Try again.", response.status);
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      isLive
        ? "Can’t connect. Check your internet and try again."
        : `Can’t reach the server at ${SERVER}. Is it running, and is the phone on the same Wi-Fi?`,
      0,
    );
  } finally {
    clearTimeout(timer);
  }
}

/* Photos in a chat are private, so they need the login too. */
export const roomPhotoUrl = (enquiryId: string, id: string) => `${SERVER}/api/rooms/${enquiryId}/photos/${id}`;
export const loginHeader = () => ({ Authorization: `Bearer ${token}` });

export const photoUrl = (slug: string, id: string, size: "small" | "large" = "small") =>
  `${SERVER}/api/book/${slug}/photos/${id}/${size}.jpg`;

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

export interface ArtistCard {
  slug: string;
  name: string;
  city: string;
  styles: string[];
  startingPricePaise: number | null;
  coverId: string;
  profilePhotoId: string | null;
}

export interface Photo {
  id: string;
  title: string;
  style: string;
  width: number;
  height: number;
}

export interface ArtistPage {
  slug: string;
  name: string;
  city: string;
  bio: string;
  startedYear: number | null;
  styles: string[];
  startingPricePaise: number | null;
  hours: string;
  photos: Photo[];
  profilePhotoId: string | null;
}

export interface Studio {
  name: string;
  city: string;
  address: string;
  slug: string;
  upiId: string;
  depositPaise: number;
}

/* ---------- For the artist ---------- */

export type Status = "new" | "quoted" | "booked" | "completed" | "declined";

export const STATUS_LABELS: Record<Status, string> = {
  new: "New",
  quoted: "Quoted",
  booked: "Booked",
  completed: "Completed",
  declined: "Declined",
};

export interface EnquiryRow {
  id: string;
  status: Status;
  idea: string;
  budget: string;
  createdAt: string;
  clientName: string;
  pricePaise?: number | null;
  isDue: boolean;
  unread: number;
}

export interface EnquiryPage {
  enquiries: EnquiryRow[];
  hasMore: boolean;
  counts: Partial<Record<Status, number>>;
  dueCount: number;
}

export interface Quote {
  id: string;
  amountPaise: number;
  offeredDate: string | null;
  offeredTime: string;
  message: string;
}

export interface Deposit {
  number: number; // The post that asked for it
  amountPaise: number;
  state: "asked" | "paid" | "received" | "waived" | "refunded"; // "paid": the client says so
  isMissing: boolean;
  note: string;
}

export interface Enquiry extends EnquiryRow {
  room: string; // The end of the client's private link
  design: "design" | "approved" | "change" | null;
  deposit: Deposit | null;
  placement: string;
  size: string;
  preferredDate: string | null;
  clientPhone: string;
  photoId: string | null; // "I want something like this"
  photoTitle: string | null;
  followUpOn: string | null;
  startsAt: string | null; // The booking
  endsAt: string | null;
  quotes: Quote[]; // Newest first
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

export interface Portfolio {
  details: {
    bio: string;
    startedYear: number | null;
    styles: string[];
    startingPricePaise: number | null;
    instagram: string;
    hours: string;
    showAddress: boolean;
    questions: { question: string; answer: string }[];
  };
  photos: Photo[];
  profilePhotoId: string | null;
  allStyles: string[];
}

/* ---------- The Design Room ---------- */

export interface Placement {
  x: number; // The middle of the design, as a share of the photo
  y: number;
  width: number;
  angle: number;
}

export interface Layer extends Placement {
  photoId: string;
  isFlipped?: boolean;
}

export interface Design extends Layer {
  bodyId: string | null;
  size: string;
  pricePaise: number | null;
  // Set on the website. The app keeps them, but shows the design without them.
  curve?: number;
  strength?: number;
  more?: Layer[]; // Other designs and texts on the same photo
  ink?: string;
  fill?: string;
  line?: string;
  shade?: string;
  style?: string;
  needles?: string;
  sessions?: number | null;
  hours?: number | null;
}

export type PostKind =
  | "text" | "photo" | "design" | "approved" | "change"
  | "deposit" | "paid" | "received" | "missing" | "waived" | "refunded" | "move" | "kept" | "moved" | "cancelled";

export interface Post {
  number: number;
  author: "artist" | "client";
  kind: PostKind;
  text: string;
  photoId: string | null;
  design: Design | null;
  about: number | null;
  amountPaise: number | null;
  createdAt: string;
}

export interface RoomPhoto {
  id: string;
  author: "artist" | "client";
  kind: "body" | "design" | "other";
  width: number;
  height: number;
}

export interface Room {
  version: string;
  studioName: string;
  idea: string;
  status: Status;
  posts: Post[];
  photos: RoomPhoto[];
  deposit: Deposit | null;
  upiId: string;
  depositPaise: number;
  seen: number; // The last post the client saw
  client: { name: string; phone: string; isLockedOut: boolean };
  added?: string;
}

export interface Chat {
  id: string;
  clientName: string;
  idea: string;
  at: string;
  unread: number;
  last: Pick<Post, "author" | "kind" | "text"> | null;
}

/* The newest message, in one line of a list. */
export function lastWords(last: Chat["last"]) {
  if (!last) return "";
  const words = {
    text: last.text,
    photo: "Photo",
    design: last.text ? `Design: ${last.text}` : "Design",
    approved: "Approved the design",
    change: last.text ? `Please change: ${last.text}` : "Moved the design",
    deposit: "Asked for the deposit",
    paid: "Paid the deposit",
    received: "Deposit received",
    missing: "The deposit hasn’t arrived yet",
    waived: "No deposit needed",
    refunded: "Deposit sent back",
    move: "Asked for a new date",
    kept: "The booked date stays",
    moved: "Booked the new date",
    cancelled: "Cancelled the booking",
  }[last.kind];
  return last.author === "artist" ? `You: ${words}` : words;
}
