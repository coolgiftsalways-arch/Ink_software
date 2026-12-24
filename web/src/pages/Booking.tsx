import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { CircleCheck, MapPin } from "lucide-react";

import { api, ApiError } from "../api.ts";
import { Button, Field, Loading, Notice, useReveal } from "../ui.tsx";

const SIZES = ["Under 5 cm", "5 to 10 cm", "10 to 20 cm", "Larger than 20 cm", "Not sure yet"];
const BUDGETS = [
  "Under ₹3,000",
  "₹3,000 to ₹5,000",
  "₹5,000 to ₹10,000",
  "₹10,000 to ₹20,000",
  "Above ₹20,000",
  "Not sure yet",
];

const today = () => new Date().toLocaleDateString("en-CA");

function Select({ label, name, options }: { label: string; name: string; options: string[] }) {
  return (
    <Field label={label}>
      {(props) => (
        <select {...props} name={name} defaultValue="" required>
          <option value="" disabled>Choose</option>
          {options.map((option) => <option key={option}>{option}</option>)}
        </select>
      )}
    </Field>
  );
}

/* What a client sees when they tap the link in an artist's bio. */
export default function Booking() {
  const { slug } = useParams();
  const [artist, setArtist] = useState<{ name: string; city: string }>();
  const [missing, setMissing] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scope = useReveal<HTMLDivElement>(`${Boolean(artist)}-${sent}`);
  const path = `/book/${encodeURIComponent(slug ?? "")}`;

  useEffect(() => {
    api<{ name: string; city: string }>(path)
      .then((data) => {
        setArtist(data);
        document.title = `Request a tattoo from ${data.name}`;
      })
      .catch((loadError: ApiError) => setMissing(loadError.message));
  }, [path]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api(path, {
        method: "POST",
        body: { ...Object.fromEntries(form), adult: form.has("adult") },
      });
      setSent(true);
      window.scrollTo(0, 0);
    } catch (sendError) {
      setError((sendError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (missing) {
    return <div className="message"><h1>{missing}</h1><p>Ask the artist for a new link.</p></div>;
  }
  if (!artist) return <Loading />;

  return (
    <div className="book" ref={scope}>
      <header>
        <p data-reveal>
          <strong>{artist.name}</strong>
          <span><MapPin size={16} aria-hidden="true" /> {artist.city}</span>
        </p>
        <h1 data-reveal>Tell me about <em>your tattoo</em></h1>
      </header>

      {sent ? (
        <main className="card book-sent" data-reveal>
          <CircleCheck size={46} aria-hidden="true" />
          <h2>Request sent</h2>
          <p>{artist.name} will reply to you on WhatsApp with a price and a date.</p>
        </main>
      ) : (
        <main className="card" data-reveal>
          <form className="form" onSubmit={send}>
            <Field label="Your tattoo idea">
              {(props) => (
                <textarea {...props} name="idea" rows={4} maxLength={1500} placeholder="e.g. Black and grey fern" required />
              )}
            </Field>
            <Field label="Where on your body" name="placement" maxLength={60} placeholder="e.g. Inner forearm" required />
            <div className="pair">
              <Select label="Size" name="size" options={SIZES} />
              <Select label="Budget" name="budget" options={BUDGETS} />
            </div>
            <Field label="Preferred date (optional)" name="preferredDate" type="date" min={today()} />
            <div className="pair">
              <Field label="Your name" name="name" autoComplete="name" maxLength={80} required />
              <Field label="WhatsApp number" name="phone" type="tel" autoComplete="tel" placeholder="98765 43210" required />
            </div>
            {/* A trap for bots. People never see it. */}
            <div className="trap" aria-hidden="true">
              <label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
            </div>
            <label className="check">
              <input type="checkbox" name="adult" required /> I am 18 or older
            </label>
            <Notice>{error}</Notice>
            <Button type="submit" kind="coral" busy={busy}>Send request</Button>
            <small>
              Your details are shared only with {artist.name}, so they can reply to you.
            </small>
          </form>
        </main>
      )}
    </div>
  );
}
