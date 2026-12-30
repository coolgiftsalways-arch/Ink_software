import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { ChevronRight, CircleUser, FolderX, Monitor, Pencil, Settings2, Smartphone, type LucideIcon } from "lucide-react";

import { api, dateOf, rupees, timeAgo, type Studio } from "../api.ts";
import { useStudio } from "../Dashboard.tsx";
import { Button, Field, Loading, Notice } from "../ui.tsx";
import { planText } from "./Plan.tsx";

/* "919876543210" as +91 98765 43210 */
export const showPhone = (phone: string) => phone.replace(/^91(\d{5})(\d{5})$/, "+91 $1 $2");

function Rows({ icon: Icon, title, about, children }: { icon: LucideIcon; title: string; about?: string; children: ReactNode }) {
  return (
    <section className="card rows" data-reveal>
      <h2><Icon size={20} aria-hidden="true" /> {title}</h2>
      {about && <p>{about}</p>}
      <ul>{children}</ul>
    </section>
  );
}

function Row({ name, value, children }: { name: string; value: string; children?: ReactNode }) {
  return (
    <li>
      <div><small>{name}</small><p>{value}</p></div>
      {children}
    </li>
  );
}

const GoTo = ({ to, label }: { to: string; label: string }) => (
  <Link className="row-button" to={to} aria-label={label}><ChevronRight size={18} aria-hidden="true" /></Link>
);

