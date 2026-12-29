import { useEffect, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from "react";
import gsap from "gsap";
import { Link } from "react-router";
import { Mic, SendHorizontal, Sparkles, Volume2, VolumeX, X } from "lucide-react";

import { api } from "../api.ts";
import { answers, isNo, isPrivate, isYes, nextStep, PLAN, planSteps, reply, type AssistantArtist, type Plan } from "../assistant.ts";
import { Button } from "../ui.tsx";
import { useVoice } from "../voice.ts";

const FIRST_QUESTIONS = 4;

const INVITE = { after: 2500, until: 16_000 }; // Milliseconds

/* Lets the page start "Fill in the form with me". */
export interface ChatHandle {
  fillForm: () => void;
}

/* A round button in the corner that opens the chat. Clients can speak, type or
   tap. When they speak, the answer is spoken too, and while filling in the form
   the microphone opens again for the next answer. */
export function Chat({
  ref,
  artist,
  canRequest,
  isQuiet,
  atForm,
  raised,
  readForm,
  onPlan,
  onSend,
  onGoToForm,
  room,
}: {
  ref: Ref<ChatHandle>;
  artist: AssistantArtist & { slug: string; ai: boolean };
  canRequest: boolean;
  isQuiet: boolean; // Next to the form, where the invitation would cover it
  atForm: boolean; // On a phone the button becomes a tab at the edge, beside the fields
  raised: boolean; // Makes room for the bar at the bottom of a phone
  readForm: () => Partial<Plan>; // What the client already filled in
  onPlan: (plan: Partial<Plan>, changed: (keyof Plan)[]) => void;
  onSend: () => Promise<string>; // What went wrong, or ""
  onGoToForm: () => void;
  room: string; // The end of the private link, once the request is sent
}) {
  const [messages, setMessages] = useState<{ mine: boolean; text: string; secret?: boolean }[]>([]);
  const [open, setOpen] = useState(false);
  const [invite, setInvite] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [asked, setAsked] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [plan, setPlan] = useState<Partial<Plan>>();
  const [planned, setPlanned] = useState(false);
  const [aloud, setAloud] = useState(false);
  const [typed, setTyped] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const animated = useRef(0);
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const isOpen = useRef(false);
  const voice = useVoice((text) => void answer(text, true));

  const step = nextStep(artist.styles, plan);
  const questionsLeft = plan ? planSteps(artist.styles, plan).filter(({ key }) => !(key in plan)).length : 0;
  const left = answers(artist).filter(({ question, hidden }) => !hidden && !asked.includes(question));

  useEffect(() => {
    if (!open) return;
    // On a phone, focusing the text box would open the keyboard right away.
    const typing = matchMedia("(pointer: fine)").matches;
    (typing ? panel.current?.querySelector("input") : panel.current)?.focus({ preventScroll: true });
  }, [open]);

  // A short invitation above the button, until the chat was opened once.
  useEffect(() => {
    if (open || messages.length || sessionStorage.getItem("ink:invited")) return undefined;
    const timers = [setTimeout(() => setInvite(true), INVITE.after), setTimeout(() => setInvite(false), INVITE.until)];
    return () => timers.forEach(clearTimeout);
  }, [open, messages.length]);

  function closeInvite() {
    setInvite(false);
    sessionStorage.setItem("ink:invited", "yes");
  }

  useImperativeHandle(ref, () => ({
    fillForm() {
      show(true);
      if (!step) void answer(PLAN);
    },
  }));

  function show(next: boolean) {
    closeInvite();
    isOpen.current = next;
    setOpen(next);
    if (next) return;
    voice.stop();
    opener.current?.focus({ preventScroll: true });
  }

  // Shows the newest answer from its first line, also after opening again.
  useEffect(() => {
    const box = scroll.current;
    if (!box || !messages.length) return;
    const [question, latest] = [...box.querySelectorAll<HTMLElement>(".chat-log p")].slice(-2);
    box.scrollTo({ top: question!.offsetTop - box.offsetTop - 4 });
    // The button that was tapped is gone, so the keyboard continues from here.
    if (document.activeElement === document.body) choices.current?.focus({ preventScroll: true });
    const old = animated.current;
    animated.current = messages.length;
    if (old === messages.length) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // After a pause to think, the question is already there.
    gsap.from(messages.length - old === 1 && !thinking ? latest! : [question!, latest!], { y: 14, autoAlpha: 0, duration: 0.35, stagger: 0.12, clearProps: "all" });
  }, [messages, open]);

  /* The AI's answer, or undefined if it can't answer now. */
  async function askAi(text: string) {
    const said = [...messages.slice(-6), { mine: true, text }];
    try {
      // The name and phone number stay here.
      const body = {
        messages: said.map((one) => ({ mine: one.mine, text: one.secret ? "(private)" : one.text.slice(0, 1500) })),
      };
      return (await api<{ answer: string }>(`/book/${artist.slug}/ask`, { method: "POST", body })).answer;
    } catch {
      return undefined;
    }
  }

  function say(text: string, spoken: boolean, then?: () => void) {
    if (spoken) setAloud(true);
    if (!isOpen.current) return; // Closed in the meantime
    if (spoken || aloud) voice.speak(text, then);
    else voice.stop();
  }

  async function send(text: string, spoken = false) {
    if (thinking) return;
    voice.stop();
    setThinking(true);
    const question = { mine: true, text };
    setMessages([...messages, question]);
    const problem = await onSend();
    setThinking(false);
    const result = problem
      ? `${problem}\nYour request isn’t sent yet.`
      : `Sent! ${artist.name} will reply to you on WhatsApp with a price and a date. Want to see the tattoo on you first? Open your Design Room and add a photo of the spot.`;
    setMessages([...messages, question, { mine: false, text: result }]);
    if (!problem) setPlanned(false);
    say(result, spoken);
  }

  async function answer(text: string, spoken = false) {
    if (thinking) return;
    if (planned && canRequest && !plan) {
      if (isYes(text)) return void send(text, spoken);
      if (isNo(text)) {
        const wait = "No problem. Tap “Check the form” and change what you like.";
        setMessages([...messages, { mine: true, text }, { mine: false, text: wait }]);
        return say(wait, spoken);
      }
    }
    const result = reply(artist, text, canRequest ? plan : undefined, canRequest, readForm());
    const question = { mine: true, text, secret: isPrivate(step?.key) };
    if (artist.ai && result.ai) {
      voice.stop();
      setThinking(true);
      setMessages([...messages, question]);
      const smart = await askAi(text);
      setThinking(false);
      const next = nextStep(artist.styles, result.plan);
      if (smart) result.answer = next ? `${smart}\n${next.ask}` : smart;
    }
    setMessages([...messages, question, { mine: false, text: result.answer, secret: Boolean(result.done) }]);
    setPlan(result.plan);
    if (result.question) setAsked((old) => [...old, result.question!]);
    // The form is filled in along the way, so stopping loses nothing.
    const filled: Partial<Plan> | undefined = result.done ?? result.plan;
    if (filled) {
      onPlan(filled, (Object.keys(filled) as (keyof Plan)[]).filter((key) => filled[key] !== plan?.[key]));
      setPlanned(Boolean(result.done));
    }
    say(result.aloud ?? result.answer, spoken, () => spoken && filled && voice.listen());
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!typed.trim() || thinking) return;
    void answer(typed.trim());
    setTyped("");
  }

  return (
    <>
      <button
        ref={opener}
        type="button"
        className={`chat-open ${raised ? "chat-open--raised" : ""} ${atForm ? "chat-open--tab" : ""}`}
        aria-label="Ask a question"
        aria-expanded={open}
        title="Ask a question"
        onClick={() => show(true)}
      >
        <Sparkles size={26} aria-hidden="true" />
      </button>
      {invite && !open && !isQuiet && (
        <div className={`chat-invite ${raised ? "chat-invite--raised" : ""}`}>
          <button type="button" onClick={() => show(true)}>
            <strong>Any questions?</strong> Ask me about prices, pain or booking.
          </button>
          <button type="button" aria-label="Close this message" onClick={closeInvite}><X size={16} aria-hidden="true" /></button>
        </div>
      )}
      {open && (
        <section
          ref={panel}
          className="card chat"
          role="dialog"
          aria-label="Ask a question"
          tabIndex={-1}
          onKeyDown={(event) => event.key === "Escape" && show(false)}
        >
          <h2>
            <Sparkles size={20} aria-hidden="true" /> Just ask
            <span />
            {voice.canSpeak && (
              <button
                type="button"
                aria-label="Read answers aloud"
                aria-pressed={aloud}
                onClick={() => {
                  if (aloud) voice.stop();
                  setAloud(!aloud);
                }}
              >
                {aloud ? <Volume2 size={20} aria-hidden="true" /> : <VolumeX size={20} aria-hidden="true" />}
              </button>
            )}
            <button type="button" aria-label="Close" onClick={() => show(false)}><X size={22} aria-hidden="true" /></button>
          </h2>
          <div className="chat-scroll" ref={scroll}>
            <div className="chat-log" role="log" aria-label="Answers">
              <p>
                {voice.canListen
                  ? "Hi! Tap the microphone and ask me anything about getting a tattoo. Or choose a question."
                  : "Hi! Ask me anything about getting a tattoo, or choose a question."}
              </p>
              {messages.map(({ mine, text }, index) => (
                <p key={index} className={mine ? "mine" : ""}>{text}</p>
              ))}
              {thinking && <p className="chat-thinking" aria-label="Thinking"><i /><i /><i /></p>}
            </div>
            <div className="chat-choices" ref={choices} tabIndex={-1} role="group" aria-busy={thinking} aria-label={step ? step.ask : "Questions"}>
              {step && canRequest ? (
                <>
                  {step.options.map((option) => (
                    <button key={option} type="button" onClick={() => void answer(option)}>{option}</button>
                  ))}
                  <button type="button" className="plain" onClick={() => void answer("Stop")}>Stop</button>
                  <small>{questionsLeft === 1 ? "Last question" : `${questionsLeft} questions left`}</small>
                </>
              ) : (
                <>
                  {room && <Link className="button button--coral" to={`/room/${room}`}>Open your Design Room</Link>}
                  {canRequest && (planned ? (
                    <>
                      <Button kind="coral" busy={thinking} onClick={() => void send("Send request")}>Send request</Button>
                      <button type="button" onClick={() => { show(false); onGoToForm(); }}>Check the form</button>
                    </>
                  ) : (
                    <button type="button" className="strong" onClick={() => void answer(PLAN)}>{PLAN}</button>
                  ))}
                  {(showAll ? left : left.slice(0, FIRST_QUESTIONS)).map(({ question }) => (
                    <button key={question} type="button" onClick={() => void answer(question)}>{question}</button>
                  ))}
                  {!showAll && left.length > FIRST_QUESTIONS && (
                    <button type="button" className="plain" onClick={() => setShowAll(true)}>More questions</button>
                  )}
                </>
              )}
            </div>
          </div>

          {voice.problem && <p className="chat-problem" role="alert">{voice.problem}</p>}
          {voice.listening ? (
            <div className="chat-listening">
              <i aria-hidden="true"><Mic size={20} /></i>
              <p role="status">{voice.hearing || "Listening…"}</p>
              <button type="button" aria-label="Stop listening" onClick={voice.stop}><X size={20} aria-hidden="true" /></button>
            </div>
          ) : (
            <form className="chat-ask" onSubmit={submit}>
              <input
                className="input"
                aria-label="Your question"
                inputMode={step?.key === "phone" ? "tel" : "text"}
                placeholder={step ? "Your answer" : "Ask a question"}
                maxLength={step?.key === "idea" ? 1000 : 300}
                autoComplete="off"
                enterKeyHint="send"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
              {typed.trim() || !voice.canListen ? (
                <button type="submit" aria-label="Send" disabled={thinking}><SendHorizontal size={20} aria-hidden="true" /></button>
              ) : (
                <button type="button" aria-label="Speak" disabled={thinking} onClick={voice.listen}><Mic size={22} aria-hidden="true" /></button>
              )}
            </form>
          )}
          <small>
            {artist.ai ? "Answers by AI (Claude), which can make mistakes." : "Automatic answers."} {artist.name} answers your request personally.
            {voice.canListen && " Voice uses your browser’s speech service."}
          </small>
        </section>
      )}
    </>
  );
}
