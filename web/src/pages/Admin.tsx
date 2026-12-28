import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, NavLink, useLocation, useNavigate, useParams } from "react-router";
import { ExternalLink, IndianRupee, LayoutDashboard, LogOut, Settings2, Star, Users } from "lucide-react";

import { api, ApiError, dateOf, rupees, timeAgo } from "../api.ts";
import { Button, Field, Glide, Loading, Logo, Notice, Stars, useReveal } from "../ui.tsx";
import { daysLeft } from "./Plan.tsx";
import { WhatsApp } from "./Quote.tsx";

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
  monthPaise: number;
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

const PARTS = {
  "": { name: "Overview", icon: LayoutDashboard },
  artists: { name: "Artists", icon: Users },
  payments: { name: "Payments", icon: IndianRupee },
  reviews: { name: "Reviews", icon: Star },
  setup: { name: "Setup", icon: Settings2 },
} as const;
type Part = keyof typeof PARTS;
const PART_KEYS = Object.keys(PARTS) as Part[];
const SOON_DAYS = 5;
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

function AdminLogin({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function logIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api("/admin/login", { method: "POST", body: { email: values.get("email"), password: values.get("password") } });
      onDone();
    } catch (loginError) {
      setError((loginError as Error).message);
      setBusy(false);
    }
  }
  return (
    <main className="admin-login">
      <Logo />
      <form className="card form" onSubmit={logIn}>
        <h1>Admin login</h1>
        <Field label="Email" name="email" type="email" autoComplete="username" required autoFocus />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <Notice>{error}</Notice>
        <Button type="submit" busy={busy}>Log in</Button>
      </form>
      <p>Are you a tattoo artist? <Link to="/login">Log in here</Link></p>
    </main>
  );
}

const stateOf = (artist: Artist) =>
  artist.isBlocked ? { name: "Blocked", look: "badge--blocked" }
  : artist.state === "paid" ? { name: "Paid", look: "badge--booked" }
  : artist.state === "trial" ? { name: "Trial", look: "badge--new" }
  : { name: "Ended", look: "" };

