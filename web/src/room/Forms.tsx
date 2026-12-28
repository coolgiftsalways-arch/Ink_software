import { useRef, useState, type FormEvent, type PointerEvent } from "react";
import { Link } from "react-router";
import { Eraser, FileCheck } from "lucide-react";

import { dateOf } from "../api.ts";
import { Button, Field, Notice, PickStars, Stars } from "../ui.tsx";
import type { Act } from "./Compose.tsx";
import type { RoomData } from "./types.ts";

const WIDTH = 600;
const HEIGHT = 200;
const MAX_LENGTH = 29_000;

/* Drawn with a finger, a pen or a mouse. The result is an SVG path. */
function SignaturePad({ value, onChange }: { value: string; onChange: (path: string) => void }) {
  const isDrawing = useRef(false);
  const path = useRef(value);
  function add(event: PointerEvent<SVGSVGElement>, command: "M" | "L") {
    const box = event.currentTarget.getBoundingClientRect();
    const at = (position: number, start: number, length: number, most: number) =>
      Math.round(Math.min(1, Math.max(0, (position - start) / length)) * most);
    const x = at(event.clientX, box.left, box.width, WIDTH);
    const y = at(event.clientY, box.top, box.height, HEIGHT);
    if (path.current.length > MAX_LENGTH) return;
    path.current += `${command}${x} ${y}`;
    onChange(path.current);
  }
  return (
    <div className="sign">
      <svg
        className="signature"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Sign here with your finger or mouse"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          isDrawing.current = true;
          add(event, "M");
          add(event, "L"); // So a tap leaves a dot
        }}
        onPointerMove={(event) => isDrawing.current && add(event, "L")}
        onPointerUp={() => (isDrawing.current = false)}
        onPointerCancel={() => (isDrawing.current = false)}
      >
        <path d={value || "M0 0"} />
      </svg>
      {value ? (
        <button type="button" onClick={() => { path.current = ""; onChange(""); }}><Eraser size={16} aria-hidden="true" /> Clear</button>
      ) : (
        <span aria-hidden="true">Sign here</span>
      )}
    </div>
  );
}

function ConsentForm({ form, studioName, act }: { form: NonNullable<RoomData["consentForm"]>; studioName: string; act: Act }) {
  const [answers, setAnswers] = useState<(boolean | null)[]>(form.questions.map(() => null));
  const [signature, setSignature] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function sign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (answers.includes(null)) return setError("Answer every health question.");
    if (!signature) return setError("Sign in the box with your finger or mouse.");
    setBusy(true);
    setError("");
    try {
      await act("/consent", "POST", {
        legalName: values.get("legalName"),
        birthDate: values.get("birthDate"),
        emergency: values.get("emergency"),
        notes: values.get("notes") ?? "",
        answers,
        agreed: values.has("agreed"),
        signature,
        text: form.text,
      });
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="form consent" onSubmit={sign}>
      <p>{studioName} needs this before the tattoo. Only {studioName} can see your answers.</p>
      <Field label="Full name, as on your ID" name="legalName" autoComplete="name" maxLength={100} required />
      <div className="pair">
        <Field label="Date of birth" name="birthDate" type="date" autoComplete="bday" required />
        <Field label="Emergency contact (optional)" name="emergency" maxLength={120} placeholder="Name and number" />
      </div>
      {form.questions.map((question, index) => (
        <fieldset key={question} className="yes-no">
          <legend>{question}</legend>
          {[true, false].map((value) => (
            <button key={String(value)} type="button" aria-pressed={answers[index] === value} onClick={() => setAnswers(answers.map((old, at) => (at === index ? value : old)))}>
              {value ? "Yes" : "No"}
            </button>
          ))}
        </fieldset>
      ))}
      {answers.includes(true) && (
        <Field label="Tell a little more about each yes">
          {(props) => <textarea {...props} name="notes" rows={3} maxLength={1000} required />}
        </Field>
      )}
      <div className="agree-text keep-lines" tabIndex={0} role="region" aria-label="What you agree to">{form.text}</div>
      <SignaturePad value={signature} onChange={setSignature} />
      <label className="check"><input type="checkbox" name="agreed" required /> I have read this and I agree</label>
      <Notice>{error}</Notice>
      <Button type="submit" kind="coral" busy={busy}>Sign the form</Button>
    </form>
  );
}

function ReviewForm({ studioName, act }: { studioName: string; act: Act }) {
  const [stars, setStars] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!stars) return setError("Choose the stars first.");
    setBusy(true);
    setError("");
    try {
      await act("/review", "POST", { stars, text });
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }
  return (
    <form className="form" onSubmit={send}>
      <PickStars value={stars} onChange={setStars} />
      <Field label="Your review (optional)">
        {(props) => <textarea {...props} rows={3} maxLength={1000} value={text} onChange={(event) => setText(event.target.value)} />}
      </Field>
      <small>Everybody can see it on the page of {studioName}, with your first name. You can write it once.</small>
      <Notice>{error}</Notice>
      <Button type="submit" busy={busy}>Post review</Button>
    </form>
  );
}

/* What comes before and after the tattoo: consent, aftercare and a review. */
export function Forms({ room, act }: { room: RoomData; act: Act }) {
  const { side, consent, consentForm, aftercare, review, canReview, studioName } = room;
  const isArtist = side === "artist";
  return (
    <>
      {consentForm && (
        <details className="card room-form" open={room.status === "booked"}>
          <summary>Sign the consent form</summary>
          <ConsentForm key={consentForm.text} form={consentForm} studioName={studioName} act={act} />
        </details>
      )}
      {consent && (
        <p className="agreed">
          <FileCheck size={22} aria-hidden="true" />
          <span>Consent form signed on {dateOf(consent.signedAt)}. {isArtist && consent.id && <Link to={`/consents/${consent.id}`}>Open it</Link>}</span>
        </p>
      )}
      {isArtist && !consent && room.status === "booked" && <p className="tip">The consent form isn’t signed yet. The client sees it here, in their room.</p>}
      {canReview && (
        <section className="card room-form">
          <h2>How was it?</h2>
          <ReviewForm studioName={studioName} act={act} />
        </section>
      )}
      {aftercare && (
        <details className="card room-form" open={!isArtist}>
          <summary>Aftercare</summary>
          <ul className="care">{aftercare.split("\n").filter((line) => line.trim()).map((line, index) => <li key={index}>{line}</li>)}</ul>
        </details>
      )}
      {review && (
        <section className="card room-form review">
          <header><strong>{isArtist ? "Their review" : "Your review"}</strong><Stars value={review.stars} /></header>
          {review.text && <p>{review.text}</p>}
          {review.reply && <blockquote>{review.reply}</blockquote>}
          {isArtist && <Link to="/reviews">Answer it</Link>}
        </section>
      )}
    </>
  );
}
