import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { BadgeCheck, CalendarCheck, Globe, Hourglass, Inbox, IndianRupee, KeyRound, LayoutDashboard, Palette, PenLine, Search, Settings2, Star, Users } from "lucide-react";

import { applySite } from "../../../server/site.ts";
import { api, ApiError, dateOf, rupees, timeAgo } from "../api.ts";
import { Shell } from "../Shell.tsx";
import { useThemeColors } from "../theme.ts";
import { Button, Field, Glide, Loading, Logo, Notice, Stars, useReveal } from "../ui.tsx";
import "./admin.css";
import {
  Face,
  facesOf,
  Highlight,
  Nothing,
  PayKeys,
  PlanSplit,
  Setup,
  SetupCard,
  StateBadge,
  Steps,
  Tile,
  TimeLeft,
  type AdminPage,
  type Artist,
  type Faces,
} from "./AdminParts.tsx";
import { ArtistEdit } from "./ArtistEdit.tsx";
import { Connections, Prices, Themes, Website, type Send } from "./AdminSettings.tsx";
import { daysLeft } from "./Plan.tsx";
import { WhatsApp } from "./Quote.tsx";

const PARTS = {
  "": { name: "Overview", icon: LayoutDashboard, about: "" },
  artists: { name: "Artists", icon: Users, about: "Everybody who signed up, and how long their plan still runs." },
  payments: { name: "Payments", icon: IndianRupee, about: "Who is on which plan, and every payment." },
  reviews: { name: "Reviews", icon: Star, about: "What clients write. Hide one that is false or insulting." },
  website: { name: "Texts and photos", icon: PenLine, about: "What visitors read and see. A change is live at once." },
  themes: { name: "Themes", icon: Palette, about: "Which designs artists can choose for their page." },
  setup: { name: "Connections", icon: Settings2, about: "The keys of other services, and your own login. Keys are stored encrypted and never shown again." },
} as const;
type Part = keyof typeof PARTS;
const menuItem = (key: Part) => ({ name: PARTS[key].name, to: key ? `/admin/${key}` : "/admin", icon: PARTS[key].icon, isExact: true });
const PART_KEYS = Object.keys(PARTS) as Part[];
const SOON_DAYS = 5;
const SHOW = { all: "All", trial: "Trial", paid: "Paid", over: "Ended", blocked: "Blocked" } as const;
type Show = keyof typeof SHOW;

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

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const lastHere = ({ lastSeenAt }: Artist) =>
  lastSeenAt ? `Last here ${timeAgo(lastSeenAt).replace("Just", "just")}` : "Not logged in now";

