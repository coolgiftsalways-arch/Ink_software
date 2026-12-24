import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { Copy, ExternalLink, Monitor, Smartphone } from "lucide-react";

import { api, timeAgo, type Studio } from "../api.ts";
import { useStudio } from "../App.tsx";
import { Button, Field, Loading, Notice, useReveal } from "../ui.tsx";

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

export default function Settings() {
  const scope = useReveal<HTMLDivElement>("settings");
  useEffect(() => {
    document.title = "Settings | Ink Studio";
  }, []);

  return (
    <div className="settings" ref={scope}>
      <h1>Settings</h1>
      <section className="card phone-only" data-reveal>
        <h2>Automations and stats</h2>
        <p>Choose which WhatsApp messages Ink Studio sends for you, or see your numbers.</p>
        <div className="actions">
          <Link className="button button--light" to="/automations">Open automations</Link>
          <Link className="button button--light" to="/stats">Open stats</Link>
        </div>
      </section>
      <section className="card" data-reveal>
        <h2>Your studio</h2>
        <StudioForm />
      </section>
      <section className="card" data-reveal>
        <h2>Deposit by UPI</h2>
        <DepositForm />
      </section>
      <section className="card" data-reveal>
        <h2>Where you’re logged in</h2>
        <Devices />
      </section>
    </div>
  );
}