function StateBadge({ artist }: { artist: Artist }) {
  const { name, look } = stateOf(artist);
  return <span className={`badge ${look}`}>{name}</span>;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const lastHere = ({ lastSeenAt }: Artist) =>
  lastSeenAt ? `Last here ${timeAgo(lastSeenAt).replace("Just", "just")}` : "Not logged in now";

/* For the owner of the site. */
export default function Admin() {
  const [page, setPage] = useState<AdminPage>();
  const [isLoggedOut, setIsLoggedOut] = useState(false);
  const wanted = useParams()["*"] ?? "";
  const part = PART_KEYS.find((key) => key === wanted) ?? "";
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const scope = useReveal<HTMLDivElement>(`admin-${part}-${Boolean(page)}`);
  const [show, setShow] = useState<Show>("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const fail = useCallback((failure: unknown) => {
    // 404: an artist who is not an admin
    if (failure instanceof ApiError && [401, 404].includes(failure.status)) setIsLoggedOut(true);
    else setError((failure as Error).message);
  }, []);
  const load = useCallback(() => {
    setError("");
    api<AdminPage>("/admin")
      .then((data) => {
        setPage(data);
        setIsLoggedOut(false);
      })
      .catch(fail);
  }, [fail]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    document.title = `${part ? PARTS[part].name : "Admin"} | Ink Studio`;
    window.scrollTo(0, 0);
  }, [part]);

  async function logOut() {
    await api("/admin/logout", { method: "POST" }).catch(() => {});
    setPage(undefined);
    setIsLoggedOut(true);
  }

  async function change(path: string, body: object) {
    setBusy(path);
    setError("");
    try {
      setPage(await api<AdminPage>(`/admin/${path}`, { method: "POST", body }));
    } catch (changeError) {
      fail(changeError);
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

  if (isLoggedOut) return <AdminLogin onDone={load} />;
  if (!page) return <main className="admin-login">{error ? <Notice>{error}</Notice> : <Loading />}</main>;
  const { artists, payments, reviews, setup } = page;
  const count = (wanted: Show) => artists.filter((artist) => is(artist, wanted)).length;
  const open = (wanted: Show) => {
    setShow(wanted);
    setSearch("");
    navigate("/admin/artists");
  };
  const ending = artists
    .filter((artist) => !artist.isBlocked && artist.until && artist.state !== "over" && daysLeft({ until: artist.until }) <= SOON_DAYS)
    .sort((one, other) => Date.parse(one.until!) - Date.parse(other.until!));
  const toDo = [
    setup.payments === "off" && "Payments are off, so everything is free for everybody",
    setup.payments === "test" && "Payments are in test mode",
    !setup.otp && "Nobody can sign up: the OTP settings are missing",
    setup.photos === "off" && "Photos fill up the database",
    setup.photos === "wrong_folder" && "The photo folder is in the wrong place",
    !setup.whatsapp && "Automatic WhatsApp messages are off",
    !setup.ai && "The AI assistant only gives fixed answers",
  ].filter((line) => line !== false);
  return (
    <div className="shell admin-shell">
      <header className="top">
        <Logo />
        <button type="button" onClick={() => void logOut()}><LogOut size={18} aria-hidden="true" /> Log out</button>
      </header>
      <nav className="nav" aria-label="Admin">
        <Glide at={pathname} />
        <Logo />
        {PART_KEYS.map((key) => {
          const { name, icon: Icon } = PARTS[key];
          return (
            <NavLink key={key} to={key ? `/admin/${key}` : "/admin"} end>
              <Icon size={21} aria-hidden="true" /> {name}
            </NavLink>
          );
        })}
        <div className="nav-end">
          <a href="/" target="_blank" rel="noreferrer"><ExternalLink size={19} aria-hidden="true" /> Open the website</a>
          <button type="button" onClick={() => void logOut()}><LogOut size={19} aria-hidden="true" /> Log out</button>
        </div>
      </nav>
      <main className="main admin" ref={scope}>
      <h1>{PARTS[part].name}</h1>
      <Notice>{error}</Notice>

      {part === "" && (
        <>
          <div className="admin-totals" data-reveal>
            <button type="button" onClick={() => open("all")}><strong>{count("all")}</strong> {count("all") === 1 ? "artist" : "artists"}</button>
            <button type="button" onClick={() => open("trial")}><strong>{count("trial")}</strong> on trial</button>
            <button type="button" onClick={() => open("paid")}><strong>{count("paid")}</strong> paying</button>
            <Link to="/admin/payments"><strong>{rupees(page.monthPaise)}</strong> this month<small>{rupees(page.totalPaise)} in total</small></Link>
          </div>
          <div className="admin-cards">
            <div>
            <section className="card" data-reveal>
              <header><h2>Newest artists</h2><button type="button" className="link" onClick={() => open("all")}>See all</button></header>
              <ul className="plain-list">
                {artists.slice(0, 5).map((artist) => (
                  <li key={artist.id}>
                    <span><Link to={`/book/${artist.slug}`} target="_blank">{artist.name}</Link><small>{artist.city}, joined {dateOf(artist.createdAt)}</small></span>
                    <StateBadge artist={artist} />
                  </li>
                ))}
              </ul>
              {!artists.length && <p>Nobody has signed up yet.</p>}
            </section>
            <section className="card" data-reveal>
              <header><h2>Latest payments</h2><Link to="/admin/payments">See all</Link></header>
              <ul className="plain-list">
                {payments.slice(0, 5).map((payment) => (
                  <li key={payment.id}><span>{payment.studioName}<small>{dateOf(payment.paidAt)}</small></span><strong>{rupees(payment.amountPaise)}</strong></li>
                ))}
              </ul>
              {!payments.length && <p>No payments yet.</p>}
            </section>
            </div>
            <div>
            <section className="card" data-reveal>
              <header><h2>Ending soon</h2></header>
              {ending.length > 0 ? (
                <ul className="plain-list">
                  {ending.slice(0, 5).map((artist) => (
                    <li key={artist.id}>
                      <span><strong>{artist.name}</strong><small>{artist.state === "paid" ? "Plan" : "Free trial"} until {dateOf(artist.until!)}</small></span>
                      <WhatsApp
                        kind="light"
                        phone={artist.phone}
                        text={`Hi ${artist.name}, your ${artist.state === "paid" ? "Ink Studio plan" : "free trial of Ink Studio"} ends on ${dateOf(artist.until!)}. You can continue for ${rupees(page.pricePaise)} a month under Settings, Your plan: ${window.location.origin}/settings`}
                        label="Remind"
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No trial or plan ends in the next {SOON_DAYS} days.</p>
              )}
            </section>
            <section className="card" data-reveal>
              <header><h2>Still to set up</h2><Link to="/admin/setup">Open setup</Link></header>
              <ul className="plain-list">{toDo.map((line) => <li key={line}><span>{line}</span></li>)}</ul>
              {!toDo.length && <p>Everything is set up.</p>}
            </section>
            </div>
          </div>
        </>
      )}

      {part === "artists" && (
        <>
          <div className="admin-search">
            <input className="input" type="search" aria-label="Search artists" placeholder="Name, city or number" value={search} onChange={(event) => setSearch(event.target.value)} />
            <select className="input" aria-label="Show" value={show} onChange={(event) => setShow(event.target.value as Show)}>
              {(Object.keys(SHOW) as Show[]).map((key) => <option key={key} value={key}>{SHOW[key]} ({count(key)})</option>)}
            </select>
          </div>
          <ul className="admin-list">
            {shown!.map((artist) => (
              <li className="card admin-artist" key={artist.id}>
                <div>
                  <strong><Link to={`/book/${artist.slug}`} target="_blank">{artist.name}</Link></strong>
                  <p>{artist.city} · <a href={`tel:+${artist.phone}`}>+{artist.phone}</a></p>
                </div>
                <div>
                  <StateBadge artist={artist} />
                  <p>{artist.until ? `${artist.state === "over" ? "Ended" : "Until"} ${dateOf(artist.until)}` : "Not started"}</p>
                </div>
                <div>
                  {plural(artist.enquiries, "request")}, {plural(artist.photos, "photo")}
                  <p>{lastHere(artist)}</p>
                  <p>Joined {dateOf(artist.createdAt)}</p>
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

      {part === "payments" && (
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

      {part === "reviews" && (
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

      {part === "setup" && (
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
      </main>
    </div>
  );
}
