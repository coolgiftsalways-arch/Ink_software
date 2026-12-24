import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { MessageCircle } from "lucide-react";

import { rupees, type PortfolioDetails } from "../api.ts";
import { BUDGETS, PLACES, SIZES } from "../options.ts";
import { Button } from "../ui.tsx";

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });
const FIRST_QUESTIONS = 4;
const PLAN = "Help me plan my tattoo";

interface ChatArtist extends PortfolioDetails {
  name: string;
  city: string;
  address: string;
}
export type Plan = Record<"style" | "placement" | "size" | "budget", string>;

/* Everything the chat can answer. The artist's own questions come first. The
   rest uses their details, or is general advice that is true for any tattoo. */
function answers(artist: ChatArtist) {
  const { name, city, address, hours, styles, startingPricePaise } = artist;
  return [
    ...artist.questions,
    {
      question: "How much does it cost?",
      answer: `${startingPricePaise ? `Prices start at ${rupees(startingPricePaise)}. ` : ""}The price depends on the size, the detail and the place on your body. Send your idea and ${name} will send you an exact price.`,
    },
    {
      question: "How does booking work?",
      answer: `1. Send your idea with the form.\n2. ${name} sends you a price on WhatsApp.\n3. You agree on a day and time.`,
    },
    {
      question: "Where is the studio?",
      answer: `${address ? `${address}, ${city}.` : `In ${city}. Ask ${name} for the exact address when you book.`}${hours ? `\nOpen: ${hours}` : ""}`,
    },
    {
      question: "Does it hurt?",
      answer: "A little. Most people say it feels like scratching. Ribs, feet, hands and spine are usually more sensitive. The outer arm and thigh are usually easier.",
    },
    {
      question: "How should I prepare?",
      answer: `Sleep well, eat before you come, drink water and don’t drink alcohol the day before. Tell ${name} about allergies, medicines or skin problems. If you have a health condition or are pregnant, ask your doctor first.`,
    },
    {
      question: "How long does it heal?",
      answer: `The skin usually needs 2 to 4 weeks. Keep it clean, don’t scratch it, and avoid swimming and strong sun until then. Follow the care advice ${name} gives you. If it gets hot, very red or more painful, see a doctor.`,
    },
    ...(styles.length
      ? [{ question: "Which styles do you do?", answer: `${list.format(styles)}. Not sure which one you need? Describe your idea in the form.` }]
      : []),
    { question: "How old must I be?", answer: "18 or older." },
  ];
}

const planSteps = (styles: string[]) =>
  [
    { key: "style", ask: "Which style do you like?", options: [...styles, "Not sure yet"] },
    { key: "placement", ask: "Where on your body?", options: PLACES },
    { key: "size", ask: "How big should it be?", options: SIZES },
    { key: "budget", ask: "What is your budget?", options: BUDGETS },
  ] as const;

/* Quick answers for clients. They choose a question, so the answer always
   fits. "Help me plan" asks four things and fills in the request form. */
export function Chat({
  artist,
  canRequest,
  onPlan,
  onGoToForm,
}: {
  artist: ChatArtist;
  canRequest: boolean;
  onPlan: (plan: Plan) => void;
  onGoToForm: () => void;
}) {
  const [messages, setMessages] = useState<{ mine: boolean; text: string }[]>([]);
  const [asked, setAsked] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [plan, setPlan] = useState<Partial<Plan>>();
  const [planned, setPlanned] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const choices = useRef<HTMLDivElement>(null);

  const steps = planSteps(artist.styles);
  const step = plan && steps.find(({ key }) => !(key in plan));
  const left = answers(artist).filter(({ question }) => !asked.includes(question));

  // Shows the newest answer from its first line.
  useEffect(() => {
    const box = scroll.current;
    if (!box || !messages.length) return;
    const [question, answer] = [...box.querySelectorAll<HTMLElement>(".chat-log p")].slice(-2);
    box.scrollTo({ top: question!.offsetTop - box.offsetTop - 4 });
    choices.current?.focus({ preventScroll: true }); // The chosen button is gone
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.from([question!, answer!], { y: 14, autoAlpha: 0, duration: 0.35, stagger: 0.12, clearProps: "all" });
  }, [messages]);

  const say = (question: string, answer: string) =>
    setMessages((old) => [...old, { mine: true, text: question }, { mine: false, text: answer }]);

  function choose(option: string) {
    if (!step) return;
    const next = { ...plan, [step.key]: option };
    const following = steps.find(({ key }) => !(key in next));
    if (following) {
      setPlan(next);
      say(option, following.ask);
      return;
    }
    onPlan(next as Plan);
    setPlan(undefined);
    setPlanned(true);
    say(option, "Done. I filled in the form with your answers. Now describe your idea, add your name and WhatsApp number, and send it.");
  }

  return (
    <section className="card chat">
      <h2><MessageCircle size={20} aria-hidden="true" /> Questions?</h2>
      <div className="chat-scroll" ref={scroll}>
        <div className="chat-log" role="log" aria-label="Answers">
          <p>Hi! Choose a question, or let me help you plan your tattoo.</p>
          {messages.map(({ mine, text }, index) => (
            <p key={index} className={mine ? "mine" : ""}>{text}</p>
          ))}
        </div>
        <div className="chat-choices" ref={choices} tabIndex={-1} role="group" aria-label={step ? step.ask : "Questions"}>
          {step ? (
            <>
              {step.options.map((option) => (
                <button key={option} type="button" onClick={() => choose(option)}>{option}</button>
              ))}
              <button
                type="button"
                className="plain"
                onClick={() => {
                  setPlan(undefined);
                  say("Stop", "No problem. You can choose another question.");
                }}
              >
                Stop
              </button>
            </>
          ) : (
            <>
              {canRequest && (planned ? (
                <Button kind="coral" onClick={onGoToForm}>Go to the form</Button>
              ) : (
                <button
                  type="button"
                  className="strong"
                  onClick={() => {
                    setPlan({});
                    say(PLAN, steps[0].ask);
                  }}
                >
                  {PLAN}
                </button>
              ))}
              {(showAll ? left : left.slice(0, FIRST_QUESTIONS)).map(({ question, answer }) => (
                <button
                  key={question}
                  type="button"
                  onClick={() => {
                    setAsked((old) => [...old, question]);
                    say(question, answer);
                  }}
                >
                  {question}
                </button>
              ))}
              {!showAll && left.length > FIRST_QUESTIONS && (
                <button type="button" className="plain" onClick={() => setShowAll(true)}>More questions</button>
              )}
            </>
          )}
        </div>
      </div>
      <small>These answers are automatic. {artist.name} answers your request personally.</small>
    </section>
  );
}
