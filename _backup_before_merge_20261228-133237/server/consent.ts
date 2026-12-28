import { eq } from "drizzle-orm";
import { z } from "zod";

import { studioTexts } from "../database/schema.ts";
import type { Database } from "./db.ts";
import { indiaDay } from "./time.ts";

/* Asked in every form. "Yes" doesn't stop anything, the artist decides. */
export const QUESTIONS = [
  "Do you have an allergy, for example to latex, ink, metals or creams?",
  "Do you have a skin condition where the tattoo goes, such as eczema, psoriasis or keloids?",
  "Do you have diabetes, epilepsy, a heart condition or a bleeding disorder?",
  "Do you take blood thinners or other medicine?",
  "Are you pregnant or breastfeeding?",
  "Have you ever fainted during a tattoo, piercing or injection?",
];

export const STANDARD = {
  consent: `I am 18 or older, and I want this tattoo from [studio].
I understand that a tattoo is permanent. Removing it is expensive, takes many sessions and can leave a scar.
I have seen the design, its size, its place and the spelling of any words, and I agree with them.
I understand the risks: pain, swelling, bleeding, infection, an allergic reaction and scars.
I understand that colours and lines can look different on my skin and change with time.
I will not come under the influence of alcohol or drugs.
I will follow the aftercare instructions. I will see a doctor if I think something is wrong.
I have answered the health questions honestly, and I will tell [studio] if something changes before the tattoo.`,
  aftercare: `Leave the bandage or film on for as long as I told you.
Wash your hands first. Then wash the tattoo gently with lukewarm water and mild soap without perfume, and pat it dry with clean tissue.
Put on a thin layer of the cream we talked about, 2 to 3 times a day.
Don't scratch, rub or pick at the scabs. They fall off by themselves.
For 2 to 3 weeks: no swimming, no long baths, no steam, and keep it out of the sun.
Wear loose, clean clothes over it.
See a doctor if it gets hotter, more swollen or more painful after a few days, if there is pus, or if you get a fever.`,
};

export async function readTexts(tx: Database, studioId: string, studioName: string) {
  const [own] = await tx.select().from(studioTexts).where(eq(studioTexts.studioId, studioId));
  const fill = (text: string) => text.replaceAll("[studio]", studioName);
  return {
    consent: fill(own?.consent || STANDARD.consent),
    aftercare: fill(own?.aftercare || STANDARD.aftercare),
  };
}

const eighteenYearsAgo = () => {
  const today = indiaDay();
  return `${Number(today.slice(0, 4)) - 18}${today.slice(4)}`;
};

export const consentForm = z
  .object({
    legalName: z.string().trim().min(2, "Enter your full name.").max(100, "That name is too long."),
    birthDate: z.iso
      .date("Enter your date of birth.")
      .refine((day) => day > "1900-01-01", "Check your date of birth.")
      .refine((day) => day <= eighteenYearsAgo(), "You must be 18 or older to get a tattoo."),
    emergency: z.string().trim().max(120, "Keep the emergency contact shorter."),
    answers: z.array(z.boolean("Answer every question.")).length(QUESTIONS.length, "Answer every question."),
    notes: z.string().trim().max(1000, "Keep the notes shorter."),
    agreed: z.literal(true, "Tick the box to agree."),
    signature: z
      .string("Sign with your finger or mouse.")
      .regex(/^M[\d .ML]{20,30000}$/, "Sign with your finger or mouse."),
    text: z.string().max(8000), // What they saw. It must still be the current text.
  })
  .refine(({ answers, notes }) => !answers.includes(true) || notes, "You said yes to a question. Tell your artist a little more.");
