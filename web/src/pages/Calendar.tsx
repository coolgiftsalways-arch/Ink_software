import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight, Pencil, Plus, StickyNote, Trash2 } from "lucide-react";

import {
  addDays,
  api,
  clock,
  clock24,
  indiaDay,
  longDay,
  monthName,
  type Appointment,
  type CalendarNote,
} from "../api.ts";
import { Button, Field, Loading, Notice, useReveal } from "../ui.tsx";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const REFRESH_MS = 30_000;

/* The Monday on or before the first of the month. */
function firstCell(month: string) {
  const weekday = new Date(`${month}-01T00:00:00Z`).getUTCDay();
  return addDays(`${month}-01`, -((weekday + 6) % 7));
}

function otherMonth(month: string, step: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + step);
  return date.toISOString().slice(0, 7);
}

const isDay = (text: string | null): text is string =>
  /^20\d\d-\d\d-\d\d$/.test(text ?? "") && !Number.isNaN(Date.parse(text!)) && addDays(text!, 0) === text;

/* Bookings and notes of one day, in the order they happen. Notes without a time come first. */
type Item = { at: string } & ({ booking: Appointment; note?: undefined } | { note: CalendarNote; booking?: undefined });

const noteClock = (note: CalendarNote) => clock(`${note.day}T${note.time}:00+05:30`);

type Draft = Omit<CalendarNote, "id"> & { id?: string };

