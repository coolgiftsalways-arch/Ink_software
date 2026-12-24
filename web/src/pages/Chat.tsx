import { useEffect, useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import { MessageCircle, Mic, SendHorizontal, Volume2, VolumeX, X } from "lucide-react";

import { answers, nextStep, PLAN, reply, type AssistantArtist, type Plan } from "../assistant.ts";
import { Button } from "../ui.tsx";
import { useVoice } from "../voice.ts";

const FIRST_QUESTIONS = 4;

/* Clients can speak, type or tap. When they speak, the answer is spoken too,
   and during "Help me plan" the microphone opens again for the next answer. */
export function Chat({
  artist,
  canRequest,
  onPlan,
  onGoToForm,
}: {
  artist: AssistantArtist;
  canRequest: boolean;
  onPlan: (plan: Plan) => void;
  onGoToForm: () => void;
}) {
  const [messages, setMessages] = useState<{ mine: boolean; text: string }[]>([]);
  const [asked, setAsked] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [plan, setPlan] = useState<Partial<Plan>>();
  const [planned, setPlanned] = useState(false);
  const [aloud, setAloud] = useState(false);
  const [typed, setTyped] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const voice = useVoice((text) => answer(text, true));

  const step = nextStep(artist.styles, plan);
  const left = answers(artist).filter(({ question, hidden }) => !hidden && !asked.includes(question));

  // Shows the newest answer from its first line.
  useEffect(() => {
    const box = scroll.current;
    if (!box || !messages.length) return;
    const [question, latest] = [...box.querySelectorAll<HTMLElement>(".chat-log p")].slice(-2);
    box.scrollTo({ top: question!.offsetTop - box.offsetTop - 4 });
    // The button that was tapped is gone, so the keyboard continues from here.
    if (document.activeElement === document.body) choices.current?.focus({ preventScroll: true });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.from([question!, latest!], { y: 14, autoAlpha: 0, duration: 0.35, stagger: 0.12, clearProps: "all" });
  }, [messages]);

  function answer(text: string, spoken = false) {
    const result = reply(artist, text, canRequest ? plan : undefined, canRequest);
    setMessages((old) => [...old, { mine: true, text }, { mine: false, text: result.answer }]);
    setPlan(result.plan);
    if (result.question) setAsked((old) => [...old, result.question!]);
    if (result.done) {
      onPlan(result.done);
      setPlanned(true);
    }
    if (spoken) setAloud(true);
    if (spoken || aloud) voice.speak(result.answer, () => spoken && result.plan && voice.listen());
    else voice.stop();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!typed.trim()) return;
    answer(typed.trim());
    setTyped("");
  }

  return (
    <section className="card chat">
      <h2>
        <MessageCircle size={20} aria-hidden="true" /> Just ask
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
        </div>
        <div className="chat-choices" ref={choices} tabIndex={-1} role="group" aria-label={step ? step.ask : "Questions"}>
          {step && canRequest ? (
            <>
              {step.options.map((option) => (
                <button key={option} type="button" onClick={() => answer(option)}>{option}</button>
              ))}
              <button type="button" className="plain" onClick={() => answer("Stop")}>Stop</button>
            </>
          ) : (
            <>
              {canRequest && (planned ? (
                <Button kind="coral" onClick={onGoToForm}>Go to the form</Button>
              ) : (
                <button type="button" className="strong" onClick={() => answer(PLAN)}>{PLAN}</button>
              ))}
              {(showAll ? left : left.slice(0, FIRST_QUESTIONS)).map(({ question }) => (
                <button key={question} type="button" onClick={() => answer(question)}>{question}</button>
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
            placeholder={step ? "Your answer" : "Ask a question"}
            maxLength={300}
            autoComplete="off"
            enterKeyHint="send"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          {typed.trim() || !voice.canListen ? (
            <button type="submit" aria-label="Send"><SendHorizontal size={20} aria-hidden="true" /></button>
          ) : (
            <button type="button" aria-label="Speak" onClick={voice.listen}><Mic size={22} aria-hidden="true" /></button>
          )}
        </form>
      )}
      <small>
        Automatic answers. {artist.name} answers your request personally.
        {voice.canListen && " Voice uses your browser’s speech service."}
      </small>
    </section>
  );
}
