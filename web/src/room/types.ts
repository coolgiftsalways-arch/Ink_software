import type { QuoteDetails } from "../../../server/quote-details.ts";
import type { Wish } from "../../../server/wish.ts";
import type { BookingEnd, DepositState } from "../api.ts";

export interface Placement {
  x: number; // The middle of the design, as a share of the photo
  y: number;
  width: number;
  angle: number;
}

export type OwnColor = `#${string}`; // Mixed by the artist, like #c2185b

/* How the artist tattoos it. Older designs have none of this. */
export interface Look {
  curve?: number; // How far it bends around the arm, 0 is flat
  strength?: number; // How dark the ink is
  isFlipped?: boolean;
  ink?: "own" | "grey" | "black" | "red" | "blue" | "green" | "purple" | "brown" | "white" | OwnColor;
  fill?: "none" | "grey" | "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "purple" | "pink" | OwnColor;
  line?: "own" | "fine" | "bold";
  shade?: "own" | "soft" | "real" | "dots" | "lines";
}

/* The work itself, for the client to know. */
export interface Work {
  style?: string;
  needles?: string;
  sessions?: number | null;
  hours?: number | null;
}

export type Age = "fresh" | "healed" | "old";

/* One drawing or text on the photo. */
export interface Layer extends Placement, Look {
  photoId: string;
}
export const MAX_LAYERS = 6;

export interface Design extends Layer, Work {
  more?: Layer[]; // Lie on top of the first one, the last one highest
  bodyId: string | null;
  size: string;
  photoCm?: number | null; // How wide the whole photo is in reality, when it was measured
  pricePaise: number | null;
}

/* Everything on the photo, from the bottom to the top. */
export function layersOf(design: Design): Layer[] {
  return [design, ...(design.more ?? [])].map(
    ({ photoId, x, y, width, angle, curve, strength, isFlipped, ink, fill, line, shade }) =>
      ({ photoId, x, y, width, angle, curve, strength, isFlipped, ink, fill, line, shade }),
  );
}

export type Side = "artist" | "client";

export interface Post {
  number: number;
  author: Side;
  kind: "text" | "photo" | "design" | "approved" | "change" | "deposit" | "paid" | "received" | "missing" | "waived" | "refunded" | "move" | "kept" | "moved" | "cancelled";
  text: string;
  photoId: string | null;
  design: Design | null;
  about: number | null;
  amountPaise: number | null;
  createdAt: string;
}

export interface RoomPhoto {
  id: string;
  author: Side;
  kind: "body" | "design" | "other";
  width: number;
  height: number;
}

export interface RoomData {
  version: string;
  side: Side;
  studioName: string;
  slug: string;
  idea: string;
  placement: string;
  size: string;
  budget: string;
  status: "new" | "quoted" | "booked" | "completed" | "declined";
  posts: Post[];
  photos: RoomPhoto[];
  deposit: DepositState | null;
  booking: { startsAt: string; endsAt: string; wish: (Wish & { number: number }) | null } | null; // The wish waits for an answer
  ended: BookingEnd | null; // Why the last booking didn't happen
  quote: (QuoteDetails & { amountPaise: number }) | null; // Only if it says more than the price
  upiId: string;
  depositPaise: number; // Asked by itself after a yes
  read: number; // The last post this side saw before now
  seen: number; // The last post the other side saw
  client: { name: string; phone: string; isLockedOut: boolean } | null;
  consent: { signedAt: string; id: string | null } | null; // The id is for the artist
  consentForm: { text: string; questions: string[] } | null; // To be signed now
  aftercare: string; // When the tattoo is done
  review: { stars: number; text: string; reply: string } | null;
  canReview: boolean;
  added?: string;
}

export type LastPost = Pick<Post, "author" | "kind" | "text">;

/* The newest message, in one line of a list. */
export function lastWords(last: LastPost | null, me: Side): string {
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
  return last.author === me ? `You: ${words}` : words;
}

/* The newest design, and what the client said about it last. With a number, that older one. */
export function currentDesign(posts: Post[], number?: number) {
  const versions = posts.filter((post) => post.kind === "design");
  const post = versions.find((one) => one.number === number) ?? versions.at(-1);
  if (!post) return undefined;
  const answer = posts.findLast((other) => other.about === post.number);
  return {
    post,
    design: post.design!,
    version: versions.indexOf(post) + 1,
    isOld: post !== versions.at(-1),
    answer,
    state: answer?.kind === "approved" ? "approved" : answer ? "change" : "waiting",
  } as const;
}
