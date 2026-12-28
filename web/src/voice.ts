import { useEffect, useRef, useState } from "react";

/* Listening and speaking with what the browser already has. Chrome, Edge and
   Safari can listen. In other browsers `canListen` is false. */

interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

const PROBLEMS: Record<string, string> = {
  "not-allowed": "Allow the microphone in your browser first, or type your question.",
  "service-not-allowed": "Voice doesn’t work in this browser. Type your question.",
  "audio-capture": "No microphone found. Type your question.",
  "no-speech": "I didn’t hear anything. Tap the microphone and try again.",
  network: "Voice isn’t working right now. Type your question.",
};

const MAX_SILENCE_MS = 12_000;

const speakable = (text: string) =>
  text.replace(/₹\s?([\d,]+)/g, "$1 rupees").replace(/^\d\. /gm, "").split(/\n|(?<=[.?!।])\s+/).filter(Boolean);

export function useVoice(onHeard: (text: string) => void) {
  const [here, setHere] = useState<SpeechWindow>(); // The server has no window
  useEffect(() => setHere(window as SpeechWindow), []);
  const Recognizer = here?.SpeechRecognition ?? here?.webkitSpeechRecognition;
  const canListen = Boolean(Recognizer && here?.isSecureContext);
  const canSpeak = Boolean(here && "speechSynthesis" in here);
  const [listening, setListening] = useState(false);
  const [hearing, setHearing] = useState(""); // Words so far
  const [problem, setProblem] = useState("");
  const recognition = useRef<Recognition>(undefined);
  const closed = useRef(false); // The page was left
  const turn = useRef(0); // Anything from an earlier turn is ignored
  const heard = useRef(onHeard);
  useEffect(() => {
    heard.current = onHeard;
  });

  function stop() {
    turn.current += 1;
    recognition.current?.abort();
    recognition.current = undefined;
    if (canSpeak) speechSynthesis.cancel();
    setListening(false);
    setHearing("");
  }

  function listen() {
    stop();
    setProblem("");
    if (!Recognizer) return;
    const mine = turn.current;
    const current = new Recognizer();
    let words = "";
    let failed = false;
    current.lang = "en-IN";
    current.interimResults = true;
    current.onresult = ({ results }) => {
      if (mine !== turn.current) return;
      words = Array.from(results, (result) => result[0]!.transcript).join(" ").trim();
      setHearing(words);
    };
    current.onerror = ({ error }) => {
      if (mine !== turn.current || error === "aborted") return;
      failed = true;
      setProblem(PROBLEMS[error] ?? PROBLEMS.network!);
    };
    current.onend = () => {
      if (mine !== turn.current) return;
      recognition.current = undefined;
      setListening(false);
      setHearing("");
      if (words) heard.current(words);
      else if (!failed) setProblem(PROBLEMS["no-speech"]!);
    };
    recognition.current = current;
    try {
      current.start();
      setListening(true);
      // Some browsers have the feature but never answer.
      setTimeout(() => {
        if (mine !== turn.current || words || recognition.current !== current) return;
        stop();
        setProblem(PROBLEMS["no-speech"]!);
      }, MAX_SILENCE_MS);
    } catch {
      setProblem(PROBLEMS.network!);
    }
  }

  /* Reads the text aloud, one sentence at a time, because Chrome stops in the
     middle of long texts. */
  function speak(text: string, then?: () => void) {
    if (!canSpeak || closed.current) return;
    stop();
    const mine = turn.current;
    const voices = speechSynthesis.getVoices();
    const parts = speakable(text);
    parts.forEach((part, index) => {
      const speech = new SpeechSynthesisUtterance(part);
      speech.lang = /[\u0900-\u097f]/.test(part) ? "hi-IN" : "en-IN"; // Hindi letters
      const voice = voices.find(({ lang }) => lang.replace("_", "-") === speech.lang);
      if (voice) speech.voice = voice;
      if (index === parts.length - 1) {
        speech.onend = () => {
          if (mine === turn.current) then?.();
        };
      }
      speechSynthesis.speak(speech);
    });
  }

  // Leaving the page or switching to another tab ends the conversation.
  useEffect(() => {
    closed.current = false;
    if (canSpeak) speechSynthesis.getVoices(); // Chrome loads them after the first call
    const hidden = () => document.hidden && stop();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      closed.current = true;
      turn.current += 1;
      recognition.current?.abort();
      if (canSpeak) speechSynthesis.cancel();
    };
  }, []);

  return { canListen, canSpeak, listening, hearing, problem, listen, stop, speak };
}
