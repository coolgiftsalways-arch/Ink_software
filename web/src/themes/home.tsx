import type { CSSProperties } from "react";

import type { Photo } from "../api.ts";
import { clientPhone } from "../../../server/phone.ts";

/* What the home page of a look gets from pages/Booking.tsx. */
export interface HomeProps {
  slug: string;
  name: string;
  city: string;
  bio: string;
  photos: Photo[];
  reviews: number;
  years: number;
  heroTitle: string;
  heroText: string;
  heroImageId: string | null;
  logoId: string | null;
  aboutPhotoId: string | null;
  contactImageId: string | null;
  styles: string[];
  awards: { title: string; year: string }[];
  contactPhone: string;
  contactEmail: string;
  address: string;
  instagram: string;
  hours: string;
  startingPricePaise: number | null;
  onPage: (page: string) => void;
  onBook: () => void;
  onPhoto: (photo: Photo) => void;
  onRequest: (start: RequestStart) => void;
}

/* The first answers of a request. The request form asks the rest. */
export interface RequestStart {
  name: string;
  phone: string;
  idea: string;
}

/* For the short form of a look: opens the request form with these answers in it. */
export function startOf(form: HTMLFormElement): RequestStart {
  const values = new FormData(form);
  const text = (name: string) => String(values.get(name) ?? "").trim();
  return { name: text("name"), phone: text("phone"), idea: text("idea") };
}

export const instagramLink = (handle: string) => `https://www.instagram.com/${encodeURIComponent(handle.replace(/^@/, ""))}`;

/* "" when the number can't be on WhatsApp, such as a landline. */
export const whatsappLink = (phone: string) => (clientPhone(phone) ? `https://wa.me/${clientPhone(phone)}` : "");

export const callLink = (phone: string) => `tel:${phone.replace(/[^+0-9]/g, "")}`;

/* The styles that have a photo, for the buttons above the work. */
export const photoStyles = (photos: Photo[]) => [...new Set(photos.map((photo) => photo.style).filter(Boolean))];

/* For a big title: --long is its longest word in letters, and a long title gets smaller. */
export function fitting(title: string) {
  const long = Math.max(4, ...title.split(/\s+/).map((word) => word.length));
  return { "--long": long, "--big": title.length > 32 ? 0.5 : title.length > 18 ? 0.7 : 1 } as CSSProperties;
}

/* The photos of a strip that moves by itself hold every photo twice. Only with
   enough of them, or the same photo would show twice side by side. */
export function endless(work: Photo[], enough = 5) {
  const isEndless = work.length >= enough;
  return { loop: isEndless ? [...work, ...work] : work, count: isEndless ? work.length : 0 };
}

/* Covers a photo of the work. A tap opens it. The second one of a strip is left out for the keyboard. */
export function OpenPhoto({ photo, isCopy, onPhoto }: { photo: Photo; isCopy?: boolean; onPhoto: (photo: Photo) => void }) {
  return <button type="button" className="home-open" tabIndex={isCopy ? -1 : undefined} aria-label={`Open ${photo.title || "this tattoo"}`} onClick={() => onPhoto(photo)} />;
}

export function toTop() {
  window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
