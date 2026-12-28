/* The pieces of the admin panel. */
import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowUpRight, Check, CreditCard, Database, Images, Link as LinkIcon, MessageCircle, ShieldCheck, Sparkles, type LucideIcon } from "lucide-react";

import { dateOf, rupees, timeAgo } from "../api.ts";
import { photoUrl } from "../photo.ts";
import { Button, Field } from "../ui.tsx";
import { daysLeft } from "./Plan.tsx";

export interface Artist {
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
export interface AdminPage {
  artists: Artist[];
  payments: { id: string; studioName: string; paymentId: string | null; amountPaise: number; paidAt: string }[];
  totalPaise: number;
  monthPaise: number;
  reviews: { studioId: string; enquiryId: string; studioName: string; name: string; stars: number; text: string; isHidden: boolean; createdAt: string }[];
  claims: { studioId: string; studioName: string; reference: string | null; createdAt: string }[];
  payLink: string; // Empty: none
  pricePaise: number;
  setup: {
    payments: "off" | "test" | "on" | "link";
    otp: boolean;
    whatsapp: boolean;
    ai: boolean;
    photos: "off" | "wrong_folder" | "waiting" | "on";
    databaseMb: number;
  };
}

const DAY_MS = 86_400_000;
const TRIAL_DAYS = 15;
const MONTH_DAYS = 31;

export type Faces = Map<string, string>; // The slug of an artist, and the address of a photo

/* Their photo, or their first letter on a colour that always stays theirs. */
export function Face({ name, src }: { name: string; src?: string }) {
  const tone = [...name].reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % 4;
  return src ? <img className="avatar" src={src} alt="" width="46" height="46" loading="lazy" /> : (
    <i className={`avatar avatar--${tone}`} aria-hidden="true">{[...name.trim()][0]?.toUpperCase()}</i>
  );
}

const stateOf = (artist: Artist) =>
  artist.isBlocked ? { name: "Blocked", look: "badge--blocked" }
  : artist.state === "paid" ? { name: "Paid", look: "badge--booked" }
  : artist.state === "trial" ? { name: "Trial", look: "badge--new" }
  : { name: "Ended", look: "" };

export function StateBadge({ artist }: { artist: Artist }) {
  const { name, look } = stateOf(artist);
  return <span className={`badge ${look}`}>{name}</span>;
}

/* How much of the trial or the paid month is left. */
export function TimeLeft({ artist: { until, state } }: { artist: Artist }) {
  if (!until) return <p>Not started</p>;
  if (state === "over") return <p>Ended {dateOf(until)}</p>;
  const days = daysLeft({ until });
  const share = Math.min(1, days / (state === "paid" ? MONTH_DAYS : TRIAL_DAYS));
  return (
    <div className="time-left" title={`Until ${dateOf(until)}`}>
      <i className={days <= 5 ? "is-short" : ""}><b style={{ width: `${share * 100}%` }} /></i>
      <p>{days} {days === 1 ? "day" : "days"} left, until {dateOf(until)}</p>
    </div>
  );
}

export function Tile({ icon: Icon, tone, value, label, onClick }: {
  icon: LucideIcon;
  tone: "peach" | "mint" | "blue" | "sand";
  value: number;
  label: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="tile" onClick={onClick}>
      <i className={`chip chip--${tone}`} aria-hidden="true"><Icon size={21} /></i>
      <span><strong>{value.toLocaleString("en-IN")}</strong>{label}</span>
      <ArrowUpRight className="tile-go" size={19} aria-hidden="true" />
    </button>
  );
}

export function Nothing({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="nothing">
      <i aria-hidden="true"><Icon size={24} /></i>
      <p>{children}</p>
    </div>
  );
}

const WEEKS = 8;
const shortDay = (time: number) =>
  new Date(time).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });

/* New artists in each of the last 8 weeks. The last one ends today. */
function Joined({ artists }: { artists: Artist[] }) {
  const now = Date.now();
  const weeks = Array.from({ length: WEEKS }, (_, index) => {
    const end = now - (WEEKS - 1 - index) * 7 * DAY_MS;
    const start = end - 7 * DAY_MS;
    const count = artists.filter(({ createdAt }) => Date.parse(createdAt) > start && Date.parse(createdAt) <= end).length;
    return { count, days: `${shortDay(start + DAY_MS)} to ${shortDay(end)}` };
  });
  const most = Math.max(1, ...weeks.map((week) => week.count));
  return (
    <figure className="joined">
      <figcaption>New artists each week</figcaption>
      <ol>
        {weeks.map(({ count, days }, index) => (
          <li key={days} tabIndex={0} aria-label={`${days}: ${count} new`}>
            <span className="joined-tip" aria-hidden="true"><strong>{count} new</strong>{days}</span>
            <i className={count ? "" : "is-zero"} style={{ height: `${(count / most) * 100}%`, "--at": index } as CSSProperties} />
          </li>
        ))}
      </ol>
      <p aria-hidden="true"><span>8 weeks ago</span><span>This week</span></p>
    </figure>
  );
}