/* One line. The pencil turns it into a field. */
function EditRow({ part, name, hint, max, isOptional = false }: {
  part: "name" | "city" | "address";
  name: string;
  hint: string;
  max: number;
  isOptional?: boolean;
}) {
  const { studio, setStudio } = useStudio();
  const [value, setValue] = useState<string>(); // Only while it is being changed
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pencil = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const isOpen = value !== undefined;
  useEffect(() => {
    if (!isOpen && wasOpen.current) pencil.current?.focus();
    wasOpen.current = isOpen;
  }, [isOpen]);

  const close = () => {
    setValue(undefined);
    setError("");
  };
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { name: studioName, city, address } = studio;
      const data = await api<{ studio: Studio }>("/studio", { method: "PATCH", body: { name: studioName, city, address, [part]: value } });
      setStudio(data.studio);
      close();
    } catch (saveError) {
      setError((saveError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (isOpen) {
    return (
      <li>
        <form className="form" onSubmit={save} onKeyDown={(event) => event.key === "Escape" && close()}>
          <Field label={name} hint={hint} maxLength={max} value={value} onChange={(event) => setValue(event.target.value)} required={!isOptional} autoFocus />
          <Notice>{error}</Notice>
          <div className="actions">
            <Button type="submit" busy={busy}>Save</Button>
            <Button kind="light" disabled={busy} onClick={close}>Cancel</Button>
          </div>
        </form>
      </li>
    );
  }
  return (
    <Row name={name} value={studio[part] || "Not added yet"}>
      <button type="button" className="row-button" ref={pencil} aria-label={`Change: ${name}`} onClick={() => setValue(studio[part])}><Pencil size={16} aria-hidden="true" /></button>
    </Row>
  );
}

/* The email for a forgotten password. A new one is proven with a code. */
function EmailRow() {
  const { account, setAccount } = useStudio();
  const [step, setStep] = useState<"closed" | "email" | "code">("closed");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState({ id: "", isTest: false });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!account) return null;

  const close = () => {
    setStep("closed");
    setPassword("");
    setCode("");
    setError("");
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (step === "email") {
        setSent(await api("/auth/email", { method: "POST", body: { email, password } }));
        setStep("code");
      } else {
        const saved = await api<{ email: string }>("/auth/email/confirm", { method: "POST", body: { id: sent.id, code } });
        setAccount({ ...account!, email: saved.email });
        close();
      }
    } catch (saveError) {
      setError((saveError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (step === "closed") {
    return (
      <Row name="Email" value={account.email || "Not added yet. You need it if you forget your password"}>
        <button type="button" className="row-button" aria-label="Change: Email" onClick={() => { setEmail(account.email ?? ""); setStep("email"); }}><Pencil size={16} aria-hidden="true" /></button>
      </Row>
    );
  }
  return (
    <li>
      <form className="form" onSubmit={submit} onKeyDown={(event) => event.key === "Escape" && close()}>
        {step === "email" ? (
          <>
            <Field label="Email" hint="We send a code to it. Clients never see it" type="email" autoComplete="email" maxLength={200} value={email} onChange={(event) => setEmail(event.target.value)} required autoFocus />
            <Field label="Your password" type="password" autoComplete="current-password" maxLength={200} value={password} onChange={(event) => setPassword(event.target.value)} required />
          </>
        ) : (
          <Field key="code" label="Code" hint={sent.isTest ? "Test mode: 123456" : `Sent to ${email}. Look in spam too`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} required autoFocus />
        )}
        <Notice>{error}</Notice>
        <div className="actions">
          <Button type="submit" busy={busy}>{step === "email" ? "Email me the code" : "Save"}</Button>
          <Button kind="light" disabled={busy} onClick={close}>Cancel</Button>
        </div>
      </form>
    </li>
  );
}

export function AccountRows() {
  const { studio, account, plan } = useStudio();
  return (
    <>
      <Rows icon={CircleUser} title="Personal information" about="Clients see your name and city on your page.">
        <EditRow part="name" name="Artist or studio name" hint="Your booking link stays the same" max={80} />
        <EditRow part="city" name="City" hint="Clients can find you by city" max={60} />
        <EditRow part="address" name="Studio address" hint="Clients get it with their booking. You can leave it empty." max={160} isOptional />
        <Row name="Your booking link" value={`${window.location.host}/book/${studio.slug}`} />
      </Rows>
      <Rows icon={Settings2} title="Account settings">
        {account && <Row name="Mobile number" value={`${showPhone(account.phone)}. You log in with it`} />}
        <EmailRow />
        <Row name="Password" value="••••••••••••"><GoTo to="/settings/security" label="Change your password" /></Row>
        {plan && <Row name="Your plan" value={planText(plan)}><GoTo to="/billing" label="See your plan" /></Row>}
        <Row name="Deposit by UPI" value={!studio.upiId ? "Not set up yet" : studio.depositPaise ? `${rupees(studio.depositPaise)} to ${studio.upiId}` : studio.upiId}>
          <GoTo to="/settings/deposit" label="Change the deposit" />
        </Row>
        {account && <Row name="Member since" value={dateOf(account.since)} />}
      </Rows>
    </>
  );
}

export function DeleteAccount() {
  return (
    <section className="card rows" data-reveal>
      <h2><FolderX size={20} aria-hidden="true" /> Delete account</h2>
      <p>Everything goes: your page, your clients, your chats and your photos. It can’t be brought back, so we do it by hand after you ask.</p>
      <Link className="button button--light danger-text" to="/data-deletion" target="_blank">How to ask for it</Link>
    </section>
  );
}

export function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await api("/auth/change-password", { method: "POST", body: { current, password } });
      setCurrent("");
      setPassword("");
      setSaved(true);
    } catch (saveError) {
      setError((saveError as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="form" onSubmit={save}>
      <Field label="Password now" type="password" autoComplete="current-password" maxLength={200} value={current} onChange={(event) => setCurrent(event.target.value)} required />
      <Field label="New password" hint="At least 8 characters. Your other devices are logged out." type="password" autoComplete="new-password" minLength={8} maxLength={200} value={password} onChange={(event) => setPassword(event.target.value)} required />
      <Notice>{error}</Notice>
      <Notice good>{saved && "Your new password is saved"}</Notice>
      <div className="actions">
        <Button type="submit" busy={busy}>Save password</Button>
        <Link className="button button--light" to="/reset-password">I forgot it</Link>
      </div>
    </form>
  );
}

interface Device {
  id: string;
  device: string;
  lastSeenAt: string;
  current: boolean;
}

export function Devices() {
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
