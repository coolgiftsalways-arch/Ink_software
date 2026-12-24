import { rupees, type PortfolioDetails } from "./api.ts";
import { BUDGETS, PLACES, SIZES } from "./options.ts";

/* What the assistant on the artist's page says by itself: it looks for words it
   knows, and every answer is written here or by the artist. With `ai`, the real
   AI (server/ai.ts) should answer instead, and this answer is the reserve. */

export interface AssistantArtist extends PortfolioDetails {
  name: string;
  city: string;
  address: string;
  photos: unknown[];
}
export type Plan = Record<"style" | "placement" | "size" | "budget" | "idea", string>;

export const PLAN = "Help me plan my tattoo";
export const NOT_SURE = "Not sure yet";
export const WRITE_LATER = "I’ll write it in the form";

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

interface Answer {
  question: string;
  answer: string;
  words?: RegExp;
  hidden?: boolean; // Understood, but without a button
}

/* The artist's own questions come first. `words` finds an answer in what
   somebody typed or said, including a few common Hindi words. */
export function answers(artist: AssistantArtist): Answer[] {
  const { name, city, address, hours, styles, startingPricePaise, startedYear, instagram, photos } = artist;
  const years = startedYear ? new Date().getFullYear() - startedYear : 0;
  // The first sentences of the introduction, short enough to listen to.
  const intro = artist.bio.replace(/\s+/g, " ").match(/^.{1,220}?[.!?](?= |$)/)?.[0] ?? "";
  return [
    ...artist.questions,
    {
      question: "How much does it cost?",
      words: /\b(price|prices|cost|costs|charge|charges|expensive|cheap|rate|rates|budget|how much|kitna|kitne|paisa|paise)\b/,
      answer: `${startingPricePaise ? `Prices start at ${rupees(startingPricePaise)}. ` : ""}The price depends on the size, the detail and the place on your body. Send your idea and ${name} will send you an exact price.`,
    },
    {
      question: "How does booking work?",
      words: /\b(book|booking|appointment|process|how does (it|this) work)\b/,
      answer: `1. Send your idea with the form.\n2. ${name} sends you a price on WhatsApp.\n3. You agree on a day and time.`,
    },
    {
      question: "Where is the studio?",
      words: /\b(where|address|location|studio|open|opening|hours|timing|timings|kahan|kidhar)\b/,
      answer: `${address ? `${address}, ${city}.` : `In ${city}. Ask ${name} for the exact address when you book.`}${hours ? `\nOpen: ${hours}` : ""}`,
    },
    {
      question: "Does it hurt?",
      words: /\b(hurt|hurts|pain|painful|painless|dard)\b/,
      answer: "A little. Most people say it feels like scratching. Ribs, feet, hands and spine are usually more sensitive. The outer arm and thigh are usually easier.",
    },
    {
      question: "How should I prepare?",
      words: /\b(prepare|before|eat|drink|alcohol|medicine|medicines|allergy|allergic|pregnant)\b/,
      answer: `Sleep well, eat before you come, drink water and don’t drink alcohol the day before. Tell ${name} about allergies, medicines or skin problems. If you have a health condition or are pregnant, ask your doctor first.`,
    },
    {
      question: "How long does it heal?",
      words: /\b(heal|heals|healing|healed|aftercare|care|swim|swimming|infection|infected)\b/,
      answer: `The skin usually needs 2 to 4 weeks. Keep it clean, don’t scratch it, and avoid swimming and strong sun until then. Follow the care advice ${name} gives you. If it gets hot, very red or more painful, see a doctor.`,
    },
    ...(styles.length
      ? [{
          question: "Which styles do you do?",
          words: /\b(style|styles|kind|kinds|type|types|do you do|speciality|specialise)\b/,
          answer: `${list.format(styles)}. Not sure which one you need? Describe your idea in the form.`,
        }]
      : []),
    { question: "How old must I be?", words: /\b(how old|age|years old|minor|under 18|1[4-8])\b/,  answer: "18 or older." },
    {
      hidden: true,
      question: "Can I negotiate the price?",
      words: /\b(negotiat\w*|bargain\w*|discounts?|offers?|cheaper|(lower|reduce|best|last|final) (the |your )?price|price (kam|less)|kam (karo|kar|hoga))\b/,
      answer: `Only ${name} can decide that. Write your budget in the form, and ask what is possible for it. A smaller or simpler design usually costs less.`,
    },
    {
      hidden: true,
      question: "Who is the artist?",
      words: /\b((your|artist|artist s|studio|his|her|their) name|name of (the|this|your)|naam kya|who (is|s) (the|this|that|he|she|it|your)( (tattoo )?(artist|owner))?$|who are you|who (will|does|do|makes?|made)|about (you|yourself|the artist)|introduce)\b/,
      answer: `${name}, a tattoo artist in ${city}.${intro ? `\n${intro}` : ""}`,
    },
    {
      hidden: true,
      question: "How experienced is the artist?",
      words: /\b(experience|experienced|how many years|how long have you|since when|professional|beginner)\b/,
      answer: startedYear
        ? `${name} has been tattooing since ${startedYear}${years > 1 ? `, so for about ${years} years` : ""}.`
        : `Look at the photos on this page, or ask ${name} in your request.`,
    },
    {
      hidden: true,
      question: "How can I contact you?",
      words: /\b(contact|phone|number|call|whatsapp|message|email|instagram|insta|talk to)\b/,
      answer: `Send your idea with the form, and ${name} will message you on WhatsApp.${instagram ? `\nInstagram: ${instagram}` : ""}`,
    },
    {
      hidden: true,
      question: "Can I see your work?",
      words: /\b(photo|photos|picture|pictures|portfolio|gallery|your work|previous work|past work|see (the )?work|show me)\b/,
      answer: photos.length
        ? "Yes, look under “My work” on this page. If you like one, open it and choose “I want something like this”."
        : `${name} hasn’t added photos here yet.${instagram ? ` Look on Instagram: ${instagram}` : ""}`,
    },
    {
      hidden: true,
      question: "Do you do cover-ups?",
      words: /\b(cover ups?|coverups?|cover (my|an|a|the|up)|old tattoo|existing tattoo)\b/,
      answer: `${styles.includes("Cover-up") ? "Yes. " : ""}It depends on the size and colour of the old tattoo. Describe it in the form, and ${name} will tell you what is possible.`,
    },
    {
      hidden: true,
      question: "How long does it take?",
      words: /\b(how (long|much time)|duration|sessions?|time (does|will) it take|kitna time)\b/,
      answer: `It depends on the size and detail. A small, simple tattoo often takes an hour or two. A large one can need several sessions. ${name} will tell you for your idea.`,
    },
    {
      hidden: true,
      question: "Is it safe?",
      words: /\b(safe|safety|clean|hygiene|hygienic|needle|needles|sterile|risk|risks)\b/,
      answer: `Every client should get new, sterile needles and fresh gloves. You can ask ${name} to open the needles in front of you.`,
    },
    {
      hidden: true,
      question: "Are you a robot?",
      words: /\b(robot|bot|ai|human|real person|alexa|siri|chatgpt)\b/,
      answer: `I’m an automatic assistant. ${name} is a real person and answers your request personally.`,
    },
  ];
}

