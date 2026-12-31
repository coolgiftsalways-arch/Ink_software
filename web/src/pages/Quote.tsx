import { useState, type FormEvent } from "react";
import { Check, MessageCircle } from "lucide-react";

import {
  api,
  dateTime,
  indiaDay,
  longDay,
  rupees,
  type AutoMessage,
  type Enquiry,
} from "../api.ts";
import { Button, Field, Notice } from "../ui.tsx";

export const firstName = (enquiry: Enquiry) => enquiry.clientName.split(/\s+/)[0];

export function WhatsApp({
  phone,
  text,
  label,
  kind = "dark",
}: {
  phone: string;
  text: string;
  label: string;
  kind?: "dark" | "light" | "coral";
}) {
  return (
    <a
      className={`button button--${kind}`}
      href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      <MessageCircle size={18} aria-hidden="true" /> {label}
    </a>
  );
}

export function QuoteForm({
  enquiry,
  studioName,
  testMode,
  onSaved,
  onCancel,
}: {
  enquiry: Enquiry;
  studioName: string;
  testMode: boolean;
  onSaved: (enquiry: Enquiry) => void;
  onCancel: () => void;
}) {
  const last = enquiry.quotes[0];
  const wishedDay = enquiry.preferredDate ?? "";
  const [amount, setAmount] = useState(last ? String(last.amountPaise / 100) : "");
  const [day, setDay] = useState(wishedDay >= indiaDay() ? wishedDay : "");
  const [time, setTime] = useState("");
  const old = last?.details;
  const [advance, setAdvance] = useState(old?.advancePaise ? String(old.advancePaise / 100) : "");
  const [sittings, setSittings] = useState(old?.sittings ? String(old.sittings) : "");
  const [validUntil, setValidUntil] = useState((old?.validUntil ?? "") >= indiaDay() ? old!.validUntil! : "");
  const [terms, setTerms] = useState(old ? (old.terms ?? "") : enquiry.lastTerms);
  const [followUp, setFollowUp] = useState("2");
  const [ownMessage, setOwnMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // The message follows the price and date until the artist edits it.
  const when = [day && `on ${longDay(day)}`, time.trim() && `at ${time.trim()}`]
    .filter(Boolean)
    .join(" ");
  const suggested = [
    `Hi ${firstName(enquiry)}, this is ${studioName}.`,
    `The price for your tattoo is ${Number(amount) > 0 ? rupees(Number(amount) * 100) : "₹…"}.`,
    Number(sittings) > 1 && `It takes ${sittings} sittings.`,
    Number(advance) > 0 && Number(advance) < Number(amount) && `The advance to book is ${rupees(Number(advance) * 100)}, and ${rupees((Number(amount) - Number(advance)) * 100)} later.`,
    when && `I can do it ${when}.`,
    validUntil && `This price is valid until ${longDay(validUntil)}.`,
    terms.trim() && `${terms.trim().replace(/[.!?]?$/, "")}.`,
    "Would you like to book it?",
  ]
    .filter(Boolean)
    .join(" ");
  const message = ownMessage ?? suggested;

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await api<{ enquiry: Enquiry }>(`/enquiries/${enquiry.id}/quotes`, {
        method: "POST",
        body: {
          amount: Number(amount),
          offeredDate: day,
          offeredTime: time,
          advance: advance ? Number(advance) : null,
          sittings: sittings ? Number(sittings) : null,
          validUntil,
          terms,
          message,
          followUp,
        },
      });
      onSaved(data.enquiry);
    } catch (saveError) {
      setError((saveError as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="form quote-form" onSubmit={save}>
      <h3>{last ? "New quote" : "Your quote"}</h3>
      <Field label="Price in ₹" type="number" inputMode="numeric" min={1} max={1_000_000} step={1} value={amount} onChange={(event) => setAmount(event.target.value)} required autoFocus />
      <div className="pair">
        <Field label="Date (optional)" type="date" min={indiaDay()} value={day} onChange={(event) => setDay(event.target.value)} />
        <Field label="Time (optional)" placeholder="4 pm" maxLength={30} value={time} onChange={(event) => setTime(event.target.value)} />
      </div>
      <details className="quote-more" open={Boolean(old)}>
        <summary>Advance, sittings and terms <small>optional</small></summary>
        <div className="pair">
          <Field label="Advance in ₹" type="number" inputMode="numeric" min={1} max={Number(amount) || 1_000_000} step={1} value={advance} onChange={(event) => setAdvance(event.target.value)} hint={Number(advance) > 0 && Number(amount) >= Number(advance) ? `Balance: ${rupees((Number(amount) - Number(advance)) * 100)}` : undefined} />
          <Field label="Sittings" type="number" inputMode="numeric" min={1} max={50} step={1} value={sittings} onChange={(event) => setSittings(event.target.value)} />
        </div>
        <Field label="Price valid until" type="date" min={indiaDay()} value={validUntil} onChange={(event) => setValidUntil(event.target.value)} />
        <Field label="If they cancel or move the date" hint="We remember this for your next quote.">
          {(props) => (
            <textarea {...props} rows={2} maxLength={600} placeholder="The advance is not returned if you cancel less than 2 days before." value={terms} onChange={(event) => setTerms(event.target.value)} />
          )}
        </Field>
      </details>
      <Field label="Message to the client">
        {(props) => (
          <textarea {...props} rows={5} maxLength={1500} value={message} onChange={(event) => setOwnMessage(event.target.value)} required />
        )}
      </Field>
      <Field label="If they don’t book, follow up">
        {(props) => (
          <select {...props} value={followUp} onChange={(event) => setFollowUp(event.target.value)}>
            <option value="1">Tomorrow</option>
            <option value="2">In 2 days</option>
            <option value="3">In 3 days</option>
            <option value="7">In a week</option>
            <option value="none">Don’t follow up</option>
            {testMode && <option value="test">In 1 minute (test mode)</option>}
          </select>
        )}
      </Field>
      <Notice>{error}</Notice>
      <div className="actions">
        <Button type="submit" kind="coral" busy={busy}>Save quote</Button>
        <Button kind="light" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

/* ---------- Automatic messages of one enquiry ---------- */

const REASONS: Record<string, string> = {
  test: "Test mode: not sent",
  not_set_up: "Not sent: WhatsApp isn’t connected yet",
  stopped: "Not sent: the client replied STOP",
  foreign_number: "Not sent: this isn’t an Indian mobile number",
  rejected: "Not sent: WhatsApp refused it",
  unconfirmed: "We couldn’t confirm that this was sent",
};

function state(message: AutoMessage) {
  if (message.status === "sent") return `Sent ${dateTime(message.sentAt ?? message.sendAt)}`;
  if (message.status === "sending") return "Sending now";
  if (message.status === "scheduled") {
    return Date.parse(message.sendAt) <= Date.now()
      ? "Going out in a moment"
      : `Planned for ${dateTime(message.sendAt)}`;
  }
  return REASONS[message.reason] ?? "Not sent";
}

export function AutoMessages({ messages }: { messages: AutoMessage[] }) {
  if (!messages.length) return null;
  return (
    <section>
      <h3>Automatic messages</h3>
      <ul className="auto">
        {messages.map((message) => (
          <li key={message.id}>
            <details>
              <summary>
                <strong>{message.title}</strong>
                <span className={message.status === "sent" ? "good" : ""}>
                  {message.status === "sent" && <Check size={15} aria-hidden="true" />}
                  {state(message)}
                </span>
              </summary>
              <p>{message.body}</p>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
