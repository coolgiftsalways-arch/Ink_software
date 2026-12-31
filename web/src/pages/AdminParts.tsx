/* The pieces of the admin panel. */
import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowUpRight, Check, CreditCard, Database, Images, MessageCircle, ShieldCheck, Sparkles, type LucideIcon } from "lucide-react";

import { trialDays } from "../../../server/prices.ts";
import type { Settings } from "../../../server/settings.ts";
import type { Site } from "../../../server/site.ts";
import { api, dateOf, rupees, type PlanName } from "../api.ts";
import { photoUrl } from "../photo.ts";
import { Button, Field, Notice } from "../ui.tsx";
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
  isListed: boolean; // Under "Find an artist"
  plan: PlanName | null; // What they paid last
  isAutomatic: boolean;
  remindedAt: string | null;
  enquiries: number;
  photos: number;
  lastSeenAt: string | null;
}
export interface AdminPage {
  artists: Artist[];
  payments: { id: string; studioName: string; plan: PlanName; paymentId: string; receipt: string | null; amountPaise: number; paidAt: string }[];
  totalPaise: number;
  monthPaise: number;
  reviews: { studioId: string; enquiryId: string; studioName: string; name: string; stars: number; text: string; isHidden: boolean; createdAt: string }[];
  keys: { keyId: string; isFromPanel: boolean } | null;
  prices: Record<PlanName, number>;
  site: Site;
  canChange: boolean;
  connections: ReturnType<Settings["view"]>;
  perMonthPaise: Record<PlanName, number>;
  setup: {
    payments: "off" | "test" | "on";
    otp: boolean;
    whatsapp: boolean;
    ai: boolean;
    photos: "off" | "wrong_folder" | "waiting" | "on";
    databaseMb: number;
  };
}