// If a sentence fits several answers, the more specific one wins.
const ORDER = ["hurt", "heal", "prepare", "old must", "safe", "cover-ups", "experienced", "take", "negotiate", "cost", "styles", "studio", "booking", "contact", "your work", "robot", "Who"];

const COMMON = new Set("a an the i you we my your me it is are do does can will to of in on for and or what how when which with at be have get tattoo tattoos".split(" "));

export const simplify = (text: string) =>
  text.toLowerCase().replace(/(\d),(?=\d)/g, "$1").replace(/[^\p{L}\p{N}.]+/gu, " ").replace(/\.(?!\d)/g, " ").replace(/\s+/g, " ").trim();
const important = (text: string) => simplify(text).split(" ").filter((word) => !COMMON.has(word));

export function findAnswer(artist: AssistantArtist, text: string) {
  const said = simplify(text);
  const words = new Set(important(text));
  const all = answers(artist);
  const exact = all.find(({ question }) => simplify(question) === said);
  if (exact) return exact;
  // The artist's own question fits when at least half of its words were said.
  const own = artist.questions.find(({ question }) => {
    const needed = important(question);
    const found = needed.filter((word) => words.has(word)).length;
    return found > 0 && found >= needed.length / 2;
  });
  if (own) return own;
  const fits = all.filter((item) => item.words?.test(said));
  const place = (question: string) => ORDER.findIndex((key) => question.includes(key));
  return fits.sort((a, b) => place(a.question) - place(b.question))[0];
}