/* For the owner of the site. */
export default function Admin() {
  useThemeColors();
  const [page, setAnyPage] = useState<AdminPage>();
  const setPage = useCallback((next?: AdminPage) => {
    if (next) applySite(next.site); // So this browser shows it too
    setAnyPage(next);
  }, []);
  const [isLoggedOut, setIsLoggedOut] = useState(false);
  const wanted = useParams()["*"] ?? "";
  const part = PART_KEYS.find((key) => key === wanted) ?? "";
  const navigate = useNavigate();
  const scope = useReveal<HTMLDivElement>(`admin-${part}-${Boolean(page)}`);
  const [show, setShow] = useState<Show>("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [faces, setFaces] = useState<Faces>(new Map());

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
    // Only for looks, so the panel also works without them.
    api<{ artists: Parameters<typeof facesOf>[0] }>("/artists").then((data) => setFaces(facesOf(data.artists))).catch(() => {});
  }, [fail, setPage]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    document.title = `${part ? PARTS[part].name : "Admin"} | Ink Convention`;
    window.scrollTo(0, 0);
  }, [part]);

  async function logOut() {
    await api("/admin/logout", { method: "POST" }).catch(() => {});
    setPage(undefined);
    setIsLoggedOut(true);
  }

  const send: Send = useCallback(async (path, body, method = "POST") => {
    try {
      setPage(await api<AdminPage>(`/admin/${path}`, { method, body }));
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) setIsLoggedOut(true);
      throw failure;
    }
  }, [setPage]);

  async function change(path: string, body?: object, method = "POST") {
    setBusy(path);
    setError("");
    try {
      setPage(await api<AdminPage>(`/admin/${path}`, { method, body }));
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
    .filter((artist) => !artist.isBlocked && !artist.isAutomatic && artist.until && artist.state !== "over" && daysLeft({ until: artist.until }) <= SOON_DAYS)
    .sort((one, other) => Date.parse(one.until!) - Date.parse(other.until!));
  const requests = artists.reduce((sum, artist) => sum + artist.enquiries, 0);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  return (
    <Shell
      className="admin"
      label="Admin"
      name="Admin"
      home="/admin"
      bar={["Overview", "Artists", "Payments", "Reviews"]}
      detail="The owner of the site"
      account={[{ name: "Payment keys", to: "/admin/payments", icon: KeyRound }, { name: "Your login and keys", to: "/admin/setup", icon: Settings2 }]}
      onLogOut={() => void logOut()}
      groups={[
        { items: [menuItem("")] },
        { name: "People", items: [menuItem("artists"), menuItem("reviews")] },
        { name: "Money", items: [menuItem("payments")] },
        { name: "Website", items: [menuItem("website"), menuItem("themes"), menuItem("setup"), { name: "Open the website", to: "/", icon: Globe, isOutside: true }] },
      ]}
    >
      <div className="admin" ref={scope}>
        <header className="admin-head">
          <h1>{part ? PARTS[part].name : greeting}</h1>
          <p>{part ? PARTS[part].about : today}</p>
        </header>
        <Notice>{error}</Notice>

        {part === "" && (
          <div className="dash">
            <Highlight page={page} />
            <SetupCard setup={setup} />
            <div className="tiles" data-reveal>
              <Tile icon={Users} tone="peach" value={count("all")} label={count("all") === 1 ? "artist" : "artists"} onClick={() => open("all")} />
              <Tile icon={Hourglass} tone="sand" value={count("trial")} label="on trial" onClick={() => open("trial")} />
              <Tile icon={BadgeCheck} tone="mint" value={count("paid")} label="paying" onClick={() => open("paid")} />
              <Tile icon={Inbox} tone="blue" value={requests} label="tattoo requests" onClick={() => open("all")} />
            </div>
            <PlanSplit page={page} onOpen={open} />
            <Steps artists={artists} />

            <section className="card" data-reveal>
              <header><h2>Newest artists</h2><button type="button" className="link" onClick={() => open("all")}>See all</button></header>
              <ul className="people">
                {artists.slice(0, 5).map((artist) => (
                  <li key={artist.id}>
                    <Face name={artist.name} src={faces.get(artist.slug)} />
                    <span><Link to={`/book/${artist.slug}`} target="_blank">{artist.name}</Link><small>{artist.city}, joined {dateOf(artist.createdAt)}</small></span>
                    <StateBadge artist={artist} />
                  </li>
                ))}
              </ul>
              {!artists.length && <Nothing icon={Users}>Nobody has signed up yet.</Nothing>}
            </section>

            <section className="card" data-reveal>
              <header><h2>Ending soon</h2></header>
              <ul className="people">
                {ending.slice(0, 5).map((artist) => (
                  <li key={artist.id}>
                    <Face name={artist.name} src={faces.get(artist.slug)} />
                    <span><strong>{artist.name}</strong><small>{artist.state === "paid" ? "Plan" : "Free trial"} until {dateOf(artist.until!)}{artist.remindedAt && `, alert sent ${dateOf(artist.remindedAt)}`}</small></span>
                    <WhatsApp
                      kind="light"
                      phone={artist.phone}
                      text={`Hi ${artist.name}, your ${artist.state === "paid" ? "Ink Convention plan" : "free trial of Ink Convention"} ends on ${dateOf(artist.until!)}. You can continue for ${rupees(page.prices.month)} a month under Billing: ${window.location.origin}/billing`}
                      label="Remind"
                    />
                  </li>
                ))}
              </ul>
              {!ending.length && <Nothing icon={CalendarCheck}>No trial or plan ends in the next {SOON_DAYS} days.</Nothing>}
            </section>

            <section className="card" data-reveal>
              <header><h2>Latest payments</h2><Link to="/admin/payments">See all</Link></header>
              <ul className="people">
                {payments.slice(0, 5).map((payment) => (
                  <li key={payment.id}>
                    <Face name={payment.studioName} />
                    <span><strong>{payment.studioName}</strong><small>{dateOf(payment.paidAt)}</small></span>
                    <strong>{rupees(payment.amountPaise)}</strong>
                  </li>
                ))}
              </ul>
              {!payments.length && <Nothing icon={IndianRupee}>The first payment will appear here.</Nothing>}
            </section>
          </div>
        )}

        {part === "artists" && (
          <>
            <label className="admin-search">
              <Search size={20} aria-hidden="true" />
              <input className="input" type="search" aria-label="Search artists" placeholder="Name, city or number" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <div className="filters" role="group" aria-label="Show">
              <Glide at={show} />
              {(Object.keys(SHOW) as Show[]).map((key) => (
                <button key={key} type="button" aria-pressed={show === key} onClick={() => setShow(key)}>{SHOW[key]} <span>{count(key)}</span></button>
              ))}
            </div>
            <ul className="artist-rows">
              {shown!.map((artist) => (
                <li className="card" key={artist.id}>
                  <div className="artist-name">
                    <Face name={artist.name} src={faces.get(artist.slug)} />
                    <div>
                      <Link to={`/book/${artist.slug}`} target="_blank">{artist.name}</Link>
                      <p>{artist.city} · <a href={`tel:+${artist.phone}`}>+{artist.phone}</a></p>
                    </div>
                  </div>
                  <div className="plan-cell"><StateBadge artist={artist} /><TimeLeft artist={artist} /></div>
                  <div>
                    <strong>{plural(artist.enquiries, "request")}, {plural(artist.photos, "photo")}</strong>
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
                    <Button kind="light" onClick={() => setEditing(editing === artist.id ? "" : artist.id)}>{editing === artist.id ? "Close" : "Edit"}</Button>
                  </div>
                  {editing === artist.id && <ArtistEdit artist={artist} send={send} onDeleted={() => setEditing("")} />}
                </li>
              ))}
            </ul>
            {!shown!.length && <section className="card"><Nothing icon={Users}>No artists here.</Nothing></section>}
          </>
        )}

        {part === "payments" && (
          <>
            <div className="money" data-reveal>
              <p><span>This month</span><strong>{rupees(page.monthPaise)}</strong></p>
              <p><span>In total</span><strong>{rupees(page.totalPaise)}</strong></p>
            </div>
            <Prices page={page} send={send} />
            <PayKeys page={page} busy={busy === "keys"} onSave={(keys) => void (keys ? change("keys", keys) : change("keys", undefined, "DELETE"))} />
            <PlanSplit page={page} onOpen={open} />
            <section className="card" data-reveal>
              <header><h2>All payments</h2></header>
              <ul className="people">
                {payments.map((payment) => (
                  <li key={payment.id}>
                    <Face name={payment.studioName} />
                    <span><strong>{payment.studioName}</strong><small>{dateOf(payment.paidAt)}, {payment.plan === "year" ? "yearly" : "monthly"}, {payment.paymentId}</small></span>
                    <span className="paid-right"><strong>{rupees(payment.amountPaise)}</strong><a href={`/api/admin/receipts/${payment.id}`} download title={payment.receipt ?? ""}>Receipt</a></span>
                  </li>
                ))}
              </ul>
              {payments.length
                ? <p className="card-note">To give money back, open the payment in your Razorpay dashboard.</p>
                : <Nothing icon={IndianRupee}>No payments yet. The first one will appear here.</Nothing>}
            </section>
          </>
        )}

        {part === "reviews" && (
          <>
            <ul className="review-cards">
              {reviews.map((review) => (
                <li className={`card ${review.isHidden ? "is-hidden" : ""}`} key={review.studioId + review.enquiryId} data-reveal>
                  <header>
                    <Face name={review.name} />
                    <span><strong>{review.name}</strong><small>about {review.studioName}, {dateOf(review.createdAt)}</small></span>
                  </header>
                  <Stars value={review.stars} />
                  {review.text && <p>{review.text}</p>}
                  <Button kind="light" busy={busy === `reviews/${review.studioId}/${review.enquiryId}`} onClick={() => void change(`reviews/${review.studioId}/${review.enquiryId}`, { isHidden: !review.isHidden })}>
                    {review.isHidden ? "Show again" : "Hide"}
                  </Button>
                </li>
              ))}
            </ul>
            {!reviews.length && <section className="card"><Nothing icon={Star}>No reviews yet. Clients can write one after their tattoo is done.</Nothing></section>}
          </>
        )}

        {["website", "themes", "setup"].includes(part) && !page.canChange && (
          <Notice>First run npm run db:setup on your computer. It adds the table where your changes are kept.</Notice>
        )}
        {part === "website" && <Website page={page} send={send} />}
        {part === "themes" && <Themes page={page} send={send} />}
        {part === "setup" && <><Setup setup={setup} /><Connections page={page} send={send} /></>}
      </div>
    </Shell>
  );
}
