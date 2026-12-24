import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useOutletContext, useParams, useSearchParams } from "react-router";
import { ArrowLeft, MessageCircle, MousePointerClick, Phone } from "lucide-react";

import {
  api,
  dateTime,
  longDay,
  STATUS_LABELS,
  timeAgo,
  type Enquiry,
  type EnquiryRow,
  type Status,
} from "../api.ts";
import { useStudio } from "../App.tsx";
import { Button, Loading, Notice, useReveal } from "../ui.tsx";
import { ShareLink } from "./Settings.tsx";

const REFRESH_MS = 15_000;

interface Page {
  enquiries: EnquiryRow[];
  hasMore: boolean;
  counts: Partial<Record<Status, number>>;
}

function Badge({ status }: { status: Status }) {
  return <span className={`badge badge--${status}`}>{STATUS_LABELS[status]}</span>;
}

/* Keeps rows the artist already has, with the newest version of each. */
function merge(old: EnquiryRow[], fresh: EnquiryRow[]) {
  const rows = new Map([...old, ...fresh].map((row) => [row.id, row]));
  return [...rows.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export default function Enquiries() {
  const { studio } = useStudio();
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "";
  const [page, setPage] = useState<Page & { status: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = page?.status === status;
  const scope = useReveal<HTMLDivElement>(`${ready}-${status}`);

  const query = status ? `status=${encodeURIComponent(status)}` : "";

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const fresh = await api<Page>(`/enquiries?${query}`, { signal });
        setError("");
        setPage((old) => {
          if (old?.status !== status) return { ...fresh, status };
          // Rows from "Show more" stay, unless they left this filter.
          const oldest = fresh.enquiries.at(-1)?.createdAt ?? "";
          const older = fresh.hasMore
            ? old.enquiries.filter((row) => row.createdAt < oldest)
            : [];
          return {
            ...fresh,
            status,
            enquiries: merge(older, fresh.enquiries),
            hasMore: older.length ? old.hasMore : fresh.hasMore,
          };
        });
      } catch (loadError) {
        if ((loadError as Error).name !== "AbortError") setError((loadError as Error).message);
      }
    },
    [query, status],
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
  useEffect(() => {
    document.title = `${waiting ? `(${waiting}) ` : ""}Enquiries | Ink Studio`;
  }, [waiting]);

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
    ["new", "New", waiting],
    ["declined", "Declined", page?.counts.declined ?? 0],
  ];

  if (page && total === 0) {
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
        </section>
      </div>
    );
  }

  return (
    <div className={`inbox ${id ? "inbox--open" : ""}`}>
      <section className="inbox-list" ref={scope}>
        <h1>Enquiries</h1>
        <div className="filters" role="group" aria-label="Filter">
          {filters.map(([value, label, amount]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => setParams(value ? { status: value } : {}, { replace: true })}
            >
              {label} <span>{amount}</span>
            </button>
          ))}
        </div>
        <Notice>{error}</Notice>
        {!ready && !error && <Loading />}
        {ready && page.enquiries.length === 0 && (
          <p className="empty">No enquiries here.</p>
        )}
        {ready && (
          <ul>
            {page.enquiries.map((row) => (
              <li key={row.id} data-reveal>
                <NavLink to={{ pathname: `/enquiries/${row.id}`, search: params.toString() }}>
                  <span className="row-top">
                    <strong>{row.clientName}</strong>
                    <Badge status={row.status} />
                  </span>
                  <span className="row-idea">{row.idea}</span>
                  <span className="row-meta">
                    <span>{row.budget}</span>
                    <time dateTime={row.createdAt}>{timeAgo(row.createdAt)}</time>
                  </span>
                </NavLink>
              </li>
            ))}
          </ul>
        )}
        {ready && page.hasMore && (
          <Button kind="light" busy={busy} onClick={showMore}>Show more</Button>
        )}
      </section>
      <section className="inbox-panel" aria-label="Enquiry">
        <Outlet context={{ refresh, studioName: studio.name }} />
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
  quoted: "Quote sent",
  booked: "Booked",
  completed: "Completed",
  declined: "Declined",
};

export function EnquiryPanel() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { refresh, studioName } = useOutletContext<{
    refresh: () => Promise<void>;
    studioName: string;
  }>();
  const [enquiry, setEnquiry] = useState<Enquiry>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setEnquiry(undefined);
    setError("");
    api<{ enquiry: Enquiry }>(`/enquiries/${id}`, { signal: controller.signal })
      .then((data) => setEnquiry(data.enquiry))
      .catch((loadError: Error) => {
        if (loadError.name !== "AbortError") setError(loadError.message);
      });
    return () => controller.abort();
  }, [id]);

  async function change(status: "new" | "declined") {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ enquiry: Enquiry }>(`/enquiries/${id}`, {
        method: "PATCH",
        body: { status },
      });
      setEnquiry(data.enquiry);
      await refresh();
    } catch (changeError) {
      setError((changeError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <Link className="back" to={{ pathname: "/enquiries", search: params.toString() }}>
      <ArrowLeft size={18} aria-hidden="true" /> All enquiries
    </Link>
  );
  if (!enquiry) return <>{back}{error ? <Notice>{error}</Notice> : <Loading />}</>;

  const firstName = enquiry.clientName.split(/\s+/)[0];
  const greeting = `Hi ${firstName}, this is ${studioName}. Thanks for your tattoo request!`;
  const details = [
    ["Idea", enquiry.idea],
    ["Placement", enquiry.placement],
    ["Size", enquiry.size],
    ["Budget", enquiry.budget],
    ["Preferred date", enquiry.preferredDate ? longDay(enquiry.preferredDate) : "Any day"],
    ["Phone", `+${enquiry.clientPhone}`],
  ];

  return (
    <>
      {back}
      <article className="card detail">
        <header>
          <h2>{enquiry.clientName}</h2>
          <Badge status={enquiry.status} />
        </header>
        <div className="actions">
          <a
            className="button button--dark"
            href={`https://wa.me/${enquiry.clientPhone}?text=${encodeURIComponent(greeting)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={18} aria-hidden="true" /> WhatsApp
          </a>
          <a className="button button--light" href={`tel:+${enquiry.clientPhone}`}>
            <Phone size={18} aria-hidden="true" /> Call
          </a>
        </div>
        <dl>
          {details.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        <h3>History</h3>
        <ol className="history">
          {enquiry.events.map((event, index) => (
            <li key={event.id}>
              {index === 0 ? "Request sent from your booking link" : EVENT_LABELS[event.toStatus]}
              <time dateTime={event.createdAt}>{dateTime(event.createdAt)}</time>
            </li>
          ))}
        </ol>
        <Notice>{error}</Notice>
        {enquiry.status === "new" && (
          <Button kind="light" busy={busy} onClick={() => change("declined")}>Decline</Button>
        )}
        {enquiry.status === "declined" && (
          <Button kind="light" busy={busy} onClick={() => change("new")}>Move back to New</Button>
        )}
      </article>
    </>
  );
}
