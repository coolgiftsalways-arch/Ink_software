import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";

import {
  addDays,
  api,
  clock,
  indiaDay,
  longDay,
  monthName,
  type Appointment,
} from "../api.ts";
import { Button, Loading, Notice, useReveal } from "../ui.tsx";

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

export default function Calendar() {
  const [params, setParams] = useSearchParams();
  const today = indiaDay();
  const asked = params.get("day");
  const day = isDay(asked) ? asked : today;
  const month = day.slice(0, 7);
  const start = firstCell(month);
  const [page, setPage] = useState<{ start: string; appointments: Appointment[] }>();
  const [error, setError] = useState("");
  const ready = page?.start === start;
  const scope = useReveal<HTMLUListElement>(`${ready}-${day}`);

  useEffect(() => {
    document.title = "Calendar | Ink Studio";
  }, []);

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

  const go = (value: string) => setParams({ day: value }, { replace: true });
  const goMonth = (step: number) => {
    const next = otherMonth(month, step);
    go(next === today.slice(0, 7) ? today : `${next}-01`);
  };
  const on = (value: string) =>
    ready ? page.appointments.filter((item) => indiaDay(item.startsAt) === value) : [];

  const lastDay = addDays(`${otherMonth(month, 1)}-01`, -1);
  const cells: string[] = [];
  for (let cell = start; cell <= lastDay || cells.length % 7; cell = addDays(cell, 1)) {
    cells.push(cell);
  }
  const agenda = on(day);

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
            const amount = items.length
              ? `, ${items.length} ${items.length === 1 ? "booking" : "bookings"}`
              : "";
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
                {items.slice(0, 2).map((item) => (
                  <i key={item.enquiryId} className={item.isDone ? "done" : ""}>
                    {clock(item.startsAt)} {item.clientName.split(/\s+/)[0]}
                  </i>
                ))}
                {items.length > 2 && <small>+{items.length - 2} more</small>}
                {items.length > 0 && <em>{items.length}</em>}
              </button>
            );
          })}
        </div>
      </section>
      <section className="agenda" aria-live="polite">
        <h2>{day === today ? "Today" : longDay(day)}</h2>
        <Notice>{error}</Notice>
        {!ready && !error && <Loading />}
        {ready && !agenda.length && <p className="empty">No bookings on this day.</p>}
        <ul ref={scope}>
          {agenda.map((item) => (
            <li key={item.enquiryId} data-reveal>
              <Link to={`/enquiries/${item.enquiryId}`}>
                <time dateTime={item.startsAt}>
                  <strong>{clock(item.startsAt)}</strong> to {clock(item.endsAt)}
                </time>
                <strong>{item.clientName}</strong>
                <span>{item.idea}</span>
                <small>{item.isDone ? "Completed" : item.placement}</small>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
