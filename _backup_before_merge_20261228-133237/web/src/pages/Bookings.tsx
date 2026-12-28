import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { addDays, api, clock, indiaDay, longDay, monthName, type Appointment } from "../api.ts";
import { Button } from "../ui.tsx";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const REFRESH_MS = 30_000;

/* The Monday on or before a day, such as 2027-01-08. */
const mondayOf = (day: string) =>
  addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

const otherMonth = (month: string, step: number) => {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + step);
  return date.toISOString().slice(0, 7);
};

const firstName = (name: string) => name.split(/\s+/)[0];

/* Month grid on wide screens, week strip on phones. Tap a day to see who is
   coming at what time. Uses the same /calendar data as the Calendar page. */
export default function Bookings() {
  const today = indiaDay();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(today);
  const month = day.slice(0, 7);
  const start = mondayOf(`${month}-01`);
  const [page, setPage] = useState<{ start: string; appointments: Appointment[] }>();
  const [error, setError] = useState("");
  const ready = page?.start === start;

  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      if (document.visibilityState !== "visible") return;
      api<{ appointments: Appointment[] }>(`/calendar?from=${start}&days=42`, {
        signal: controller.signal,
      })
        .then((data) => {
          setPage({ start, appointments: data.appointments });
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
  }, [start]);

  const on = (value: string) =>
    ready ? page.appointments.filter((item) => indiaDay(item.startsAt) === value) : [];

  const lastDay = addDays(`${otherMonth(month, 1)}-01`, -1);
  const cells: string[] = [];
  for (let cell = start; cell <= lastDay || cells.length % 7; cell = addDays(cell, 1)) {
    cells.push(cell);
  }

  const weekStart = mondayOf(day);
  const week = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const agenda = on(day);

  return (
    <section className="bookings" aria-label="Bookings">
      <button type="button" className="bk-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide calendar" : "Show month calendar"}
      </button>
      {open && (
        <>
      <header>
        <h3>{monthName(month)}</h3>
        <div>
          <Button
            kind="light"
            aria-label="Previous month"
            onClick={() => setDay(`${otherMonth(month, -1)}-01`)}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </Button>
          <Button
            kind="light"
            aria-label="Next month"
            onClick={() => setDay(`${otherMonth(month, 1)}-01`)}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </Button>
        </div>
      </header>

      <div className="bk-month">
        {WEEKDAYS.map((name) => (
          <span key={name} aria-hidden="true">
            {name}
          </span>
        ))}
        {cells.map((cell) => {
          const items = on(cell);
          const amount = items.length
            ? `, ${items.length} ${items.length === 1 ? "booking" : "bookings"}`
            : "";
          return (
            <button
              key={cell}
              type="button"
              className={`${cell.startsWith(month) ? "" : "outside"} ${items.length ? "booked" : ""}`}
              aria-pressed={cell === day}
              aria-current={cell === today ? "date" : undefined}
              aria-label={`${longDay(cell)}${amount}`}
              onClick={() => setDay(cell)}
            >
              <b>{Number(cell.slice(8))}</b>
              {items[0] && (
                <i>
                  {firstName(items[0].clientName)}
                  {items.length > 1 ? ` +${items.length - 1}` : ""}
                </i>
              )}
            </button>
          );
        })}
      </div>

      <div className="bk-strip">
        {week.map((cell, index) => {
          const items = on(cell);
          return (
            <button
              key={cell}
              type="button"
              className={items.length ? "booked" : ""}
              aria-pressed={cell === day}
              aria-current={cell === today ? "date" : undefined}
              onClick={() => setDay(cell)}
            >
              <span>{WEEKDAYS[index]}</span>
              <b>{Number(cell.slice(8))}</b>
              <small>{items[0] ? firstName(items[0].clientName) : ""}</small>
            </button>
          );
        })}
      </div>

      <div className="bk-day" aria-live="polite">
        <h4>{day === today ? "Today" : longDay(day)}</h4>
        {error && <p className="none">{error}</p>}
        {ready && agenda.length === 0 && <p className="none">No bookings on this day.</p>}
        <ul>
          {agenda.map((item) => (
            <li key={item.enquiryId}>
              <Link to={`/enquiries/${item.enquiryId}`}>
                <time dateTime={item.startsAt}>
                  <strong>{clock(item.startsAt)}</strong>
                </time>
                <span className="who">{item.clientName}</span>
                <small>{item.idea}</small>
              </Link>
            </li>
          ))}
        </ul>
      </div>
        </>
      )}
    </section>
  );
}
