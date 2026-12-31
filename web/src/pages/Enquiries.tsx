import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext, useParams, useSearchParams } from "react-router";
import { ArrowLeft, Bell, Brush, MessagesSquare, MousePointerClick, Phone, Plus, Search, Trash2 } from "lucide-react";

import { sourceName } from "../../../server/sources.ts";
import { PARTS } from "../../../server/wish.ts";
import { REQUEST_QUESTIONS } from "../../../server/request-answers.ts";
import { findTattooStyle } from "../../../server/tattoo-styles.ts";

import {
  addDays,
  api,
  clock,
  dateTime,
  END_LABELS,
  indiaDay,
  longDay,
  rupees,
  type Schedule,
  STATUS_LABELS,
  timeAgo,
  type BookingEnd,
  type Enquiry,
  type EnquiryRow,
  type Status,
  type Studio,
} from "../api.ts";
import { useStudio } from "../Dashboard.tsx";
import { photoUrl } from "../photo.ts";
import { Button, collapse, Glide, HoldButton, Loading, LoadingRows, Notice, Stars, useReveal } from "../ui.tsx";
import { QuoteLines } from "../room/QuoteCard.tsx";
import Bookings from "./Bookings.tsx";
import { AppointmentForm } from "./Appointment.tsx";
import { AutoMessages, firstName, QuoteForm, WhatsApp } from "./Quote.tsx";
import { ShareLink } from "./Settings.tsx";

const REFRESH_MS = 15_000;

interface Page {
  enquiries: EnquiryRow[];
  hasMore: boolean;
  counts: Partial<Record<Status, number>>;
  dueCount: number;
  unreadCount: number;
}

function Badge({ status }: { status: Status }) {
  return <span className={`badge badge--${status}`}>{STATUS_LABELS[status]}</span>;
}

const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  });

/* This week's bookings, refreshed with the list. */
function useSchedule() {
  const [schedule, setSchedule] = useState<Schedule>();

  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      if (document.visibilityState !== "visible") return;
      api<Schedule>("/schedule", { signal: controller.signal })
        .then(setSchedule)
        .catch(() => {});
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  return schedule;
}

/* A new request the artist has not answered for over a day. */
const isWaiting = (row: EnquiryRow) => row.status === "new" && Date.now() - Date.parse(row.createdAt) > 24 * 3_600_000;

const waitingFor = (row: EnquiryRow) => {
  const days = Math.floor((Date.now() - Date.parse(row.createdAt)) / (24 * 3_600_000));
  return `Waiting ${days} ${days === 1 ? "day" : "days"}`;
};

