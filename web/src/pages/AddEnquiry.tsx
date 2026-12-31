import { useState, type FormEvent } from "react";
import { Link, useNavigate, useOutletContext } from "react-router";
import { ArrowLeft } from "lucide-react";

import { BY_HAND, SOURCES } from "../../../server/sources.ts";
import { api, indiaDay, type Enquiry } from "../api.ts";
import { BUDGETS, PLACES, SIZES } from "../options.ts";
import { Button, Field, Notice } from "../ui.tsx";

const optional = (options: string[]) => options.filter((option) => option !== "Not sure yet");

/* Somebody who called, walked in or wrote on Instagram. */
export default function AddEnquiry() {
  const { refresh } = useOutletContext<{ refresh: () => Promise<void> }>();
  const navigate = useNavigate();
  const [source, setSource] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!source) return setError("Choose where they came from.");
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const { enquiry } = await api<{ enquiry: Enquiry }>("/enquiries", { method: "POST", body: { ...values, source } });
      void refresh();
      navigate(`/enquiries/${enquiry.id}`, { replace: true });
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  const pick = (label: string, name: string, options: string[]) => (
    <Field label={`${label} (optional)`}>
      {(props) => (
        <select {...props} name={name} defaultValue="">
          <option value="">Not said yet</option>
          {optional(options).map((option) => <option key={option}>{option}</option>)}
        </select>
      )}
    </Field>
  );
  return (
    <>
      <Link className="back" to="/enquiries"><ArrowLeft size={18} aria-hidden="true" /> All enquiries</Link>
      <form className="card form detail" onSubmit={save}>
        <header><h2>Add an enquiry</h2></header>
        <p className="hint-line">For somebody who called, walked in or sent you a message. They get no automatic message about this.</p>
        <div className="choice" role="group" aria-label="Where did they come from?">
          <span>Where did they come from?</span>
          <div>
            {BY_HAND.map((key) => (
              <button key={key} type="button" aria-pressed={source === key} onClick={() => setSource(key)}>{key === "friend" ? "A friend" : SOURCES[key]}</button>
            ))}
          </div>
        </div>
        <div className="pair">
          <Field label="Name" name="name" maxLength={80} autoComplete="off" required />
          <Field label="WhatsApp number" name="phone" type="tel" inputMode="tel" autoComplete="off" placeholder="98200 11122" required />
        </div>
        <Field label="What do they want?">
          {(props) => <textarea {...props} name="idea" rows={3} maxLength={1500} required />}
        </Field>
        <div className="pair">
          {pick("Spot", "placement", PLACES)}
          {pick("Size", "size", SIZES)}
        </div>
        <div className="pair">
          {pick("Budget", "budget", BUDGETS)}
          <Field label="Date they want (optional)" name="preferredDate" type="date" min={indiaDay()} />
        </div>
        <Notice>{error}</Notice>
        <div className="actions">
          <Button type="submit" kind="coral" busy={busy}>Add enquiry</Button>
          <Link className="button button--light" to="/enquiries">Cancel</Link>
        </div>
      </form>
    </>
  );
}
