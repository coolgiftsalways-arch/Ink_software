import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router";
import { Copy, ExternalLink } from "lucide-react";

import { api, ApiError, type Studio } from "../api.ts";
import { useStudio } from "../Dashboard.tsx";
import { alertState, turnOffAlerts, turnOnAlerts, type AlertState } from "../alerts.ts";
import { Button, Field, Loading, Notice, useReveal } from "../ui.tsx";
import { AccountRows, DeleteAccount, Devices, PasswordForm } from "./Account.tsx";

/* The booking link at the top of the menu. */
export function CopyLink({ slug }: { slug: string }) {
  const [status, setStatus] = useState("Tap to copy it");
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/book/${slug}`);
      setStatus("Copied. Now paste it anywhere");
    } catch {
      setStatus("Open your page and copy it there");
    }
  }
  return (
    <button type="button" className="side-card" onClick={() => void copy()}>
      <Copy size={19} aria-hidden="true" />
      <span><strong>Your booking link</strong><small role="status">{status}</small></span>
    </button>
  );
}

export function ShareLink({ slug }: { slug: string }) {
  const [place, setPlace] = useState("");
  const url = `${window.location.origin}/book/${slug}${place && `?from=${place}`}`;
  const [status, setStatus] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Link copied");
    } catch {
      setStatus("Press and hold the link to copy it.");
    }
  }

  return (
    <div className="share">
      <div className="share-for" role="group" aria-label="Where will you put it?">
        <span>For</span>
        {[["", "Anywhere"], ["instagram", "Instagram"], ["whatsapp", "WhatsApp"], ["google", "Google"]].map(([value, name]) => (
          <button key={value} type="button" aria-pressed={place === value} onClick={() => { setPlace(value!); setStatus(""); }}>{name}</button>
        ))}
      </div>
      <p>{url.replace(/^https?:\/\//, "")}</p>
      <div className="actions">
        <Button onClick={copy}><Copy size={17} aria-hidden="true" /> Copy link</Button>
        <a className="button button--light" href={url} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={17} aria-hidden="true" /> Open
        </a>
      </div>
      <small role="status">{status}</small>
      <small className="share-why">With its own link for each app, Stats shows where your clients come from.</small>
    </div>
  );
}

function DepositForm() {
  const { studio, setStudio } = useStudio();
  const [upiId, setUpiId] = useState(studio.upiId);
  const [amount, setAmount] = useState(studio.depositPaise ? String(studio.depositPaise / 100) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const data = await api<{ studio: Studio }>("/studio/deposit", {
        method: "PUT",
        body: { upiId, amount: amount ? Number(amount) : null },
      });
      setStudio(data.studio);
      setSaved(true);
    } catch (saveError) {
      setError((saveError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={save}>
      <p>Clients pay straight into your UPI account. Ink Convention never touches the money and takes no fee.</p>
      <Field label="Your UPI ID" hint="Copy it from your UPI app, and check every letter. Empty means no deposits." placeholder="name@okaxis" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={140} value={upiId} onChange={(event) => setUpiId(event.target.value)} />
      <Field label="Deposit in ₹ (optional)" hint="Asked by itself when a client approves your design. Empty: you ask in the Design Room." type="number" inputMode="numeric" min={1} max={100000} step={1} value={amount} onChange={(event) => setAmount(event.target.value)} />
      <Notice>{error}</Notice>
      <Notice good>{saved && "Saved"}</Notice>
      <Button type="submit" busy={busy}>Save deposit</Button>
    </form>
  );
}

const ALERT_TEXTS: Record<AlertState, string> = {
  on: "This device tells you about new requests, messages, signed forms and reviews.",
  off: "Get a message on this device when a client writes, also when Ink Convention is closed.",
  denied: "Your browser blocks alerts from this site. Allow notifications for it in the browser’s settings, then come back.",
  unsupported: "This browser can’t show alerts. Try Chrome or Edge.",
  needs_home_screen: "On an iPhone: tap Share, then “Add to Home Screen”. Open Ink Convention from there and come back to this page.",
};

function Alerts() {
  const [state, setState] = useState<AlertState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    alertState().then(setState).catch((loadError: Error) => setError(loadError.message));
  }, []);
  async function run(action: () => Promise<AlertState>) {
    setBusy(true);
    setError("");
    try {
      setState(await action());
    } catch (failure) {
      console.error(failure);
      setError(failure instanceof ApiError ? failure.message : "Alerts could not be turned on here. Try another browser.");
    } finally {
      setBusy(false);
    }
  }
  if (!state) return error ? <Notice>{error}</Notice> : <Loading />;
  return (
    <>
      <p>{ALERT_TEXTS[state]}</p>
      <Notice>{error}</Notice>
      {state === "off" && <Button busy={busy} onClick={() => run(turnOnAlerts)}>Turn on alerts</Button>}
      {state === "on" && (
        <div className="actions">
          <Button kind="light" busy={busy} onClick={() => run(async () => { await api("/alerts/test", { method: "POST" }); return "on"; })}>Send a test</Button>
          <Button kind="light" busy={busy} onClick={() => run(turnOffAlerts)}>Turn off</Button>
        </div>
      )}
    </>
  );
}

interface Texts {
  consent: string;
  aftercare: string;
}

function TextsForm() {
  const [texts, setTexts] = useState<Texts>();
  const [standard, setStandard] = useState<Texts>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const show = (data: { texts: Texts; standard: Texts }) => {
    setTexts(data.texts);
    setStandard(data.standard);
  };
  useEffect(() => {
    api<{ texts: Texts; standard: Texts }>("/texts").then(show).catch((loadError: Error) => setError(loadError.message));
  }, []);
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      show(await api("/texts", { method: "PUT", body: texts }));
      setSaved(true);
    } catch (saveError) {
      setError((saveError as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!texts || !standard) return error ? <Notice>{error}</Notice> : <Loading />;
  const area = (key: keyof Texts, label: string, hint: string) => (
    <>
      <Field label={label} hint={hint}>
        {(props) => <textarea {...props} rows={9} maxLength={6000} value={texts[key]} onChange={(event) => setTexts({ ...texts, [key]: event.target.value })} />}
      </Field>
      {texts[key].trim() !== standard[key] && <Button kind="light" onClick={() => setTexts({ ...texts, [key]: standard[key] })}>Use the standard text again</Button>}
    </>
  );
  return (
    <form className="form" onSubmit={save}>
      {area("consent", "Consent form", "Clients sign this in their Design Room after you book a date. The health questions are always there. It’s a general text: let a lawyer check it for your studio.")}
      {area("aftercare", "Aftercare", "Clients see this after you tap “Tattoo done”. One tip on each line.")}
      <Notice>{error}</Notice>
      <Notice good>{saved && "Saved"}</Notice>
      <Button type="submit" busy={busy}>Save texts</Button>
    </form>
  );
}

/* Whether clients find this artist on the public "Find an artist" page. */
function Listing() {
  const [isListed, setIsListed] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ isListed: boolean }>("/listing").then((data) => setIsListed(data.isListed)).catch(() => {}); // Not ready yet
  }, []);
  if (isListed === undefined) return null;
  async function change() {
    setBusy(true);
    setError("");
    try {
      setIsListed((await api<{ isListed: boolean }>("/listing", { method: "PUT", body: { isListed: !isListed } })).isListed);
    } catch (changeError) {
      setError((changeError as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card">
      <h2>Find an artist</h2>
      <p>
        {isListed
          ? "Clients can find you by city and style, as soon as your page is finished. My page shows what’s still missing."
          : "You’re not in the list. Clients only find you through your own link."}
      </p>
      <Notice>{error}</Notice>
      <div className="actions">
        <Link className="button button--light" to="/artists" target="_blank">See the page</Link>
        <Button kind="light" busy={busy} onClick={() => void change()}>{isListed ? "Take me off" : "Show me there"}</Button>
      </div>
    </section>
  );
}

/* Each part is a short page of its own, listed in the menu under Settings. */
export const settingsParts = ({ hasForms }: { hasForms: boolean }) =>
  [
    { id: "", name: "Account information", isReady: true },
    { id: "deposit", name: "Deposit by UPI", isReady: true },
    { id: "forms", name: "Consent and aftercare", isReady: hasForms },
    { id: "alerts", name: "Alerts", isReady: hasForms },
    { id: "security", name: "Security", isReady: true },
  ].filter((part) => part.isReady);

export default function Settings() {
  const { part = "" } = useParams();
  const scope = useReveal<HTMLDivElement>(`settings-${part}`);
  const studio = useStudio();
  const { hash } = useLocation();
  const parts = settingsParts(studio);
  const here = parts.find(({ id }) => id === part);
  useEffect(() => {
    document.title = `${here?.name ?? "Settings"} | Ink Convention`;
    window.scrollTo(0, 0);
  }, [here?.name]);

  // Older messages link to these.
  if (part === "plan" || (!part && hash === "#plan")) return <Navigate to="/billing" replace />;
  if (part === "devices") return <Navigate to="/settings/security" replace />;
  if (!here) return <Navigate to="/settings" replace />;
  return (
    <div className="settings" ref={scope}>
      <h1>{here.name}</h1>
      {part === "" && <><AccountRows /><Listing /><DeleteAccount /></>}
      {part === "security" && (
        <>
          <section className="card" data-reveal><h2>Change password</h2><PasswordForm /></section>
          <section className="card" data-reveal><h2>Where you are logged in</h2><Devices /></section>
        </>
      )}
      {part !== "" && part !== "security" && (
        <section className="card" data-reveal key={part}>
          {part === "deposit" && <DepositForm />}
          {part === "forms" && <TextsForm />}
          {part === "alerts" && <Alerts />}
        </section>
      )}
    </div>
  );
}
