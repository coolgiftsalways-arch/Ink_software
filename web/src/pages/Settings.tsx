import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Copy, ExternalLink, Monitor, Smartphone } from "lucide-react";

import { api, ApiError, timeAgo, type Studio } from "../api.ts";
import { useStudio } from "../App.tsx";
import { alertState, turnOffAlerts, turnOnAlerts, type AlertState } from "../alerts.ts";
import { Button, Field, Loading, Notice, useReveal } from "../ui.tsx";

import { PlanCard } from "./Plan.tsx";

interface Device {
  id: string;
  device: string;
  lastSeenAt: string;
  current: boolean;
}

export function ShareLink({ slug }: { slug: string }) {
  const url = `${window.location.origin}/book/${slug}`;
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
      <p>{url.replace(/^https?:\/\//, "")}</p>
      <div className="actions">
        <Button onClick={copy}><Copy size={17} aria-hidden="true" /> Copy link</Button>
        <a className="button button--light" href={url} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={17} aria-hidden="true" /> Open
        </a>
      </div>
      <small role="status">{status}</small>
    </div>
  );
}

function StudioForm() {
  const { studio, setStudio } = useStudio();
  const [name, setName] = useState(studio.name);
  const [city, setCity] = useState(studio.city);
  const [address, setAddress] = useState(studio.address);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const data = await api<{ studio: Studio }>("/studio", {
        method: "PATCH",
        body: { name, city, address },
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
      <Field label="Artist or studio name" hint="Your booking link stays the same" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} required />
      <Field label="City" maxLength={60} value={city} onChange={(event) => setCity(event.target.value)} required />
      <Field label="Studio address (optional)" hint="Clients get it with their booking" maxLength={160} value={address} onChange={(event) => setAddress(event.target.value)} />
      <Notice>{error}</Notice>
      <Notice good>{saved && "Saved"}</Notice>
      <Button type="submit" busy={busy}>Save</Button>
    </form>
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
      <p>Clients pay straight into your UPI account. Ink Studio never touches the money and takes no fee.</p>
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
  off: "Get a message on this device when a client writes, also when Ink Studio is closed.",
  denied: "Your browser blocks alerts from this site. Allow notifications for it in the browser’s settings, then come back.",
  unsupported: "This browser can’t show alerts. Try Chrome or Edge.",
  needs_home_screen: "On an iPhone: tap Share, then “Add to Home Screen”. Open Ink Studio from there and come back to this page.",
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

function Devices() {
  const navigate = useNavigate();
  const [devices, setDevices] = useState<Device[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () =>
    api<{ devices: Device[] }>("/auth/devices").then((data) => setDevices(data.devices));

  useEffect(() => {
    load().catch((loadError: Error) => setError(loadError.message));
  }, []);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (actionError) {
      setError((actionError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!devices && !error && <Loading />}
      <ul className="devices">
        {devices?.map((device) => {
          const Icon = /iPhone|iPad|Android/.test(device.device) ? Smartphone : Monitor;
          return (
            <li key={device.id}>
              <Icon size={20} aria-hidden="true" />
              <span>
                <strong>{device.device}</strong>
                {device.current ? "This device" : `Last used ${timeAgo(device.lastSeenAt).toLowerCase()}`}
              </span>
            </li>
          );
        })}
      </ul>
      <Notice>{error}</Notice>
      <div className="actions">
        <Button
          kind="light"
          busy={busy}
          onClick={() => run(async () => {
            await api("/auth/logout", { method: "POST" });
            navigate("/login", { replace: true });
          })}
        >
          Log out
        </Button>
        {devices && devices.length > 1 && (
          <Button
            kind="light"
            busy={busy}
            onClick={() => run(async () => {
              await api("/auth/logout-others", { method: "POST" });
              await load();
            })}
          >
            Log out other devices
          </Button>
        )}
      </div>
    </>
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
          ? "Clients can find you by city and style, as soon as your page has a photo of your work."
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

export default function Settings() {
  const scope = useReveal<HTMLDivElement>("settings");
  const { plan, hasForms, isAdmin } = useStudio();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.querySelector(hash)?.scrollIntoView();
  }, [hash]);
  useEffect(() => {
    document.title = "Settings | Ink Studio";
  }, []);

  return (
    <div className="settings" ref={scope}>
      <h1>Settings</h1>
      <section className="card phone-only" data-reveal>
        <h2>More</h2>
        <p>Your clients, their reviews, automatic messages and your numbers.</p>
        <div className="actions">
          <Link className="button button--light" to="/clients">Clients</Link>
          {hasForms && <Link className="button button--light" to="/reviews">Reviews</Link>}
          <Link className="button button--light" to="/automations">Automations</Link>
          <Link className="button button--light" to="/stats">Stats</Link>
          {isAdmin && <Link className="button button--light" to="/admin">Admin</Link>}
        </div>
      </section>
      {plan && (
        <section className="card" id="plan" data-reveal>
          <h2>Your plan</h2>
          <PlanCard />
        </section>
      )}
      {hasForms && (
        <section className="card" data-reveal>
          <h2>Alerts</h2>
          <Alerts />
        </section>
      )}
      <section className="card" data-reveal>
        <h2>Your studio</h2>
        <StudioForm />
      </section>
      <Listing />
      <section className="card" data-reveal>
        <h2>Deposit by UPI</h2>
        <DepositForm />
      </section>
      {hasForms && (
        <section className="card" data-reveal>
          <h2>Consent form and aftercare</h2>
          <TextsForm />
        </section>
      )}
      <section className="card" data-reveal>
        <h2>Where you’re logged in</h2>
        <Devices />
      </section>
    </div>
  );
}
