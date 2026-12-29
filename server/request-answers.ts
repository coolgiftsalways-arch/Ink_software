/* The extra questions in the request form. Nobody has to answer them. The
   form, the server and the artist's screens share this list. */
export const REQUEST_QUESTIONS = [
  { name: "firstTattoo", ask: "Is this your first tattoo?", label: "First tattoo", options: ["Yes", "No"] },
  { name: "coverUp", ask: "Does it cover an old tattoo?", label: "Cover-up", options: ["Yes", "No"] },
  { name: "colour", ask: "Colour, or black and grey?", label: "Colours", options: ["Black and grey", "Colour", "Not sure"] },
] as const;

export type RequestAnswers = Partial<Record<(typeof REQUEST_QUESTIONS)[number]["name"], string>>;