/* The day in three numbers, and who comes today at what time. */
function Today({ due, schedule }: { due: number; schedule?: Schedule }) {
  const [waiting, setWaiting] = useState<number>();

  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      if (document.visibilityState !== "visible") return;
      api<{ enquiries: EnquiryRow[] }>("/enquiries?status=new", { signal: controller.signal })
        .then((data) => setWaiting(data.enquiries.filter(isWaiting).length))
        .catch(() => {});
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  const today = indiaDay();
  const bookings = schedule?.thisWeek.appointments.filter((appointment) => indiaDay(appointment.startsAt) === today);
  const numbers = [
    { label: "Need a reply", amount: waiting, to: "?status=new", kind: "wait" },
    { label: "Follow up", amount: schedule && due, to: "?status=due", kind: "due" },
    { label: "Booked today", amount: bookings?.length, to: "/calendar", kind: "booked" },
  ];

  return (
    <section className="today" aria-label="Today">
      <div className="today-numbers">
        {numbers.map(({ label, amount, to, kind }) => (
          <Link key={kind} to={to} className={amount ? `is-${kind}` : ""}>
            <strong>{amount ?? <>&nbsp;</>}</strong>
            <span>{label}</span>
          </Link>
        ))}
      </div>
      {bookings !== undefined && bookings.length > 0 && (
        <ul>
          {bookings.map((appointment) => (
            <li key={appointment.enquiryId}>
              <Link to={`/enquiries/${appointment.enquiryId}`}>
                <strong>{clock(appointment.startsAt)}</strong>
                <span>{appointment.clientName}<small>{appointment.idea}</small></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* Everyone booked this week, with the day and time. Refreshes with the list. */
function Upcoming({ schedule }: { schedule?: Schedule }) {
  if (!schedule?.thisWeek.appointments.length) return null;
  const today = indiaDay();
  const tomorrow = addDays(today, 1);
  const { from, to, appointments } = schedule.thisWeek;

  return (
    <section className="upcoming" aria-label="This week">
      <div className="week">
        <strong>{appointments.length}</strong>
        <span>
          {appointments.length === 1 ? "booking" : "bookings"} this week
          <small>
            {shortDay(from)} – {shortDay(to)}
          </small>
        </span>
      </div>
      <ul>
        {appointments.map((appointment) => {
          const day = indiaDay(appointment.startsAt);
          const when = day === today ? "Today" : day === tomorrow ? "Tomorrow" : longDay(day);
          return (
            <li key={appointment.enquiryId}>
              <Link to={`/enquiries/${appointment.enquiryId}`}>
                <span className="up-when">
                  <strong>{clock(appointment.startsAt)}</strong>
                  <span>{when}</span>
                </span>
                <span className="up-who">{appointment.clientName}</span>
                <span className="row-idea">{appointment.idea}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* Keeps rows the artist already has, with the newest version of each. */
function merge(old: EnquiryRow[], fresh: EnquiryRow[]) {
  const rows = new Map([...old, ...fresh].map((row) => [row.id, row]));
  return [...rows.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export default function Enquiries() {
  const { studio, testMode, hasForms } = useStudio();
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "";
  const q = params.get("q") ?? "";
  const [words, setWords] = useState(q);
  const isAdding = useLocation().pathname === "/enquiries/add";
  const [page, setPage] = useState<Page & { key: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [askDelete, setAskDelete] = useState("");
  const [deleting, setDeleting] = useState("");
  const navigate = useNavigate();
  const query = new URLSearchParams({ ...(status && { status }), ...(q && { q }) }).toString();
  const ready = page?.key === query;
  const scope = useReveal<HTMLDivElement>(`${ready}-${status}`);
  const schedule = useSchedule();

  // Searches a moment after the last letter.
  useEffect(() => {
    if (words.trim() === q) return undefined;
    const timer = setTimeout(() => {
      setParams((old) => {
        if (words.trim()) old.set("q", words.trim());
        else old.delete("q");
        return old;
      }, { replace: true });
    }, 300);
    return () => clearTimeout(timer);
  }, [words, q, setParams]);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const fresh = await api<Page>(`/enquiries?${query}`, { signal });
        setError("");
        setPage((old) => {
          if (old?.key !== query) return { ...fresh, key: query };
          // Rows from "Show more" stay, unless they left this filter.
          const oldest = fresh.enquiries.at(-1)?.createdAt ?? "";
          const older = fresh.hasMore
            ? old.enquiries.filter((row) => row.createdAt < oldest)
            : [];
          return {
            ...fresh,
            key: query,
            enquiries: merge(older, fresh.enquiries),
            hasMore: older.length ? old.hasMore : fresh.hasMore,
          };
        });
      } catch (loadError) {
        if ((loadError as Error).name !== "AbortError") setError((loadError as Error).message);
      }
    },
    [query],
  );

  // New requests appear by themselves while the page is on screen.
  useEffect(() => {
    const controller = new AbortController();
    const run = () => {
      if (document.visibilityState === "visible") void refresh(controller.signal);
    };
    run();
    const timer = setInterval(run, REFRESH_MS);
    document.addEventListener("visibilitychange", run);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [refresh]);

  const waiting = page?.counts.new ?? 0;
  const due = page?.dueCount ?? 0;
  useEffect(() => {
    const todo = waiting + due;
    document.title = `${todo ? `(${todo}) ` : ""}Enquiries | Ink Convention`;
  }, [waiting, due]);

  /* The enquiry is deleted: back to the list, where its row closes. */
  async function dropRow(gone: string) {
    if (id === gone) {
      navigate({ pathname: "/enquiries", search: params.toString() }, { replace: true });
      await new Promise((done) => setTimeout(done, 60)); // On phones the list has to appear first
    }
    await collapse(scope.current?.querySelector<HTMLElement>(`[data-row="${gone}"]`));
    setPage((old) => old && { ...old, enquiries: old.enquiries.filter((item) => item.id !== gone) });
    void refresh();
  }

  async function removeEnquiry(row: EnquiryRow) {
    setDeleting(row.id);
    setError("");
    try {
      await api(`/enquiries/${row.id}`, { method: "DELETE" });
      await dropRow(row.id);
    } catch (deleteError) {
      setError((deleteError as Error).message);
    } finally {
      setDeleting("");
      setAskDelete("");
    }
  }

  async function showMore() {
    const last = page?.enquiries.at(-1);
    if (!last) return;
    setBusy(true);
    try {
      const older = await api<Page>(
        `/enquiries?${query}&before=${encodeURIComponent(last.createdAt)}`,
      );
      setPage((old) =>
        old && {
          ...old,
          enquiries: merge(old.enquiries, older.enquiries),
          hasMore: older.hasMore,
        },
      );
    } catch (loadError) {
      setError((loadError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const total = Object.values(page?.counts ?? {}).reduce((sum, value) => sum + value, 0);
  const filters: [string, string, number][] = [
    ["", "All", total],
    ["due", "Follow up", due],
    ["unread", "Unread", page?.unreadCount ?? 0],
    ["new", "New", waiting],
    ["quoted", "Quoted", page?.counts.quoted ?? 0],
    ["booked", "Booked", page?.counts.booked ?? 0],
    ["completed", "Completed", page?.counts.completed ?? 0],
    ["declined", "Declined", page?.counts.declined ?? 0],
  ];

  if (page && total === 0 && !isAdding) {
    return (
      <div ref={scope}>
        <h1>Enquiries</h1>
        <section className="card start" data-reveal>
          <h2>Get your first enquiry</h2>
          <p>
            Put this link in your Instagram bio. When a client fills in the form,
            their request appears here.
          </p>
          <ShareLink slug={studio.slug} />
          <p className="next">
            <Link to="/my-page">Add your photos and details</Link> first, so clients see your work.
          </p>
          <p className="next">Somebody called or walked in? <Link to="/enquiries/add">Add them by hand</Link></p>
        </section>
      </div>
    );
  }

  return (
    <div className={`inbox ${id || isAdding ? "inbox--open" : ""}`}>
      <section className="inbox-list" ref={scope}>
        <header className="list-head">
          <h1>Enquiries</h1>
          <Link className="button button--light" to="/enquiries/add"><Plus size={18} aria-hidden="true" /> Add</Link>
        </header>
        <Today due={due} schedule={schedule} />
        <label className="search">
          <Search size={18} aria-hidden="true" />
          <input type="search" aria-label="Search enquiries" placeholder="Name, number or idea" maxLength={60} value={words} onChange={(event) => setWords(event.target.value)} />
        </label>
        <div className="filters" role="group" aria-label="Filter">
          <Glide at={status} />
          {filters.filter(([value, , amount]) => !value || amount || value === status).map(([value, label, amount]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => setParams({ ...(value && { status: value }), ...(q && { q }) }, { replace: true })}
            >
              {label} <span>{amount}</span>
            </button>
          ))}
        </div>
        <Notice>{error}</Notice>
        {!ready && !error && <LoadingRows />}
        {ready && page.enquiries.length === 0 && (
          <p className="empty">{q ? `Nobody found for “${q}”.` : status === "due" ? "Nobody to follow up today." : status === "unread" ? "You’ve read every message." : "No enquiries here."}</p>
        )}
        {ready && (
          <ul className="people">
            {page.enquiries.map((row) => (
              <li key={row.id} data-row={row.id} data-reveal>
                <NavLink to={{ pathname: `/enquiries/${row.id}`, search: params.toString() }}>
                  <span className="chat-face" aria-hidden="true">{[...row.clientName][0]?.toUpperCase()}</span>
                  <span className="row-main">
                    <span className="row-top">
                      <strong>{row.clientName}</strong>
                      {row.unread > 0 && <span className="unread">{row.unread} new</span>}
                      <time dateTime={row.createdAt}>{timeAgo(row.createdAt)}</time>
                    </span>
                    <span className="row-idea">{row.idea}</span>
                    <span className="row-meta">
                      {row.isDue ? (
                        <span className="due"><Bell size={14} aria-hidden="true" /> Follow up</span>
                      ) : (
                        <span>{row.pricePaise ? rupees(row.pricePaise) : row.budget === "Not said yet" ? "No budget yet" : row.budget}</span>
                      )}
                      {row.ended ? <span className="badge badge--wait">{END_LABELS[row.ended]}</span> : row.wantsNewDate ? <span className="badge badge--wait">Asks for a new date</span> : isWaiting(row) ? <span className="badge badge--wait">{waitingFor(row)}</span> : <Badge status={row.status} />}
                    </span>
                  </span>
                </NavLink>
                <div className={`row-actions ${askDelete === row.id ? "is-asking" : ""}`}>
                  {askDelete === row.id ? (
                    <>
                      <span>Delete this enquiry for good, with its booking, chat and photos?</span>
                      <button
                        type="button"
                        className="row-delete danger"
                        disabled={deleting === row.id}
                        onClick={() => void removeEnquiry(row)}
                      >
                        {deleting === row.id ? "Deleting…" : "Yes, delete"}
                      </button>
                      <button type="button" className="row-delete" onClick={() => setAskDelete("")}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button type="button" className="row-delete" aria-label={`Delete the enquiry of ${row.clientName}`} onClick={() => setAskDelete(row.id)}>
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {ready && page.hasMore && (
          <Button kind="light" busy={busy} onClick={showMore}>Show more</Button>
        )}
        <Upcoming schedule={schedule} />
        <Bookings />
      </section>
      <section className="inbox-panel" aria-label="Enquiry">
        <Outlet context={{ refresh, dropRow, studio, testMode, hasForms }} />
      </section>
    </div>
  );
}

export function PickEnquiry() {
  return (
    <div className="pick">
      <MousePointerClick size={30} aria-hidden="true" />
      <p>Choose an enquiry to see the details.</p>
    </div>
  );
}

const EVENT_LABELS: Record<Status, string> = {
  new: "Moved back to New",
  quoted: "Quote made",
  booked: "Booked",
  completed: "Completed",
  declined: "Declined",
};

const ROOM_LABELS = {
  none: "Chat with the client and show the design on their own skin.",
  design: "Your design is waiting for their answer.",
  change: "The client wants a change.",
  approved: "The client approved the design.",
};

const DEPOSIT_LABELS = {
  asked: "Waiting for the deposit",
  paid: "They say they paid. Check the deposit",
  received: "Deposit received",
  refunded: "You sent the deposit back",
};

/* The same step can mean different things, depending on where it came from. */
function eventLabel({ events, ended, source }: Enquiry, index: number) {
  if (index === 0) return events[0]!.isByHand ? "Added by hand" : source === "directory" ? "Request sent from Find an artist" : "Request sent from your booking link";
  const before = events[index - 1]?.toStatus;
  const { toStatus } = events[index]!;
  if (toStatus === "quoted" && before === "booked") {
    const end = ended.find(({ createdAt }) => createdAt === events[index]!.createdAt);
    return end ? `Booking: ${END_LABELS[end.kind].toLowerCase()}` : "Booking cancelled";
  }
  if (toStatus === "quoted" && before === "declined") return "Moved back to Quoted";
  if (toStatus === "booked" && before === "booked") return "Booking date changed";
  if (toStatus === "booked" && before === "completed") return "Moved back to Booked";
  return EVENT_LABELS[toStatus];
}

export function EnquiryPanel() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { refresh, dropRow, studio, testMode, hasForms } = useOutletContext<{
    refresh: () => Promise<void>;
    dropRow: (id: string) => Promise<void>;
    studio: Studio;
    testMode: boolean;
    hasForms: boolean;
  }>();
  const [enquiry, setEnquiry] = useState<Enquiry>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<"quote" | "booking" | "end">();
  const [hasNewLink, setHasNewLink] = useState(false);
  const changes = useRef(0);

  // Reads it again now and then, so message times stay correct.
  useEffect(() => {
    const controller = new AbortController();
    setEnquiry(undefined);
    setError("");
    setForm(undefined);
    setHasNewLink(false);
    const load = async (isFirst: boolean) => {
      if (!isFirst && document.visibilityState !== "visible") return;
      const before = changes.current;
      try {
        const data = await api<{ enquiry: Enquiry }>(`/enquiries/${id}`, {
          signal: controller.signal,
        });
        if (before === changes.current) setEnquiry(data.enquiry);
      } catch (loadError) {
        if (isFirst && (loadError as Error).name !== "AbortError") {
          setError((loadError as Error).message);
        }
      }
    };
    void load(true);
    const timer = setInterval(() => void load(false), REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [id]);

  function show(fresh: Enquiry) {
    changes.current += 1;
    if (fresh.id === id) setEnquiry(fresh);
    void refresh();
  }

  async function run(path: string, method: string, body?: unknown) {
    setBusy(true);
    setError("");
    try {
      show((await api<{ enquiry: Enquiry }>(`/enquiries/${id}${path}`, { method, body })).enquiry);
    } catch (changeError) {
      setError((changeError as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function endBooking(kind: BookingEnd) {
    await run("/booking/end", "POST", { kind });
    setForm(undefined);
  }
  async function keepDate() {
    setBusy(true);
    setError("");
    try {
      await api(`/rooms/${id}/booking/keep`, { method: "POST", body: { wish: enquiry!.wish!.number } });
      show((await api<{ enquiry: Enquiry }>(`/enquiries/${id}`)).enquiry);
    } catch (keepError) {
      setError((keepError as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function newLink() {
    if (!window.confirm("Switch off this client’s private link? It stops at once for everybody who has it. You then get a new one to send.")) return;
    setBusy(true);
    setError("");
    try {
      await api(`/rooms/${id}/link`, { method: "POST" });
      show((await api<{ enquiry: Enquiry }>(`/enquiries/${id}`)).enquiry);
      setHasNewLink(true);
    } catch (linkError) {
      setError((linkError as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    setError("");
    try {
      await api(`/enquiries/${id}`, { method: "DELETE" });
      await dropRow(id!);
    } catch (deleteError) {
      setError((deleteError as Error).message);
      setBusy(false);
    }
  }
  const change = (status: Status) => run("", "PATCH", { status });

  const back = (
    <Link className="back" to={{ pathname: "/enquiries", search: params.toString() }}>
      <ArrowLeft size={18} aria-hidden="true" /> All enquiries
    </Link>
  );
  if (!enquiry) return <>{back}{error ? <Notice>{error}</Notice> : <Loading />}</>;

  const { status, clientPhone, quotes } = enquiry;
  const quote = quotes[0];
  const ended = status === "quoted" || status === "declined" ? enquiry.ended[0] : undefined;
  const studioName = studio.name;
  const { startsAt, endsAt } = enquiry;
  const forms = {
    enquiry,
    onCancel: () => setForm(undefined),
    onSaved: (fresh: Enquiry) => {
      setForm(undefined);
      show(fresh);
    },
  };
  const hello = `Hi ${firstName(enquiry)}, this is ${studioName}.`;
  const newDate = ended && `${hello} ${ended.kind === "no_show" ? "We missed you at your booking." : "Your booking is cancelled."} Would you like a new date?`;
  const roomLink = `${window.location.origin}/room/${enquiry.room}`;
  const planned = enquiry.messages.find((message) => message.status === "scheduled" && Date.parse(message.sendAt) > Date.now());
  const details = [
    ["Idea", enquiry.idea],
    ["Placement", enquiry.placement],
    ["Size", enquiry.size],
    ["Budget", enquiry.budget],
    ...REQUEST_QUESTIONS.flatMap(({ name, label }) => (enquiry.answers?.[name] ? [[label, enquiry.answers[name]]] : [])),
    ["Preferred date", enquiry.preferredDate ? longDay(enquiry.preferredDate) : "Any day"],
    ["Phone", `+${enquiry.clientPhone}`],
    ["Came from", sourceName(enquiry.source)],
  ];

  return (
    <>
      {back}
      <article className="card detail">
        <header>
          <h2><Link to={`/clients/${enquiry.clientId}`}>{enquiry.clientName}</Link></h2>
          <Badge status={enquiry.status} />
        </header>
        {form === "quote" && (
          <QuoteForm {...forms} studioName={studioName} testMode={testMode} />
        )}
        {form === "booking" && <AppointmentForm {...forms} />}
        {form === "end" && (
          <section className="quote-form end-form">
            <h3>What happened?</h3>
            <div className="actions">
              <Button kind="light" busy={busy} onClick={() => void endBooking("client_cancelled")}>The client cancelled</Button>
              <Button kind="light" busy={busy} onClick={() => void endBooking("artist_cancelled")}>I have to cancel</Button>
              {startsAt && Date.parse(startsAt) <= Date.now() && <Button kind="light" busy={busy} onClick={() => void endBooking("no_show")}>They didn’t come</Button>}
            </div>
            <p>The date becomes free, and you can book a new one. The client isn’t told by itself, so please message them.</p>
            <button type="button" className="link" onClick={() => setForm(undefined)}>Keep the booking</button>
          </section>
        )}
        {!form && (
          <>
            {ended && (
              <p className="booking-ended">
                <strong>{END_LABELS[ended.kind]}</strong>
                {ended.startsAt && <> It was booked for {longDay(indiaDay(ended.startsAt))}, {clock(ended.startsAt)}.</>}
                {enquiry.deposit?.state === "received" && <> You still have the deposit of {rupees(enquiry.deposit.amountPaise)}. <Link to={`/rooms/${enquiry.id}?tab=design`}>Sent it back?</Link></>}
              </p>
            )}
            {enquiry.wish && (
              <section className="date-card">
                <h3>They ask for a new date</h3>
                <p><strong>{longDay(enquiry.wish.day)}, {PARTS[enquiry.wish.part]}</strong>{enquiry.wish.note && <><br />“{enquiry.wish.note}”</>}</p>
                <div className="actions">
                  <Button kind="coral" onClick={() => setForm("booking")}>Choose the new date</Button>
                  <Button kind="light" busy={busy} onClick={() => void keepDate()}>Keep the booked date</Button>
                </div>
                <small>They see your answer in the chat.</small>
              </section>
            )}
            {startsAt && endsAt && (
              <section className="quote booked">
                <p>
                  <strong>{longDay(indiaDay(startsAt))}</strong>
                  {clock(startsAt)} to {clock(endsAt)}
                </p>
                <Link to={`/calendar?day=${indiaDay(startsAt)}`}>See this day in the calendar</Link>
              </section>
            )}
            {quote && status !== "new" && (
              <section className="quote">
                <p>
                  <strong>{rupees(quote.amountPaise)}</strong>
                  {!startsAt &&
                    [quote.offeredDate && longDay(quote.offeredDate), quote.offeredTime]
                      .filter(Boolean)
                      .join(", ")}
                </p>
                {quote.details && <QuoteLines amountPaise={quote.amountPaise} {...quote.details} />}
                {status === "quoted" && quote.details?.validUntil && quote.details.validUntil < indiaDay() && <small>This price has ended. Send a new quote if it changed.</small>}
                {status === "quoted" && (
                  <small>
                    {enquiry.design === "approved"
                      ? "They approved the design. Choose the date together."
                      : enquiry.isDue
                      ? "No booking yet. It’s time to follow up."
                      : planned
                        ? `Automatic follow-up: ${dateTime(planned.sendAt)}`
                        : enquiry.followUpOn
                          ? `You’ll be reminded on ${longDay(enquiry.followUpOn)}`
                          : "No follow-up planned"}
                  </small>
                )}
                {status === "quoted" && (
                  <div className="actions">
                    {enquiry.isDue && enquiry.design !== "approved" ? (
                      <>
                        <WhatsApp
                          kind="coral"
                          phone={clientPhone}
                          text={newDate || `${hello} Did you get a chance to look at my quote of ${rupees(quote.amountPaise)}? Would you like to book it?`}
                          label={ended ? "Offer a new date" : "Follow up on WhatsApp"}
                        />
                        <Button kind="light" busy={busy} onClick={() => run("/followed-up", "POST")}>
                          I’ve messaged them
                        </Button>
                      </>
                    ) : (
                      <WhatsApp kind="coral" phone={clientPhone} text={newDate || quote.message} label={ended ? "Offer a new date" : enquiry.design === "approved" ? "Ask for the day on WhatsApp" : "Send quote on WhatsApp"} />
                    )}
                  </div>
                )}
              </section>
            )}
            <div className="actions">
              {status === "new" && (
                <Button kind="coral" onClick={() => setForm("quote")}>Make a quote</Button>
              )}
              {status === "quoted" && (
                <>
                  <Button onClick={() => setForm("booking")}>Book a date</Button>
                  <Button kind="light" onClick={() => setForm("quote")}>Change quote</Button>
                </>
              )}
              {status === "booked" && (
                <Button kind={startsAt ? "light" : "coral"} onClick={() => setForm("booking")}>
                  {startsAt ? "Change date" : "Choose the date"}
                </Button>
              )}
              {status === "booked" && startsAt && Date.parse(startsAt) <= Date.now() && (
                <Button kind="coral" busy={busy} onClick={() => change("completed")}>Tattoo done</Button>
              )}
              {status !== "quoted" && (
                <WhatsApp
                  kind={status === "booked" ? "dark" : "light"}
                  phone={clientPhone}
                  text={
                    status === "new"
                      ? `${hello} Thanks for your tattoo request!`
                      : status === "booked" && startsAt
                        ? `${hello} Your tattoo is booked for ${longDay(indiaDay(startsAt))} at ${clock(startsAt)}.`
                        : hello
                  }
                  label="WhatsApp"
                />
              )}
              <a className="button button--light" href={`tel:+${clientPhone}`}>
                <Phone size={18} aria-hidden="true" /> Call
              </a>
            </div>
          </>
        )}
        <Notice>{error}</Notice>
        {!form && (
          <section className="room-link">
            <p>
              <strong>Design Room</strong>
              {enquiry.unread > 0 && <> <span className="unread">{enquiry.unread} new</span></>}
              <br />
              {ROOM_LABELS[enquiry.design ?? "none"]}
              {enquiry.deposit && enquiry.deposit.state !== "waived" && (
                <> {DEPOSIT_LABELS[enquiry.deposit.state]} ({rupees(enquiry.deposit.amountPaise)})</>
              )}
            </p>
            <div className="actions">
              <Link className="button" to={`/rooms/${enquiry.id}`}><Brush size={18} aria-hidden="true" /> Open the room</Link>
              <Link className="button" to={`/inbox/${enquiry.id}`}><MessagesSquare size={18} aria-hidden="true" /> Chat</Link>
              {hasNewLink && <WhatsApp kind="coral" phone={clientPhone} text={`${hello} Here is your new private link. The old one doesn’t work any more: ${roomLink}`} label="Send the new link" />}
            </div>
            <small>
              {enquiry.hasLinkEnded ? "Their private link has ended, because nothing happened for 180 days. "
                : hasNewLink ? "The old link is off. " : "Private link sent to the wrong person? "}
              <button type="button" className="link" disabled={busy} onClick={() => void newLink()}>{enquiry.hasLinkEnded ? "Make a new link" : hasNewLink ? "Switch this one off too" : "Switch it off"}</button>
            </small>
          </section>
        )}
        {hasForms && !form && (status === "booked" || status === "completed") && (
          <section className="after">
            <p>
              {enquiry.consentId ? <>Consent form signed. <Link to={`/consents/${enquiry.consentId}`}>Open it</Link></> : "The consent form isn’t signed yet."}
              {status === "completed" && <><br />{enquiry.review ? <>They gave you <Stars value={enquiry.review.stars} /> <Link to="/reviews">See it</Link></> : "No review yet."}</>}
            </p>
            <div className="actions">
              {!enquiry.consentId && status === "booked" && (
                <WhatsApp kind="light" phone={clientPhone} text={`${hello} Please sign the consent form before your tattoo: ${roomLink}`} label="Send the consent form" />
              )}
              {status === "completed" && (
                <WhatsApp
                  kind="light"
                  phone={clientPhone}
                  text={`${hello} Thank you for your tattoo! Here is how to take care of it${enquiry.review ? "" : ", and I’d love a short review there"}: ${roomLink}`}
                  label={enquiry.review ? "Send the aftercare" : "Send aftercare, ask for a review"}
                />
              )}
            </div>
          </section>
        )}
        {enquiry.themeId && (
          <p className="tattoo-style"><strong>Tattoo style</strong> {findTattooStyle(enquiry.themeId)?.title ?? enquiry.themeId}</p>
        )}
        {enquiry.photoId && (
          <div className="like">
            <a href={photoUrl(studio.slug, enquiry.photoId, "large")} target="_blank" rel="noopener noreferrer">
              <img src={photoUrl(studio.slug, enquiry.photoId)} alt={enquiry.photoTitle || "Your work"} />
            </a>
            <p><strong>Wants something like this</strong>{enquiry.photoTitle}</p>
          </div>
        )}
        {enquiry.clientPhotos?.length > 0 && (
          <section>
            <strong>Photos from the client</strong>
            <div className="request-photos">
              {enquiry.clientPhotos.map((photo, index) => (
                <a key={photo} href={`/api/rooms/${enquiry.id}/photos/${photo}`} target="_blank" rel="noopener noreferrer">
                  <img src={`/api/rooms/${enquiry.id}/photos/${photo}`} alt={`Photo ${index + 1} from the client`} />
                </a>
              ))}
            </div>
          </section>
        )}
        <dl>
          {details.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        <AutoMessages messages={enquiry.messages} />
        <section>
          <h3>History</h3>
          <ol className="history">
            {enquiry.events.map((event, index) => (
              <li key={event.id}>
                {eventLabel(enquiry, index)}
                <time dateTime={event.createdAt}>{dateTime(event.createdAt)}</time>
              </li>
            ))}
          </ol>
        </section>
        {!form && (status === "new" || status === "quoted") && (
          <Button kind="light" busy={busy} onClick={() => change("declined")}>Decline</Button>
        )}
        {!form && status === "booked" && (
          <Button kind="light" busy={busy} onClick={() => setForm("end")}>Cancel or didn’t come</Button>
        )}
        {status === "completed" && (
          <Button kind="light" busy={busy} onClick={() => change("booked")}>Move back to Booked</Button>
        )}
        {status === "declined" && (
          <Button kind="light" busy={busy} onClick={() => change(quote ? "quoted" : "new")}>
            {quote ? "Move back to Quoted" : "Move back to New"}
          </Button>
        )}
        <div className="phone-only">
          <HoldButton busy={busy} question="Delete this enquiry for good, with its booking, chat and photos?" onConfirm={() => void remove()}>
            <Trash2 size={17} aria-hidden="true" /> Hold to delete
          </HoldButton>
        </div>
      </article>
    </>
  );
}