/* The dark card at the top: the money, and how the site is growing. */
export function Highlight({ page }: { page: AdminPage }) {
  const paying = page.artists.filter((artist) => artist.state === "paid" && !artist.isBlocked).length;
  return (
    <section className="highlight" data-reveal>
      <div className="highlight-money">
        <p>Earned this month</p>
        <strong>{rupees(page.monthPaise)}</strong>
        <p>{rupees(page.totalPaise)} in total</p>
        <span>{paying} paying × {rupees(page.pricePaise)} = <b>{rupees(paying * page.pricePaise)}</b> a month</span>
      </div>
      <Joined artists={page.artists} />
    </section>
  );
}

const PLANS = { paid: "Paid", trial: "Free trial", over: "Ended", blocked: "Blocked" } as const;
type PlanKey = keyof typeof PLANS;

/* How the artists are spread over the plans. */
export function PlanSplit({ page, onOpen }: { page: AdminPage; onOpen: (plan: PlanKey) => void }) {
  const all = page.artists.length;
  const plans = (Object.keys(PLANS) as PlanKey[]).map((key) => ({
    key,
    count: page.artists.filter((artist) => (artist.isBlocked ? "blocked" : artist.state) === key).length,
  }));
  return (
    <section className="card plans" data-reveal>
      <header><h2>Plans</h2><small>{rupees(page.pricePaise)} a month, after {TRIAL_DAYS} free days</small></header>
      <div className="plans-bar" aria-hidden="true">
        {plans.map(({ key, count }) => count > 0 && <i key={key} className={`plan-${key}`} style={{ flexGrow: count }} />)}
      </div>
      <ul>
        {plans.map(({ key, count }) => (
          <li key={key}>
            <button type="button" onClick={() => onOpen(key)}>
              <i className={`plan-${key}`} aria-hidden="true" />
              <span>{PLANS[key]}</span>
              <strong>{count}</strong>
              <small>{all ? Math.round((count / all) * 100) : 0}%</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* Where the owner puts the Razorpay link that artists pay through. */
export function PayLink({ page: { payLink, setup: { payments }, pricePaise }, busy, onSave }: {
  page: AdminPage;
  busy: boolean;
  onSave: (link: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const price = rupees(pricePaise);
  // After saving, the field closes again.
  useEffect(() => setIsOpen(false), [payLink]);
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave(String(new FormData(event.currentTarget).get("link")));
  };
  return (
    <section className="card pay-link" data-reveal>
      <header>
        <i className={`chip chip--${payLink ? "mint" : "sand"}`} aria-hidden="true"><LinkIcon size={21} /></i>
        <div>
          <h2>Your Razorpay link</h2>
          <p>
            {payLink ? `Artists pay ${price} a month through this link.`
              : payments === "off" ? `Artists can’t pay yet, so everything is free. Add your link, and they get a “Pay ${price}” button.`
              : `Artists now pay in Razorpay’s own window${payments === "test" ? ", in test mode" : ""}. A link replaces that.`}
          </p>
        </div>
        <span className={`badge ${payLink ? "badge--booked" : ""}`}>{payLink ? "On" : "Not added"}</span>
      </header>
      {payLink && !isOpen ? (
        <div className="pay-link-now">
          <a href={payLink} target="_blank" rel="noreferrer">{payLink.replace("https://", "")}</a>
          <div className="actions">
            <Button kind="light" onClick={() => setIsOpen(true)}>Change</Button>
            <Button
              kind="light"
              busy={busy}
              onClick={() => window.confirm(`Remove the link? ${payments === "link" ? "Artists can’t pay through it any more." : ""}`) && onSave("")}
            >
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={save}>
          <Field label="Link" name="link" inputMode="url" placeholder="razorpay.me/@yourname" defaultValue={payLink} required autoComplete="off" />
          <Button type="submit" busy={busy}>Save link</Button>
          {isOpen && <Button kind="light" onClick={() => setIsOpen(false)}>Cancel</Button>}
        </form>
      )}
      <p className="card-note">
        Use a Razorpay.me link or a Payment Page of {price}, because many artists can pay through the same one.
        A normal “Payment Link” closes after the first payment.
      </p>
    </section>
  );
}

/* Artists who say they paid through the link. */
export function Claims({ page: { claims, artists, pricePaise }, faces, busy, onAnswer }: {
  page: AdminPage;
  faces: Faces;
  busy: string;
  onAnswer: (studioId: string, isPaid: boolean) => void;
}) {
  const artistOf = new Map(artists.map((artist) => [artist.id, artist]));
  if (!claims.length) return null;
  return (
    <section className="card claims" data-reveal>
      <header><h2>Check these payments</h2><span className="badge badge--new">{claims.length}</span></header>
      <p className="card-note">They say they paid {rupees(pricePaise)}. Look in your Razorpay account, then answer here.</p>
      <ul className="people">
        {claims.map((claim) => (
          <li key={claim.studioId}>
            <Face name={claim.studioName} src={faces.get(artistOf.get(claim.studioId)?.slug ?? "")} />
            <span>
              <strong>{claim.studioName}</strong>
              <small>+{artistOf.get(claim.studioId)?.phone}, {timeAgo(claim.createdAt).replace("Just", "just")}</small>
              <small>{claim.reference ? `Payment ID: ${claim.reference}` : "No payment ID given"}</small>
            </span>
            <div className="actions">
              <Button
                busy={busy === `claims/${claim.studioId}`}
                onClick={() => window.confirm(`Did ${rupees(pricePaise)} from ${claim.studioName} arrive? They get one more month.`) && onAnswer(claim.studioId, true)}
              >
                Received
              </Button>
              <Button
                kind="light"
                busy={busy === `claims/${claim.studioId}`}
                onClick={() => window.confirm(`Not received from ${claim.studioName}? They can send it again.`) && onAnswer(claim.studioId, false)}
              >
                Not received
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Setup ---------- */

interface SetupItem {
  name: string;
  icon: LucideIcon;
  isReady: boolean;
  text: string;
}

const PAYMENTS = {
  off: "Everything is free for everybody. Add your Razorpay link under Payments.",
  test: "Razorpay’s test mode. No real money moves.",
  on: "Artists pay with real money.",
  link: "Artists pay through your Razorpay link. You confirm each payment.",
};
const PHOTOS = {
  off: "Photos fill up the database. Add PHOTO_FOLDER to use the host’s storage.",
  wrong_folder: "PHOTO_FOLDER is inside the app’s own folder, which updates can empty. Use ~/ink-photos.",
  waiting: "The folder works. Photos move there after the next update of the site, when it’s sure that updates don’t empty it.",
  on: "Photos are kept in the host’s storage.",
};

export const setupItems = ({ payments, photos, otp, whatsapp, ai }: AdminPage["setup"]): SetupItem[] => [
  { name: "Sign-up by OTP", icon: ShieldCheck, isReady: otp, text: otp ? "New artists can sign up." : "Nobody can sign up. Add the three MSG91 settings." },
  { name: "Payments", icon: CreditCard, isReady: payments === "on" || payments === "link", text: PAYMENTS[payments] },
  { name: "Photo storage", icon: Images, isReady: photos === "on", text: PHOTOS[photos] },
  { name: "WhatsApp messages", icon: MessageCircle, isReady: whatsapp, text: whatsapp ? "Interakt sends them by itself." : "Nothing is sent by itself. Add the Interakt settings." },
  { name: "AI assistant", icon: Sparkles, isReady: ai, text: ai ? "Claude answers clients." : "It only gives fixed answers. Add ANTHROPIC_API_KEY." },
];

function Ring({ done, all }: { done: number; all: number }) {
  return (
    <div className="ring">
      <svg viewBox="0 0 80 80" aria-hidden="true">
        <circle cx="40" cy="40" r="34" />
        <circle cx="40" cy="40" r="34" pathLength="100" strokeDasharray={`${(done / all) * 100} 100`} className={done ? "" : "is-empty"} />
      </svg>
      <p><strong>{done}</strong>of {all}</p>
    </div>
  );
}

export function SetupCard({ setup }: { setup: AdminPage["setup"] }) {
  const items = setupItems(setup);
  const done = items.filter((item) => item.isReady).length;
  return (
    <section className="card setup-card" data-reveal>
      <header>
        <Ring done={done} all={items.length} />
        <div>
          <h2>{done === items.length ? "Everything is ready" : "Getting ready"}</h2>
          <Link to="/admin/setup">Open setup</Link>
        </div>
      </header>
      <ul>
        {items.map(({ name, isReady }) => (
          <li key={name} className={isReady ? "is-ready" : ""}>
            <i aria-hidden="true">{isReady && <Check size={14} strokeWidth={3} />}</i>{name}<small>{isReady ? "Ready" : "To do"}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FREE_MB = 500;

export function Setup({ setup }: { setup: AdminPage["setup"] }) {
  return (
    <div className="setup-grid">
      {setupItems(setup).map(({ name, icon: Icon, isReady, text }) => (
        <section className="card" key={name} data-reveal>
          <header>
            <i className={`chip chip--${isReady ? "mint" : "sand"}`} aria-hidden="true"><Icon size={21} /></i>
            <span className={`badge ${isReady ? "badge--booked" : ""}`}>{isReady ? "Ready" : "To do"}</span>
          </header>
          <h2>{name}</h2>
          <p>{text}</p>
        </section>
      ))}
      <section className="card" data-reveal>
        <header>
          <i className="chip chip--blue" aria-hidden="true"><Database size={21} /></i>
          <strong>{setup.databaseMb} MB</strong>
        </header>
        <h2>Database</h2>
        <div className="time-left">
          <i className={setup.databaseMb > FREE_MB * 0.8 ? "is-short" : ""}><b style={{ width: `${Math.min(100, (setup.databaseMb / FREE_MB) * 100)}%` }} /></i>
        </div>
        <p>Supabase’s free plan holds {FREE_MB} MB.</p>
      </section>
    </div>
  );
}

/* The photos that artists show on their own page. */
export const facesOf = (artists: { slug: string; coverId: string; profilePhotoId: string | null }[]): Faces =>
  new Map(artists.map(({ slug, coverId, profilePhotoId }) => [slug, photoUrl(slug, profilePhotoId ?? coverId)]));
