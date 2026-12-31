/* The new date a client asks for. In the chat it is one text: the day and the
   part of the day, and their words below it. */
export const PARTS = { any: "any time", morning: "in the morning", afternoon: "in the afternoon", evening: "in the evening" } as const;
export type Part = keyof typeof PARTS;

export interface Wish {
  day: string; // Such as 2027-01-09
  part: Part;
  note: string;
}

export const writeWish = ({ day, part, note }: Wish) => `${day} ${part}\n${note}`.trim();

export function readWish(text: string): Wish {
  const [first = "", ...rest] = text.split("\n");
  const [day = "", part = ""] = first.split(" ");
  return { day, part: part in PARTS ? (part as Part) : "any", note: rest.join("\n") };
}
