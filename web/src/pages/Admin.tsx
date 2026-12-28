import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";

import { api, dateOf, rupees, timeAgo } from "../api.ts";
import { Button, Glide, Loading, Notice, Stars } from "../ui.tsx";

interface Artist {
  id: string;
  name: string;
  city: string;
  slug: string;
  phone: string;
  createdAt: string;
  state: "trial" | "paid" | "over";
  until: string | null;
  isBlocked: boolean;
  enquiries: number;
  photos: number;
  lastSeenAt: string | null;
}
interface AdminPage {
  artists: Artist[];
  payments: { id: string; studioName: string; paymentId: string; amountPaise: number; paidAt: string }[];
  totalPaise: number;
  reviews: { studioId: string; enquiryId: string; studioName: string; name: string; stars: number; text: string; isHidden: boolean; createdAt: string }[];
  pricePaise: number;
  setup: {
    payments: "off" | "test" | "on";
    otp: boolean;
    whatsapp: boolean;
    ai: boolean;
    photos: "off" | "wrong_folder" | "waiting" | "on";
    databaseMb: number;
  };
}

const TABS = { artists: "Artists", payments: "Payments", reviews: "Reviews", setup: "Setup" } as const;
const SHOW = { all: "All", trial: "Trial", paid: "Paid", over: "Ended", blocked: "Blocked" } as const;
type Show = keyof typeof SHOW;

const PAYMENTS = {
  off: "Off. Everything is free. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
  test: "Razorpay’s test mode. No real money moves.",
  on: "On, with real money.",
};
const PHOTOS = {
  off: "In the database. Add PHOTO_FOLDER to use the host’s storage.",
  wrong_folder: "PHOTO_FOLDER is inside the app’s own folder, which updates can empty. Photos stay in the database. Use ~/ink-photos.",
  waiting: "The folder works. Photos move there after the next update of the site, when it’s sure that updates don’t empty it.",
  on: "In the host’s storage. New photos move there within a few minutes.",
};

