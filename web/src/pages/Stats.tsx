import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";

import { api, clock, indiaDay, longDay, monthName, rupees, type Schedule, type Stats } from "../api.ts";
import { Button, Loading, Notice, Rolling } from "../ui.tsx";

const otherMonth = (month: string, step: number) => {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + step);
  return date.toISOString().slice(0, 7);
};

const shortMonth = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", month: "short" });

const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });

/* One period at a glance: how many enquiries came in, and how many sessions. */
function Glance({
  title,
  label,
  enquiries,
  sessions,
  onOpen,
  open,
}: {
  title: string;
  label: string;
  enquiries: number;
  sessions: number;
  onOpen?: () => void;
  open?: boolean;
}) {
  const body = (
    <>
      <span>{title}</span>
      <small>{label}</small>
      <div>
        <p><strong><Rolling value={enquiries} /></strong> requests</p>
        <p><strong><Rolling value={sessions} /></strong> bookings</p>
      </div>
    </>
  );
  return onOpen ? (
    <button type="button" className="glance-card glance-button" aria-expanded={open} onClick={onOpen}>
      {body}
    </button>
  ) : (
    <div className="glance-card">{body}</div>
  );
}

/* Monthly numbers: enquiries, bookings and how many become bookings. */
export default function StatsPage() {
  const [month, setMonth] = useState(indiaDay().slice(0, 7));
  const [data, setData] = useState<Stats>();
  const [week, setWeek] = useState<Schedule>();
  const [openList, setOpenList] = useState<"" | "this" | "last">("");
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Stats | Ink Convention";
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api<Schedule>("/schedule", { signal: controller.signal })
      .then(setWeek)
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api<Stats>(`/stats?month=${month}`, { signal: controller.signal })
      .then((result) => {
        setData(result);
        setError("");
      })
      .catch((loadError: Error) => {
        if (loadError.name !== "AbortError") setError(loadError.message);
      });
    return () => controller.abort();
  }, [month]);

  const ready = data?.month === month;
  const totals = data?.enquiries;
  const booked = totals ? totals.booked + totals.completed : 0;
  const rate = totals && totals.total ? Math.round((booked / totals.total) * 100) : 0;
  const peak = Math.max(1, ...(data?.trend.flatMap((item) => [item.enquiries, item.bookings]) ?? [1]));
  const shownBookings = openList === "last" ? week?.lastWeek.appointments ?? [] : week?.thisWeek.appointments ?? [];
  const listTitle = openList === "last" ? "Who came last week" : "Bookings this week";

  return (
    <div className="stats">
      <Notice>{error}</Notice>
      <p className="hint">Tap “This week” or “Last week” to see names and times.</p>
      {data && (
        <section className="glance" aria-label="At a glance">
          <Glance
            title="This week"
            label={`${shortDay(data.glance.week.from)} – ${shortDay(data.glance.week.to)}`}
            enquiries={data.glance.week.enquiries}
            sessions={data.glance.week.sessions}
            onOpen={() => setOpenList(openList === "this" ? "" : "this")}
            open={openList === "this"}
          />
          <Glance
            title="Last week"
            label={`${shortDay(data.glance.lastWeek.from)} – ${shortDay(data.glance.lastWeek.to)}`}
            enquiries={data.glance.lastWeek.enquiries}
            sessions={data.glance.lastWeek.sessions}
            onOpen={() => setOpenList(openList === "last" ? "" : "last")}
            open={openList === "last"}
          />
          <Glance
            title="This month"
            label={monthName(data.glance.thisMonth.month)}
            enquiries={data.glance.thisMonth.enquiries}
            sessions={data.glance.thisMonth.sessions}
          />
          <Glance
            title="Last month"
            label={monthName(data.glance.lastMonth.month)}
            enquiries={data.glance.lastMonth.enquiries}
            sessions={data.glance.lastMonth.sessions}
          />
        </section>
      )}
      {openList && (
        <section className="week-list" aria-label={listTitle}>
          <h2>{listTitle}</h2>
          {!week && <Loading />}
          {week && shownBookings.length === 0 && <p className="none">No bookings in this week.</p>}
          {shownBookings.length > 0 && (
            <ul>
              {shownBookings.map((item) => (
                <li key={item.enquiryId}>
                  <Link to={`/enquiries/${item.enquiryId}`}>
                    <strong>{longDay(indiaDay(item.startsAt))}</strong>
                    <span className="time">
                      {clock(item.startsAt)} – {clock(item.endsAt)}
                    </span>
                    <span className="who">{item.clientName}</span>
                    <small>
                      {item.idea}
                      {item.isDone ? " · completed" : ""}
                    </small>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <header>
        <h1>{monthName(month)}</h1>
        <div>
          <Button kind="light" aria-label="Previous month" onClick={() => setMonth(otherMonth(month, -1))}>
            <ChevronLeft size={18} aria-hidden="true" />
          </Button>
          <Button kind="light" aria-label="Next month" onClick={() => setMonth(otherMonth(month, 1))}>
            <ChevronRight size={18} aria-hidden="true" />
          </Button>
        </div>
      </header>
      {!data && !error && <Loading />}
      {totals && data && (ready || !error) && (
        <div className="numbers" aria-busy={!ready}>
          <div className="stat-cards">
            <div><strong><Rolling value={totals.total} /></strong><span>New requests</span></div>
            <div><strong><Rolling value={data.bookings} /></strong><span>Bookings</span></div>
            <div><strong><Rolling value={rate} />%</strong><span>Requests that got booked</span></div>
          </div>
          <div className="stat-money">
            <section className="trend" aria-label="Money">
              <h2>Money</h2>
              <dl>
                <div><dt>Price of all bookings</dt><dd>{rupees(data.money.bookedPaise)}</dd></div>
                <div><dt>Tattoos done</dt><dd>{rupees(data.money.donePaise)}</dd></div>
                <div><dt>Deposits received</dt><dd>{rupees(data.money.depositsPaise)}</dd></div>
                {data.money.refundedPaise > 0 && <div><dt>Deposits sent back</dt><dd>{rupees(data.money.refundedPaise)}</dd></div>}
                <div><dt>Cancelled bookings</dt><dd>{data.cancelled}</dd></div>
                <div><dt>Didn’t come</dt><dd>{data.noShows}</dd></div>
              </dl>
              {data.money.unpriced > 0 && <p className="note">{data.money.unpriced} {data.money.unpriced === 1 ? "booking has" : "bookings have"} no price, so it isn’t counted here.</p>}
              <p className="note">From your quotes and the deposits you confirmed. What clients pay you in the studio isn’t in here.</p>
            </section>
            <section className="trend" aria-label="Where clients came from">
              <h2>Where clients came from</h2>
              {data.sources.length === 0 && <p className="note">No requests in this month.</p>}
              <ul className="came-from">
                {data.sources.map(({ name, total, booked: done }) => (
                  <li key={name}>
                    <span>{name}</span>
                    <small>{total} {total === 1 ? "request" : "requests"}, {done} booked</small>
                    <i><b style={{ width: `${(total / data.enquiries.total) * 100}%` }} /></i>
                  </li>
                ))}
              </ul>
            </section>
          </div>
          <a className="button button--light" href={`/api/stats/export?month=${month}`} download><Download size={18} aria-hidden="true" /> Download {monthName(month)} for Excel</a>
          <section className="trend" aria-label="Last 12 months">
            <h2>Last 12 months</h2>
            <p className="legend"><i className="bar-enquiries" /> Requests <i className="bar-bookings" /> Bookings</p>
            <div className="trend-bars">
              {data.trend.map((item) => (
                <div key={item.month} className={`trend-col ${item.month === month ? "current" : ""}`}>
                  <div className="trend-pair">
                    <i className="bar-enquiries" style={{ height: `${(item.enquiries / peak) * 100}%` }} title={`${item.enquiries} requests`} />
                    <i className="bar-bookings" style={{ height: `${(item.bookings / peak) * 100}%` }} title={`${item.bookings} bookings`} />
                  </div>
                  <span>{shortMonth(item.month)}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
