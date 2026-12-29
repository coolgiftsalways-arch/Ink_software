/* What the owner can change in the admin panel without touching the code. */
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Bot, Contact, House, ImagePlus, KeyRound, Megaphone, MessageCircle, ShieldCheck, Tag, UserPlus, type LucideIcon } from "lucide-react";

import { rupees } from "../api.ts";
import { homePhotos } from "../cover/photos.ts";
import { PhotoError, preparePhoto } from "../photo.ts";
import { THEMES } from "../themes.ts";
import { Button, Field, Notice } from "../ui.tsx";
import type { AdminPage } from "./AdminParts.tsx";

/* Sends a change to the server. Throws when it's refused. */
export type Send = (path: string, body?: object, method?: string) => Promise<void>;
interface Props { page: AdminPage; send: Send }

const text = (form: FormData, name: string) => String(form.get(name) ?? "");

/* One card with a form. It says itself whether saving worked. */
function SettingsCard({ icon: Icon, title, about, badge, isReady = true, children, save = "Save", read, reset, send, path, method = "PUT" }: {
  icon: LucideIcon;
  title: string;
  about: string;
  badge?: string;
  isReady?: boolean;
  children: ReactNode;
  save?: string;
  read: (form: FormData) => object;
  reset?: string; // The question before going back to how it was
  send: Send;
  path: string;
  method?: string;
}) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [version, setVersion] = useState(0); // A new form shows what was saved
  async function run(kind: string, work: () => Promise<void>, message: string) {
    setBusy(kind);
    setError("");
    setDone("");
    try {
      await work();
      setDone(message);
      setVersion((now) => now + 1);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy("");
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = read(new FormData(event.currentTarget));
    void run("save", () => send(path, body, method), "Saved.");
  }
  return (
    <section className="card settings-card" data-reveal>
      <header>
        <i className={`chip chip--${isReady ? "mint" : "sand"}`} aria-hidden="true"><Icon size={21} /></i>
        <div><h2>{title}</h2><p>{about}</p></div>
        {badge && <span className={`badge ${isReady ? "badge--booked" : ""}`}>{badge}</span>}
      </header>
      <form key={version} onSubmit={submit}>
        {children}
        <Notice>{error}</Notice>
        <Notice good>{done}</Notice>
        <div className="actions">
          <Button type="submit" busy={busy === "save"}>{save}</Button>
          {reset && (
            <Button kind="light" busy={busy === "reset"} onClick={() => window.confirm(reset) && void run("reset", () => send(path, undefined, "DELETE"), "Done.")}>
              Reset
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}

function Area({ label, hint, ...rest }: { label: string; hint?: string; name: string; defaultValue: string; maxLength?: number; rows?: number; placeholder?: string }) {
  return (
    <Field label={label} hint={hint}>
      {(props) => <textarea {...props} rows={3} {...rest} />}
    </Field>
  );
}

/* ---------- Prices ---------- */

export function Prices({ page: { site: { prices } }, send }: Props) {
  return (
    <SettingsCard
      icon={Tag}
      title="Prices"
      about="They change everywhere at once: the website, Billing and the payment page."
      path="settings/prices"
      send={send}
      reset="Go back to ₹499, ₹4,990 and 15 free days?"
      read={(form) => ({ month: text(form, "month"), year: text(form, "year"), trialDays: text(form, "trialDays") })}
    >
      <div className="settings-row">
        <Field label="One month (₹)" name="month" type="number" inputMode="numeric" min={1} max={100000} required defaultValue={prices.month / 100} />
        <Field label="One year (₹)" name="year" type="number" inputMode="numeric" min={1} max={100000} required defaultValue={prices.year / 100} />
        <Field label="Free days" name="trialDays" type="number" inputMode="numeric" min={1} max={365} required defaultValue={prices.trialDays} />
      </div>
      <p className="card-note">Now: {rupees(prices.month)} a month, {rupees(prices.year)} a year. Artists who already pay automatically keep their old price. New free days are for artists who sign up from now on.</p>
    </SettingsCard>
  );
}

/* ---------- The website ---------- */

function HomePhotos({ page, send }: Props) {
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const place = useRef(1);
  async function run(number: number, work: () => Promise<void>) {
    setBusy(number);
    setError("");
    try {
      await work();
    } catch (failure) {
      setError(failure instanceof PhotoError ? `This photo ${failure.message}` : (failure as Error).message);
    } finally {
      setBusy(0);
    }
  }
  return (
    <section className="card settings-card" data-reveal>
      <header>
        <i className="chip chip--mint" aria-hidden="true"><ImagePlus size={21} /></i>
        <div><h2>Homepage photos</h2><p>The four photos that change by themselves. Tall photos look best. Only use photos you may show.</p></div>
      </header>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          const number = place.current;
          if (file) void run(number, async () => send(`photos/${number}`, { data: (await preparePhoto(file)).large }, "PUT"));
        }}
      />
      <ul className="home-photos">
        {homePhotos().map((photo, index) => {
          const number = index + 1;
          return (
            <li key={number}>
              <img src={photo} alt={`Homepage photo ${number}`} />
              <Button kind="light" busy={busy === number} onClick={() => { place.current = number; input.current?.click(); }}>Change</Button>
              {page.site.photos[number] && <button type="button" className="link" onClick={() => void run(number, () => send(`photos/${number}`, undefined, "DELETE"))}>Old photo</button>}
            </li>
          );
        })}
      </ul>
      <Notice>{error}</Notice>
    </section>
  );
}

export function Website({ page, send }: Props) {
  const { notice, home, contact, signUp } = page.site;
  return (
    <div className="settings-grid">
      <SettingsCard
        icon={Megaphone}
        title="Message at the top"
        about="A short line for news, an offer or a problem. Leave it empty to hide it."
        badge={notice.text ? "On" : "Off"}
        isReady={Boolean(notice.text)}
        path="settings/notice"
        send={send}
        read={(form) => ({ text: text(form, "text"), link: text(form, "link"), where: text(form, "where") })}
      >
        <Area label="Message" name="text" maxLength={200} defaultValue={notice.text} placeholder="New: 20 designs for your page" />
        <Field label="Link (optional)" name="link" placeholder="/signup or https://…" defaultValue={notice.link} />
        <Field label="Who sees it">
          {(props) => (
            <select {...props} name="where" defaultValue={notice.where}>
              <option value="both">Everybody</option>
              <option value="site">Visitors of the website</option>
              <option value="artists">Artists in their dashboard</option>
            </select>
          )}
        </Field>
      </SettingsCard>

      <SettingsCard
        icon={UserPlus}
        title="New artists"
        about="Close sign-up for a while. Artists who have an account can still log in."
        badge={signUp.isOpen ? "Open" : "Closed"}
        isReady={signUp.isOpen}
        path="settings/signUp"
        send={send}
        read={(form) => ({ isOpen: text(form, "isOpen") === "yes", text: text(form, "text") })}
      >
        <Field label="Sign-up">
          {(props) => (
            <select {...props} name="isOpen" defaultValue={signUp.isOpen ? "yes" : "no"}>
              <option value="yes">Open: everybody can join</option>
              <option value="no">Closed</option>
            </select>
          )}
        </Field>
        <Area label="What people read while it’s closed" name="text" maxLength={200} defaultValue={signUp.text} placeholder="We open again on Monday." />
      </SettingsCard>

      <SettingsCard
        icon={House}
        title="Homepage text"
        about="The headline and the words under the big name."
        path="settings/home"
        send={send}
        reset="Go back to the first text?"
        read={(form) => ({ headline: text(form, "headline"), words: text(form, "words"), about: text(form, "about") })}
      >
        <Field label="Headline" name="headline" maxLength={80} required defaultValue={home.headline} />
        <Field label="Line of words" name="words" hint="Put / between the words" maxLength={60} required defaultValue={home.words} />
        <Area label="Text" name="about" maxLength={300} rows={4} defaultValue={home.about} />
      </SettingsCard>

      <SettingsCard
        icon={Contact}
        title="Contact details"
        about="On the Contact page, at the bottom of the website and for Google."
        path="settings/contact"
        send={send}
        reset="Go back to the first contact details?"
        read={(form) => ({
          ...Object.fromEntries(["email", "phone", "whatsapp", "street", "city", "region", "postcode"].map((name) => [name, text(form, name)])),
          profiles: text(form, "profiles").split(/\s+/).filter(Boolean),
        })}
      >
        <div className="settings-row settings-row--two">
          <Field label="Email" name="email" type="email" required defaultValue={contact.email} />
          <Field label="Phone" name="phone" type="tel" required defaultValue={contact.phone} />
        </div>
        <Field label="WhatsApp link" name="whatsapp" type="url" required defaultValue={contact.whatsapp} />
        <Field label="Street" name="street" required maxLength={160} defaultValue={contact.street} />
        <div className="settings-row">
          <Field label="City" name="city" required maxLength={60} defaultValue={contact.city} />
          <Field label="State" name="region" required maxLength={60} defaultValue={contact.region} />
          <Field label="PIN code" name="postcode" required inputMode="numeric" defaultValue={contact.postcode} />
        </div>
        <Area label="Instagram and other pages" hint="One link on each line" name="profiles" defaultValue={contact.profiles.join("\n")} placeholder="https://www.instagram.com/…" />
      </SettingsCard>

      <HomePhotos page={page} send={send} />
    </div>
  );
}

/* ---------- Themes ---------- */

export function Themes({ page, send }: Props) {
  const { hidden } = page.site.looks;
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function toggle(id: string) {
    setBusy(id);
    setError("");
    await send("settings/looks", { hidden: hidden.includes(id) ? hidden.filter((one) => one !== id) : [...hidden, id] }, "PUT").catch((failure: Error) => setError(failure.message));
    setBusy("");
  }
  return (
    <>
      <Notice>{error}</Notice>
      <ul className="admin-looks">
        {THEMES.map((look) => {
          const isOn = !hidden.includes(look.id);
          return (
            <li className={`card ${isOn ? "" : "is-off"}`} key={look.id}>
              <img src={look.preview} alt="" loading="lazy" />
              <div>
                <strong>{String(look.no).padStart(2, "0")} {look.name}</strong>
                <button type="button" className="switch" role="switch" aria-checked={isOn} aria-label={look.name} disabled={Boolean(busy)} onClick={() => void toggle(look.id)} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="card-note">Artists who already use a theme keep it when you turn it off.</p>
    </>
  );
}

/* ---------- Keys of other services ---------- */

const TEMPLATES = {
  request_received: "Request received, to the client",
  artist_alert: "New request, to the artist",
  quote_follow_up: "Reminder of a quote",
  booking_confirmed: "Booking confirmed",
  booking_reminder: "Reminder of a booking",
  aftercare: "Aftercare",
  review_request: "Ask for a review",
  plan_reminder: "The plan ends, to the artist",
};
const MODELS = {
  "claude-haiku-5-5": "Haiku 5.5, the cheapest",
  "claude-sonnet-5-6": "Sonnet 5.6, in between",
  "claude-opus-5-6": "Opus 5.6, the smartest",
};
const secret = { type: "password", autoComplete: "off", spellCheck: false } as const;
const kept = (isThere: boolean) => (isThere ? { placeholder: "Saved. Leave empty to keep it" } : {});
const RESET = "Remove what you saved here? The host’s settings are used again, if there are any.";

export function Connections({ page: { connections: { whatsapp, ai, otp, login } }, send }: Props) {
  return (
    <div className="settings-grid">
      <SettingsCard
        icon={MessageCircle}
        title="WhatsApp messages"
        about="Interakt sends confirmations and reminders by itself."
        badge={whatsapp.isReady ? "On" : "Off"}
        isReady={whatsapp.isReady}
        path="settings/whatsapp"
        send={send}
        reset={whatsapp.isFromPanel ? RESET : undefined}
        read={(form) => ({
          apiKey: text(form, "apiKey"),
          webhookSecret: text(form, "webhookSecret"),
          templates: Object.fromEntries(Object.keys(TEMPLATES).map((name) => [name, text(form, name)])),
        })}
      >
        <Field label="Interakt API key" name="apiKey" {...secret} {...kept(whatsapp.isReady)} />
        <Field label="Webhook secret" name="webhookSecret" hint={`Webhook address for Interakt: ${whatsapp.webhook}`} {...secret} {...kept(whatsapp.hasWebhookSecret)} />
        <details>
          <summary>Names of the approved messages</summary>
          <p>Write each name exactly as in Interakt. A message without a name is not sent.</p>
          {(Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]).map((name) => (
            <Field key={name} label={TEMPLATES[name]} name={name} autoComplete="off" spellCheck={false} defaultValue={whatsapp.templates[name]} />
          ))}
        </details>
      </SettingsCard>

      <SettingsCard
        icon={Bot}
        title="AI assistant"
        about="Claude answers clients on the artists’ pages. Every answer costs a little."
        badge={ai.isReady ? "On" : "Off"}
        isReady={ai.isReady}
        path="settings/ai"
        send={send}
        save="Check and save"
        reset={ai.isFromPanel ? RESET : undefined}
        read={(form) => ({ apiKey: text(form, "apiKey"), model: text(form, "model") })}
      >
        <Field label="Claude API key" name="apiKey" hint="From platform.claude.com, under API keys" {...secret} {...kept(ai.isReady)} />
        <Field label="Model">
          {(props) => (
            <select {...props} name="model" defaultValue={ai.model}>
              {Object.entries(MODELS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              {!(ai.model in MODELS) && <option value={ai.model}>{ai.model}</option>}
            </select>
          )}
        </Field>
      </SettingsCard>

      <SettingsCard
        icon={ShieldCheck}
        title="OTP for sign-up"
        about="MSG91 sends the code to new artists. With a wrong key nobody can sign up, so try it once after a change."
        badge={otp.isReady ? "On" : "Off"}
        isReady={otp.isReady}
        path="settings/otp"
        send={send}
        reset={otp.isFromPanel ? RESET : undefined}
        read={(form) => ({ authKey: text(form, "authKey"), widgetId: text(form, "widgetId"), widgetToken: text(form, "widgetToken") })}
      >
        <Field label="Auth key" name="authKey" {...secret} {...kept(otp.isReady)} />
        <Field label="Widget ID" name="widgetId" autoComplete="off" spellCheck={false} defaultValue={otp.widgetId} />
        <Field label="Widget token" name="widgetToken" {...secret} {...kept(otp.isReady)} />
      </SettingsCard>

      <SettingsCard
        icon={KeyRound}
        title="Your admin login"
        about="Changing it logs out every other browser."
        path="login-details"
        send={send}
        read={(form) => ({ email: text(form, "email"), password: text(form, "password"), current: text(form, "current") })}
      >
        <Field label="Email" name="email" type="email" autoComplete="username" required defaultValue={login.email} />
        <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={login.minPassword} hint={`At least ${login.minPassword} characters. Leave empty to keep it`} />
        <Field label="Password you use now" name="current" type="password" autoComplete="current-password" required />
        <p className="card-note">Forgot it one day? Put a new ADMIN_PASSWORD in Hostinger. That one then counts again.</p>
      </SettingsCard>
    </div>
  );
}