function NoteForm({ first, onSaved, onClose }: { first: Draft; onSaved: (note: CalendarNote) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    form.current?.querySelector("textarea")?.focus();
  }, []);
  // Another day picked in the calendar while writing: the note goes there.
  useEffect(() => setDraft((now) => ({ ...now, day: first.day })), [first.day]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { id, ...body } = draft;
      const { note } = await api<{ note: CalendarNote }>(`/calendar/notes${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", body });
      onSaved(note);
    } catch (saveError) {
      setError((saveError as Error).message);
      setBusy(false);
    }
  }

  return (
    <form ref={form} className="form note-form" onSubmit={save} aria-label={draft.id ? "Change note" : "New note"}>
      <Field label="Your note">
        {(props) => (
          <textarea
            {...props}
            rows={3}
            maxLength={500}
            required
            placeholder="Order black ink, day off, guest artist…"
            value={draft.text}
            onChange={(event) => setDraft({ ...draft, text: event.target.value })}
          />
        )}
      </Field>
      <div className="note-when">
        <Field label="Day" type="date" min="2000-01-01" max="2099-12-31" required value={draft.day} onChange={(event) => setDraft({ ...draft, day: event.target.value })} />
        <Field label="Time (optional)" type="time" value={draft.time} onChange={(event) => setDraft({ ...draft, time: event.target.value })} />
      </div>
      <Notice>{error}</Notice>
      <div className="actions">
        <Button type="submit" busy={busy}>Save note</Button>
        <Button kind="light" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}

export default function Calendar() {
  const [params, setParams] = useSearchParams();
  const today = indiaDay();
  const asked = params.get("day");
  const day = isDay(asked) ? asked : today;
  const month = day.slice(0, 7);
  const start = firstCell(month);
  const [page, setPage] = useState<{ start: string; appointments: Appointment[]; notes?: CalendarNote[] }>();
  const [writing, setWriting] = useState<Draft>();
  const [round, setRound] = useState(0); // Goes up to load again
  const [error, setError] = useState("");
  const ready = page?.start === start;
  const scope = useReveal<HTMLUListElement>(`${ready}-${day}`);

  useEffect(() => {
    document.title = "Calendar | Ink Convention";
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      if (document.visibilityState !== "visible") return;
      api<{ appointments: Appointment[]; notes?: CalendarNote[] }>(`/calendar?from=${start}&days=42`, {
        signal: controller.signal,
      })
        .then((data) => {
          setPage({ start, ...data });
          setError("");
        })
        .catch((loadError: Error) => {
          if (loadError.name !== "AbortError") setError(loadError.message);
        });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [start, round]);

  const go = (value: string) => {
    setParams({ day: value }, { replace: true });
    setWriting((now) => now && !now.id ? { ...now, day: value } : now);
  };
  const goMonth = (step: number) => {
    const next = otherMonth(month, step);
    go(next === today.slice(0, 7) ? today : `${next}-01`);
  };
  const on = (value: string): Item[] =>
    ready
      ? [
          ...page.appointments
            .filter((item) => indiaDay(item.startsAt) === value)
            .map((booking) => ({ at: clock24(booking.startsAt), booking })),
          ...(page.notes ?? []).filter((note) => note.day === value).map((note) => ({ at: note.time, note })),
        ].sort((a, b) => a.at.localeCompare(b.at))
      : [];

  async function remove(note: CalendarNote) {
    if (!window.confirm("Delete this note?")) return;
    try {
      await api(`/calendar/notes/${note.id}`, { method: "DELETE" });
      if (writing?.id === note.id) setWriting(undefined);
      setRound((now) => now + 1);
    } catch (removeError) {
      setError((removeError as Error).message);
    }
  }

  const lastDay = addDays(`${otherMonth(month, 1)}-01`, -1);
  const cells: string[] = [];
  for (let cell = start; cell <= lastDay || cells.length % 7; cell = addDays(cell, 1)) {
    cells.push(cell);
  }
  const agenda = on(day).filter(({ note }) => !note || note.id !== writing?.id); // Not twice while changing it

  return (
    <div className="calendar">
      <section>
        <header>
          <h1>{monthName(month)}</h1>
          <div>
            {day !== today && <Button kind="light" onClick={() => go(today)}>Today</Button>}
            <Button kind="light" aria-label="Previous month" onClick={() => goMonth(-1)}>
              <ChevronLeft size={20} aria-hidden="true" />
            </Button>
            <Button kind="light" aria-label="Next month" onClick={() => goMonth(1)}>
              <ChevronRight size={20} aria-hidden="true" />
            </Button>
          </div>
        </header>
        <div className="month">
          {WEEKDAYS.map((name) => <span key={name} aria-hidden="true">{name}</span>)}
          {cells.map((cell) => {
            const items = on(cell);
            const bookings = items.filter((item) => item.booking).length;
            const notes = items.length - bookings;
            const amount =
              (bookings ? `, ${bookings} ${bookings === 1 ? "booking" : "bookings"}` : "") +
              (notes ? `, ${notes} ${notes === 1 ? "note" : "notes"}` : "");
            return (
              <button
                key={cell}
                type="button"
                className={cell.startsWith(month) ? "" : "outside"}
                aria-pressed={cell === day}
                aria-current={cell === today ? "date" : undefined}
                aria-label={`${longDay(cell)}${amount}`}
                onClick={() => go(cell)}
              >
                <b>{Number(cell.slice(8))}</b>
                {items.slice(0, 2).map(({ booking, note }) =>
                  booking ? (
                    <i key={booking.enquiryId} className={booking.isDone ? "done" : ""}>
                      {clock(booking.startsAt)} {booking.clientName.split(/\s+/)[0]}
                    </i>
                  ) : (
                    <i key={note.id} className="note">{note.text}</i>
                  ),
                )}
                {items.length > 2 && <small>+{items.length - 2} more</small>}
                {items.length > 0 && (
                  <span className="marks">
                    {bookings > 0 && <em>{bookings}</em>}
                    {notes > 0 && <em className="note">{notes}</em>}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
      <section className="agenda">
        <header>
          <h2>{day === today ? "Today" : longDay(day)}</h2>
          {ready && page.notes && !writing && (
            <Button kind="light" onClick={() => setWriting({ day, time: "", text: "" })}>
              <Plus size={18} aria-hidden="true" /> Add note
            </Button>
          )}
        </header>
        {writing && (
          <NoteForm
            key={writing.id ?? "new"}
            first={writing}
            onClose={() => setWriting(undefined)}
            onSaved={(note) => {
              setWriting(undefined);
              setRound((now) => now + 1);
              if (note.day !== day) setParams({ day: note.day }, { replace: true });
            }}
          />
        )}
        <Notice>{error}</Notice>
        {!ready && !error && <Loading />}
        {ready && !agenda.length && !writing && <p className="empty">Nothing on this day yet.</p>}
        <ul ref={scope} aria-live="polite">
          {agenda.map(({ booking, note }) =>
            booking ? (
              <li key={booking.enquiryId} data-reveal>
                <Link to={`/enquiries/${booking.enquiryId}`}>
                  <time dateTime={booking.startsAt}>
                    <strong>{clock(booking.startsAt)}</strong> to {clock(booking.endsAt)}
                  </time>
                  <strong>{booking.clientName}</strong>
                  <span>{booking.idea}</span>
                  <small>{booking.isDone ? "Completed" : booking.placement === "Not said yet" ? "" : booking.placement}</small>
                </Link>
              </li>
            ) : (
              <li key={note.id} className="note-card" data-reveal>
                <div>
                  <small><StickyNote size={15} aria-hidden="true" /> {note.time ? noteClock(note) : "Note"}</small>
                  <button type="button" aria-label="Change note" title="Change" onClick={() => setWriting(note)}><Pencil size={17} aria-hidden="true" /></button>
                  <button type="button" aria-label="Delete note" title="Delete" onClick={() => void remove(note)}><Trash2 size={17} aria-hidden="true" /></button>
                </div>
                <p>{note.text}</p>
              </li>
            ),
          )}
        </ul>
      </section>
    </div>
  );
}
