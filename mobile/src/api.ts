import Constants from "expo-constants";
import { Platform } from "react-native";

/* While developing, the backend runs on the same computer as Expo, so the
   phone finds both at the same address. A live app sets EXPO_PUBLIC_API_URL. */
const computer = Constants.expoConfig?.hostUri?.split(":")[0] ?? "localhost";
export const SERVER = process.env.EXPO_PUBLIC_API_URL ?? `http://${computer}:3000`;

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

let token = "";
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
    if (!response.ok) throw new ApiError(data.message ?? "Something went wrong. Try again.", response.status);
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(`Can’t reach the server at ${SERVER}. Is it running, and is the phone on the same Wi-Fi?`, 0);
  } finally {
    clearTimeout(timer);
  }
}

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
  slug: string;
}
