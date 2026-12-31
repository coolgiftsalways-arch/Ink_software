/* Where a client came from. The website and the server share the list. */
export const SOURCES = {
  booking_link: "Your link",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  google: "Google",
  directory: "Find an artist",
  walk_in: "Walk-in",
  call: "Phone call",
  friend: "A friend told them",
  other: "Something else",
} as const;
export type Source = keyof typeof SOURCES;

/* What the artist can choose for somebody they add by hand. */
export const BY_HAND = ["instagram", "whatsapp", "walk_in", "call", "friend", "other"] as const satisfies Source[];
/* What a link or another website can say. Anything else is just "your link". */
export const FROM_LINK = ["booking_link", "instagram", "whatsapp", "google", "directory"] as const satisfies Source[];

export const sourceName = (source: string) => SOURCES[source as Source] ?? SOURCES.booking_link;