export const planSteps = (styles: string[]) =>
  [
    { key: "style", ask: "Which style do you like?", options: [...styles, NOT_SURE] },
    { key: "placement", ask: "Where on your body?", options: PLACES },
    { key: "size", ask: "How big should it be?", options: SIZES },
    { key: "budget", ask: "What is your budget?", options: BUDGETS },
    { key: "idea", ask: "Now describe your idea in a few words.", options: [WRITE_LATER] },
  ] as { key: keyof Plan; ask: string; options: string[] }[];

export const nextStep = (styles: string[], plan?: Partial<Plan>) =>
  plan && planSteps(styles).find(({ key }) => !(key in plan));

const NUMBERS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");

const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

/* "twenty five thousand" becomes "25 thousand". */
const withDigits = (said: string) =>
  said
    .replace(new RegExp(`\\b(${TENS.join("|")})(?: (${NUMBERS.slice(1, 10).join("|")}))?\\b`, "g"), (_, tens, ones) =>
      String((TENS.indexOf(tens) + 2) * 10 + (ones ? NUMBERS.indexOf(ones) : 0)),
    )
    .replace(/[a-z]+/g, (word) => (NUMBERS.includes(word) ? String(NUMBERS.indexOf(word)) : word))
    .replace(/(\d+(?:\.\d+)?) hundred\b/g, (_, number) => String(number * 100))
    .replace(/(\d+(?:\.\d+)?) (?:lakh|lakhs|lac)\b/g, (_, number) => String(number * 100_000));

