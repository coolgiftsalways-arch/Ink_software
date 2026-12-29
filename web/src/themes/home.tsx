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

/* Covers a photo of the work. A tap opens it. */
export function OpenPhoto({ photo, onPhoto }: { photo: Photo; onPhoto: (photo: Photo) => void }) {
  return <button type="button" className="home-open" aria-label={`Open ${photo.title || "this tattoo"}`} onClick={() => onPhoto(photo)} />;
}

export function toTop() {
  window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