const DAY_MS = 86_400_000;
const PLAN_DAYS = { month: 31, year: 366 };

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
export function TimeLeft({ artist: { until, state, plan, isAutomatic } }: { artist: Artist }) {
  if (!until) return <p>Not started</p>;
  if (state === "over") return <p>Ended {dateOf(until)}</p>;
  const days = daysLeft({ until });
  const share = Math.min(1, days / (state === "paid" ? PLAN_DAYS[plan ?? "month"] : trialDays()));
  return (
    <div className="time-left" title={`Until ${dateOf(until)}`}>
      <i className={days <= 5 ? "is-short" : ""}><b style={{ width: `${share * 100}%` }} /></i>
      <p>{days} {days === 1 ? "day" : "days"} left, until {dateOf(until)}</p>
      {(state === "paid" || isAutomatic) && <p>{plan === "year" ? "Yearly" : "Monthly"}{isAutomatic && ", pays automatically"}</p>}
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
  const paying = page.artists.filter((artist) => artist.state === "paid" && !artist.isBlocked);
  // Days the owner gave away bring in nothing.
  const perMonth = paying.filter((artist) => artist.plan).reduce((sum, artist) => sum + page.perMonthPaise[artist.plan ?? "month"], 0);
  return (
    <section className="highlight" data-reveal>
      <div className="highlight-money">
        <p>Earned this month</p>
        <strong>{rupees(page.monthPaise)}</strong>
        <p>{rupees(page.totalPaise)} in total</p>
        <span>{paying.length} paying, about <b>{rupees(Math.round(perMonth / 100) * 100)}</b> a month</span>
      </div>
      <Joined artists={page.artists} />
    </section>
  );
}

/* How far artists get: from signing up to paying. */
export function Steps({ artists }: { artists: Artist[] }) {
  const all = artists.length;
  // Somebody still on trial hasn't decided yet, so they don't count.
  const decided = artists.filter((artist) => artist.plan || artist.state === "over");
  const steps = [
    { name: "Put photos on their page", count: artists.filter((artist) => artist.photos > 0).length, of: all },
    { name: "Got a first request", count: artists.filter((artist) => artist.enquiries > 0).length, of: all },
    { name: "Paid after the free trial", count: decided.filter((artist) => artist.plan).length, of: decided.length },
  ];
  return (
    <section className="card steps" data-reveal>
      <header><h2>How far artists get</h2><small>Artists still on trial don’t count for the last one</small></header>
      <ul>
        {steps.map(({ name, count, of }) => (
          <li key={name}>
            <span>{name}</span>
            <strong>{of ? `${Math.round((count / of) * 100)}%` : "–"}</strong>
            <i aria-hidden="true"><b style={{ width: `${of ? (count / of) * 100 : 0}%` }} /></i>
            <small>{of ? `${count} of ${of}` : "Nobody yet"}</small>
          </li>
        ))}
      </ul>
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
      <header><h2>Plans</h2><small>{rupees(page.prices.month)} a month or {rupees(page.prices.year)} a year, after {page.site.prices.trialDays} free days</small></header>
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

/* Where the owner puts the Razorpay keys. */
export function PayKeys({ page: { keys, setup: { payments }, prices }, busy, onSave }: {
  page: AdminPage;
  busy: boolean;
  onSave: (keys: { keyId: string; keySecret: string } | null) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [test, setTest] = useState<Record<"once" | "automatic", { isOk: boolean; reason: string }>>();
  const [testing, setTesting] = useState(false);
  const [problem, setProblem] = useState("");
  async function runTest() {
    setTesting(true);
    setProblem("");
    setTest(undefined);
    await api<NonNullable<typeof test>>("/admin/keys/test", { method: "POST" }).then(setTest, (error: Error) => setProblem(error.message));
    setTesting(false);
  }
  const price = `${rupees(prices.month)} a month or ${rupees(prices.year)} a year`;
  // After saving, the form closes again.
  useEffect(() => {
    setIsOpen(false);
    setTest(undefined);
  }, [keys]);
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    onSave({ keyId: String(values.get("keyId")), keySecret: String(values.get("keySecret")) });
  };
  return (
    <section className="card pay-keys" data-reveal>
      <header>
        <i className={`chip chip--${payments === "on" ? "mint" : "sand"}`} aria-hidden="true"><CreditCard size={21} /></i>
        <div>
          <h2>Razorpay</h2>
          <p>
            {payments === "off" ? `Artists can’t pay yet, so everything is free. Add your API keys, and they can pay ${price} with the QR scanner.`
              : payments === "test" ? "Test mode: artists see the payment window, but no real money moves. Add your live keys when you’re ready."
              : `Artists pay ${price} by QR code, UPI app or card. It’s confirmed by itself.`}
          </p>
        </div>
        <span className={`badge ${payments === "on" ? "badge--booked" : payments === "test" ? "badge--new" : ""}`}>{payments === "on" ? "On" : payments === "test" ? "Test" : "Off"}</span>
      </header>
      {keys && !isOpen ? (
        <div className="pay-keys-now">
          <p><small>Key ID</small><strong>{keys.keyId}</strong></p>
          <div className="actions">
            <Button kind="light" busy={testing} onClick={() => void runTest()}>Test payments</Button>
            <Button kind="light" onClick={() => setIsOpen(true)}>Change keys</Button>
            {keys.isFromPanel && (
              <Button kind="light" busy={busy} onClick={() => window.confirm("Remove the keys? Artists can’t pay with them any more, and all automatic payments stop.") && onSave(null)}>Remove</Button>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={save}>
          <Field label="Key ID" name="keyId" placeholder="rzp_live_…" required autoComplete="off" spellCheck={false} />
          <Field label="Key Secret" name="keySecret" type="password" required autoComplete="new-password" />
          <div className="actions">
            <Button type="submit" busy={busy}>Save keys</Button>
            {isOpen && <Button kind="light" onClick={() => setIsOpen(false)}>Cancel</Button>}
          </div>
        </form>
      )}
      <Notice>{problem}</Notice>
      {test && !isOpen && (["once", "automatic"] as const).map((kind) => (
        <Notice key={kind} good={test[kind].isOk}>
          {kind === "once" ? "Paying once" : "Automatic payment"}: {test[kind].isOk ? "Razorpay answers, and your keys work." : test[kind].reason}
        </Notice>
      ))}
      <p className="card-note">You find both in Razorpay under Account &amp; Settings, API Keys. The secret is stored encrypted and never shown again. For automatic payments, also turn on Subscriptions in Razorpay.</p>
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
  off: "Everything is free for everybody. Add your Razorpay keys under Payments.",
  test: "Razorpay’s test mode. No real money moves.",
  on: "Artists pay with real money.",
};
const PHOTOS = {
  off: "Photos fill up the database. Add PHOTO_FOLDER to use the host’s storage.",
  wrong_folder: "PHOTO_FOLDER is inside the app’s own folder, which updates can empty. Use ~/ink-photos.",
  waiting: "The folder works. Photos move there after the next update of the site, when it’s sure that updates don’t empty it.",
  on: "Photos are kept in the host’s storage.",
};

export const setupItems = ({ payments, photos, otp, whatsapp, ai }: AdminPage["setup"]): SetupItem[] => [
  { name: "Sign-up with a code", icon: ShieldCheck, isReady: otp, text: otp ? "New artists can sign up." : "Nobody can sign up. Add MAIL_USER and MAIL_PASSWORD to the host’s settings." },
  { name: "Payments", icon: CreditCard, isReady: payments === "on", text: PAYMENTS[payments] },
  { name: "Photo storage", icon: Images, isReady: photos === "on", text: PHOTOS[photos] },
  { name: "WhatsApp messages", icon: MessageCircle, isReady: whatsapp, text: whatsapp ? "Interakt sends them by itself." : "Nothing is sent by itself. Add the Interakt key below." },
  { name: "AI assistant", icon: Sparkles, isReady: ai, text: ai ? "Claude answers clients." : "It only gives fixed answers. Add the Claude key below." },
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
      {/* The others have a form of their own below. */}
      {setupItems(setup).filter(({ name }) => ["Payments", "Photo storage"].includes(name)).map(({ name, icon: Icon, isReady, text }) => (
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