/* For the owner of the site. */
export default function Admin() {
  const [page, setPage] = useState<AdminPage>();
  const [tab, setTab] = useState<keyof typeof TABS>("artists");
  const [show, setShow] = useState<Show>("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Admin | Ink Studio";
    api<AdminPage>("/admin").then(setPage).catch((loadError: Error) => setError(loadError.message));
  }, []);

  async function change(path: string, body: object) {
    setBusy(path);
    setError("");
    try {
      setPage(await api<AdminPage>(`/admin/${path}`, { method: "POST", body }));
    } catch (changeError) {
      setError((changeError as Error).message);
    } finally {
      setBusy("");
    }
  }

  const is = (artist: Artist, wanted: Show) =>
    wanted === "all" || (wanted === "blocked" ? artist.isBlocked : !artist.isBlocked && artist.state === wanted);
  const shown = useMemo(() => {
    const text = search.trim().toLowerCase();
    return page?.artists.filter(
      (artist) => is(artist, show) && (!text || `${artist.name} ${artist.city} ${artist.phone}`.toLowerCase().includes(text)),
    );
  }, [page, show, search]);

  if (!page) return error ? <Notice>{error}</Notice> : <Loading />;
  const { artists, payments, reviews, setup } = page;
  const count = (wanted: Show) => artists.filter((artist) => is(artist, wanted)).length;
  return (
    <div className="admin">
      <h1>Admin</h1>
      <div className="admin-totals">
        <p><strong>{count("all")}</strong> artists</p>
        <p><strong>{count("trial")}</strong> on trial</p>
        <p><strong>{count("paid")}</strong> paying</p>
        <p><strong>{rupees(page.totalPaise)}</strong> earned</p>
      </div>
      <div className="filters" role="group" aria-label="Part">
        <Glide at={tab} />
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((key) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>{TABS[key]}</button>
        ))}
      </div>
      <Notice>{error}</Notice>

      {tab === "artists" && (
        <>
          <div className="admin-search">
            <input className="input" type="search" aria-label="Search artists" placeholder="Name, city or number" value={search} onChange={(event) => setSearch(event.target.value)} />
            <select className="input" aria-label="Show" value={show} onChange={(event) => setShow(event.target.value as Show)}>
              {(Object.keys(SHOW) as Show[]).map((key) => <option key={key} value={key}>{SHOW[key]} ({count(key)})</option>)}
            </select>
          </div>
          <ul className="admin-list">
            {shown!.map((artist) => (
              <li className="card" key={artist.id}>
                <div>
                  <strong><Link to={`/book/${artist.slug}`} target="_blank">{artist.name}</Link></strong>{" "}
                  <span className={`badge ${artist.isBlocked ? "badge--blocked" : artist.state === "paid" ? "badge--booked" : artist.state === "trial" ? "badge--new" : ""}`}>
                    {artist.isBlocked ? "Blocked" : artist.state === "paid" ? "Paid" : artist.state === "trial" ? "Trial" : "Ended"}
                  </span>
                  <p>{artist.city} · <a href={`tel:+${artist.phone}`}>+{artist.phone}</a></p>
                  <p>
                    Joined {dateOf(artist.createdAt)}
                    {artist.until && ` · ${artist.state === "over" ? "ended" : "until"} ${dateOf(artist.until)}`}
                  </p>
                  <p>
                    {artist.enquiries} {artist.enquiries === 1 ? "request" : "requests"} · {artist.photos} {artist.photos === 1 ? "photo" : "photos"} · {artist.lastSeenAt ? `last here ${timeAgo(artist.lastSeenAt).toLowerCase()}` : "not logged in now"}
                  </p>
                </div>
                <div className="actions">
                  <Button kind="light" busy={busy === `artists/${artist.id}`} onClick={() => window.confirm(`Give ${artist.name} 15 more free days?`) && void change(`artists/${artist.id}`, { action: "give_days", days: 15 })}>
                    +15 days
                  </Button>
                  {artist.isBlocked ? (
                    <Button kind="light" busy={busy === `artists/${artist.id}`} onClick={() => void change(`artists/${artist.id}`, { action: "unblock" })}>Unblock</Button>
                  ) : (
                    <Button
                      kind="light"
                      busy={busy === `artists/${artist.id}`}
                      onClick={() => window.confirm(`Block ${artist.name}? They are logged out, and their page goes offline. Nothing is deleted.`) && void change(`artists/${artist.id}`, { action: "block" })}
                    >
                      Block
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {!shown!.length && <p className="intro">No artists here.</p>}
        </>
      )}

      {tab === "payments" && (
        <section className="card">
          <ul className="plain-list">
            {payments.map((payment) => (
              <li key={payment.id}>
                <span>{payment.studioName}<small>{dateOf(payment.paidAt)}, {payment.paymentId}</small></span>
                <strong>{rupees(payment.amountPaise)}</strong>
              </li>
            ))}
          </ul>
          <p className="intro">{payments.length ? "To give money back, open the payment in your Razorpay dashboard." : "No payments yet."}</p>
        </section>
      )}

      {tab === "reviews" && (
        <ul className="admin-list">
          {reviews.map((review) => (
            <li className="card" key={review.studioId + review.enquiryId}>
              <div>
                <strong>{review.name}</strong> about {review.studioName} <Stars value={review.stars} />
                {review.text && <p>{review.text}</p>}
              </div>
              <Button kind="light" busy={busy === `reviews/${review.studioId}/${review.enquiryId}`} onClick={() => void change(`reviews/${review.studioId}/${review.enquiryId}`, { isHidden: !review.isHidden })}>
                {review.isHidden ? "Show again" : "Hide"}
              </Button>
            </li>
          ))}
          {!reviews.length && <p className="intro">No reviews yet.</p>}
        </ul>
      )}

      {tab === "setup" && (
        <section className="card">
          <dl>
            <div><dt>Payments</dt><dd>{PAYMENTS[setup.payments]}</dd></div>
            <div><dt>Photos</dt><dd>{PHOTOS[setup.photos]}</dd></div>
            <div><dt>Database</dt><dd>{setup.databaseMb} MB used. Supabase’s free plan holds 500 MB.</dd></div>
            <div><dt>Sign-up by OTP</dt><dd>{setup.otp ? "On" : "Off. Add the three MSG91 settings."}</dd></div>
            <div><dt>WhatsApp messages</dt><dd>{setup.whatsapp ? "Interakt is connected" : "Off. Add the Interakt settings."}</dd></div>
            <div><dt>AI assistant</dt><dd>{setup.ai ? "On" : "Off. It gives fixed answers."}</dd></div>
          </dl>
        </section>
      )}
    </div>
  );
}