/* The number somebody means: "5 to 10" is 7.5, "under 5" is just below 5. */
function amount(said: string, thousands: boolean) {
  const text = withDigits(said);
  let numbers = (text.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  if (!numbers.length) return undefined;
  // "5k", "five thousand" or just "five" all mean 5,000 for a budget.
  if (thousands) numbers = numbers.map((number) => (number < 100 ? number * 1000 : number));
  if (/\binch/.test(text)) numbers = numbers.map((number) => number * 2.54);
  const middle = numbers.reduce((sum, number) => sum + number, 0) / numbers.length;
  if (/\b(under|below|less|smaller|up to|maximum|max)\b/.test(text)) return middle - 0.01;
  if (/\b(above|over|more|larger|bigger)\b/.test(text)) return middle + 0.01;
  return middle;
}

/* The option somebody means, or undefined. */
export function findOption(key: keyof Plan, options: string[], text: string) {
  const said = simplify(text);
  const exact = options.find((option) => simplify(option) === said);
  if (exact) return exact;
  if (/\b(not sure|don t know|dont know|no idea|you decide|anything|pata nahi)\b|^any$/.test(said)) {
    return options.find((option) => option === NOT_SURE || option === WRITE_LATER);
  }
  if (key === "size") {
    const size = amount(said, false);
    if (size !== undefined) return SIZES[size < 5 ? 0 : size < 10 ? 1 : size <= 20 ? 2 : 3];
    if (/\b(huge|very (big|large)|full|sleeve)\b/.test(said)) return SIZES[3];
    if (/\b(big|large)\b/.test(said)) return SIZES[2];
    if (/\bmedium\b/.test(said)) return SIZES[1];
    if (/\b(tiny|small|little|chota)\b/.test(said)) return SIZES[0];
    return undefined;
  }
  if (key === "budget") {
    const budget = amount(said, true);
    if (budget === undefined) return undefined;
    return BUDGETS[budget < 3000 ? 0 : budget < 5000 ? 1 : budget < 10_000 ? 2 : budget <= 20_000 ? 3 : 4];
  }
  return [...options]
    .sort((a, b) => b.length - a.length)
    .find((option) => ` ${said} `.includes(` ${simplify(option)} `));
}

export interface Reply {
  answer: string;
  plan?: Partial<Plan>; // Still planning
  done?: Plan; // All answers are there
  question?: string; // The known question this answered
  ai?: boolean; // Typed or said freely, so AI understands it better
}

/* Decides what to say to anything somebody typed, said or tapped. */
export function reply(artist: AssistantArtist, text: string, plan: Partial<Plan> | undefined, canRequest: boolean): Reply {
  const said = simplify(text);
  const step = nextStep(artist.styles, plan);

  if (step) {
    if (/^(stop|cancel|never mind|nevermind|exit|quit|bas)\b/.test(said)) {
      return { answer: "No problem. You can ask something else." };
    }
    // "Does it hurt on the wrist" is a question, not the answer "Wrist".
    const asks = /^(do|does|is|are|can|could|will|would|how|what|when|where|why|which)\b/.test(said);
    const asked = asks ? findAnswer(artist, text) : undefined;
    let value = asked ? undefined : findOption(step.key, step.options, text);
    if (!value && !asked && step.key === "idea" && said) value = text.trim().slice(0, 500);
    const other = value ? undefined : findAnswer(artist, text);
    // Any other place on the body is fine too, such as "on my neck".
    if (!value && !other && step.key === "placement" && said) {
      const place = said.replace(/^(on|at|in)\b\s*/, "").replace(/^(my|the)\b\s*/, "");
      if (place && place.split(" ").length <= 4) value = place.charAt(0).toUpperCase() + place.slice(1, 60);
    }
    if (!value) {
      return {
        answer: `${other ? other.answer : "Sorry, I didn’t get that."}\n${step.ask}`,
        plan,
        question: other?.question,
        ai: asks || Boolean(other),
      };
    }
    const next = { ...plan, [step.key]: value };
    const following = nextStep(artist.styles, next);
    if (following) return { answer: following.ask, plan: next };
    return {
      answer: "Done. I filled in the form for you. Check it, add your name and WhatsApp number, and send it.",
      done: next as Plan,
    };
  }

  const known = findAnswer(artist, text);
  const wantsPlan = simplify(PLAN) === said || /\bplan\b|\b(want|need|get|make|design)\b.*\btattoo\b/.test(said);
  const vague = !known || /booking|studio|styles|contact|your work|Who/.test(known.question);
  if (wantsPlan && vague && canRequest && !artist.questions.some(({ question }) => question === known?.question)) {
    return { answer: planSteps(artist.styles)[0]!.ask, plan: {} };
  }
  if (known) return { answer: known.answer, question: known.question, ai: simplify(known.question) !== said };
  const ai = said.split(" ").length > 3; // Not for just "hello" or "thank you"
  if (/^(hi|hello|hey|hii|namaste|good (morning|afternoon|evening))\b/.test(said)) {
    return { answer: "Hi! Ask me about prices, pain, healing or booking. Or say “plan my tattoo”.", ai };
  }
  if (/\b(thanks|thank you|shukriya|dhanyavad)\b/.test(said)) return { answer: "You’re welcome!", ai };
  return {
    answer: `Sorry, I don’t know that. ${canRequest ? `Write it in the form, and ${artist.name} will answer you on WhatsApp.` : `${artist.name} can answer that on WhatsApp.`}`,
    ai: true,
  };
}
