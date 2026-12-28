import type { DepositState } from "../api.ts";

export interface Placement {
  x: number; // The middle of the design, as a share of the photo
  y: number;
  width: number;
  angle: number;
}

/* How the artist tattoos it. Older designs have none of this. */
export interface Look {
  curve?: number; // How far it bends around the arm, 0 is flat
  strength?: number; // How dark the ink is
  isFlipped?: boolean;
  ink?: "own" | "grey" | "black" | "red" | "blue" | "green" | "purple" | "brown" | "white";
  fill?: "none" | "grey" | "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "purple" | "pink";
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

export interface Design extends Placement, Look, Work {
  photoId: string;
  bodyId: string | null;
  size: string;
  pricePaise: number | null;
}

export type Side = "artist" | "client";

export interface Post {
  number: number;
  author: Side;
  kind: "text" | "photo" | "design" | "approved" | "change" | "deposit" | "paid" | "received" | "missing" | "waived";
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
  upiId: string;
  depositPaise: number; // Asked by itself after a yes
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
  }[last.kind];
  return last.author === me ? `You: ${words}` : words;
}

/* The newest design, and what the client said about it last. */
export function currentDesign(posts: Post[]) {
  const versions = posts.filter((post) => post.kind === "design");
  const post = versions.at(-1);
  if (!post) return undefined;
  const answer = posts.findLast((other) => other.about === post.number);
  return {
    post,
    design: post.design!,
    version: versions.length,
    answer,
    state: answer?.kind === "approved" ? "approved" : answer ? "change" : "waiting",
  } as const;
}
