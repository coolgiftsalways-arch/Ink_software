import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { CalendarDays } from "lucide-react";

import { PARTS, type Part } from "../../../server/wish.ts";
import { addDays, clock, indiaDay, longDay, rupees } from "../api.ts";
import { Button, Field, Notice } from "../ui.tsx";
import type { Act } from "./Compose.tsx";
import type { RoomData } from "./types.ts";

/* The booked date. The client can cancel it, or ask for another one. The
   artist answers on the enquiry, next to their calendar. */
export function Booking({ room, act, enquiryId }: { room: RoomData; act: Act; enquiryId?: string }) {
  const { booking, ended, studioName, side, deposit, quote } = room;
  const [form, setForm] = useState<"move" | "cancel">();
  const [day, setDay] = useState("");
  const [part, setPart] = useState<Part>("any");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const wish = booking?.wish;

  if (side === "artist") {
    if (!wish || !enquiryId) return null;
    return (
      <section className="date-card">
        <h2>They ask for a new date</h2>
        <p>{longDay(wish.day)}, {PARTS[wish.part]}.{wish.note && ` “${wish.note}”`}</p>
        <div className="actions"><Link className="button button--coral" to={`/enquiries/${enquiryId}`}>Answer</Link></div>
      </section>
    );
  }
  if (!booking) {
    if (!ended) return null;
    return (
      <section className="date-card">
        <h2>{ended === "client_cancelled" ? "You cancelled your booking" : ended === "artist_cancelled" ? `${studioName} had to cancel your booking` : "Your booking didn’t happen"}</h2>
        <p>Would you like another date? Write to {studioName} in the chat.</p>
      </section>
    );
  }
  if (Date.parse(booking.endsAt) < Date.now()) return null;

  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const { startsAt } = booking!;
    try {
      await act(form === "move" ? "/booking/move" : "/booking/cancel", "POST", form === "move" ? { startsAt, day, part, note } : { startsAt, note });
      setForm(undefined);
      setNote("");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const open = (next: typeof form) => () => {
    setError("");
    setNote("");
    setForm(next);
  };
  const isPaid = deposit?.state === "received" || deposit?.state === "paid";
  const canChange = Date.parse(booking.startsAt) > Date.now();
  return (
    <section className="date-card">
      <h2><CalendarDays size={20} aria-hidden="true" /> {longDay(indiaDay(booking.startsAt))}, {clock(booking.startsAt)}</h2>
      {wish ? (
        <p>You asked for <strong>{longDay(wish.day)}, {PARTS[wish.part]}</strong>. {studioName} will answer you here. Until then, your booked date stays.</p>
      ) : (
        <p>Your tattoo with {studioName} is booked.</p>
      )}
      {!form && canChange && (
        <div className="actions">
          <Button kind="light" onClick={open("move")}>{wish ? "Ask for another day" : "Ask for a new date"}</Button>
          <button type="button" className="link" onClick={open("cancel")}>Cancel booking</button>
        </div>
      )}
      {form && canChange && (
        <form className="form" onSubmit={send}>
          {form === "move" ? (
            <>
              <Field label="Which day suits you?" type="date" min={indiaDay()} max={addDays(indiaDay(), 365)} value={day} onChange={(event) => setDay(event.target.value)} required />
              <Field label="What time?">
                {(props) => (
                  <select {...props} value={part} onChange={(event) => setPart(event.target.value as Part)}>
                    {Object.entries(PARTS).map(([key, name]) => <option key={key} value={key}>{name[0]!.toUpperCase() + name.slice(1)}</option>)}
                  </select>
                )}
              </Field>
              <Field label="Message (optional)" maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} />
              <p>This only asks. Your date changes when {studioName} says yes.</p>
            </>
          ) : (
            <>
              <p><strong>Cancel your booking?</strong> {studioName} hears it at once, and somebody else can take this time.</p>
              {quote?.terms && <p className="tip">{studioName}’s terms: {quote.terms}</p>}
              {isPaid && <p>You paid a deposit of {rupees(deposit.amountPaise)}. {studioName} decides about it, so ask them in the chat.</p>}
              <Field label="Why? (optional)" maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} />
            </>
          )}
          <Notice>{error}</Notice>
          <div className="actions">
            <Button type="submit" kind="coral" busy={busy}>{form === "move" ? "Ask" : "Yes, cancel it"}</Button>
            <Button kind="light" onClick={open(undefined)}>{form === "move" ? "Not now" : "Keep my booking"}</Button>
          </div>
        </form>
      )}
    </section>
  );
}
