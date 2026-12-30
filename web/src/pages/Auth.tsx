import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { ClipboardPaste, Copy, ShieldCheck } from "lucide-react";

import { PRICES, trialDays } from "../../../server/prices.ts";
import { site } from "../../../server/site.ts";
import { api, rupees } from "../api.ts";
import { resendOtp, sendOtp, startWidget, verifyOtp } from "../msg91.ts";
import { Button, Field, Logo, Notice, useReveal } from "../ui.tsx";

interface OtpSettings {
  testMode: boolean;
  email: boolean;
  sms: boolean;
  widgetId: string;
  widgetToken: string;
}

/* Runs one action at a time and shows its error. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (actionError) {
      setError((actionError as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

const onSubmit = (action: () => void) => (event: FormEvent) => {
  event.preventDefault();
  action();
};

function AuthPage({ title, children }: { title: string; children: ReactNode }) {
  const scope = useReveal<HTMLDivElement>("auth");
  return (
    <div className="auth" ref={scope}>
      <section className="auth-pitch">
        <Logo />
        <h2 data-reveal>
          Never lose a <em>tattoo enquiry</em> again.
        </h2>
        <p data-reveal>
          One link collects the idea, size, budget and date. Every request waits
          for you in one place.
        </p>
      </section>
      <main className="auth-form">
        <div data-reveal>
          <h1>{title}</h1>
          {children}
        </div>
      </main>
    </div>
  );
}

function PhoneField({ value, onChange, hint }: { value: string; onChange: (value: string) => void; hint?: string }) {
  return (
    <Field
      label="Mobile number"
      hint={hint}
      type="tel"
      autoComplete="tel"
      placeholder="98765 43210"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      required
    />
  );
}

function PasswordField({ isNew, value, onChange }: {
  isNew: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field
      label={isNew ? "Choose a password" : "Password"}
      hint={isNew ? "At least 8 characters" : undefined}
      type="password"
      autoComplete={isNew ? "new-password" : "current-password"}
      minLength={isNew ? 8 : undefined}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      required
    />
  );
}

/* A code by email or SMS. Hands over a ticket that proves it. */
interface Verified { ticket: string; hasAccount: boolean; phone: string }

/* What the button in the email brings along: #id=…&code=… */
function readLink() {
  const link = new URLSearchParams(window.location.hash.slice(1));
  const [id, code] = [link.get("id") ?? "", link.get("code") ?? ""];
  return /^[\da-f-]{36}$/.test(id) && /^\d{6}$/.test(code) ? { id, code } : undefined;
}

/* From the button in the email. The code can also be copied, for when the
   sign-up page is still open somewhere else. */
function FromEmail({ link, onVerified, onNew }: {
  link: { id: string; code: string };
  onVerified: (result: Verified) => void;
  onNew: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const { busy, error, setError, run } = useAction();
  const verify = () => run(async () => onVerified(await api("/auth/verify-email", { method: "POST", body: link })));
  const copy = () =>
    navigator.clipboard.writeText(link.code).then(() => setCopied(true), () => setError("Hold your finger on the code to copy it."));
  return (
    <form className="form" onSubmit={onSubmit(verify)}>
      <p>Your code is filled in. Tap Continue.</p>
      <p className="auth-code">{link.code}</p>
      <Notice>{error}</Notice>
      <Button type="submit" busy={busy}>Continue</Button>
      <Button kind="light" onClick={() => void copy()}><Copy size={18} aria-hidden="true" /> {copied ? "Copied" : "Copy the code"}</Button>
      <button type="button" className="link" onClick={onNew}>Ask for a new code</button>
    </form>
  );
}

function Verify({ purpose, onVerified }: {
  purpose: "signup" | "reset";
  onVerified: (result: Verified) => void;
}) {
  const [link, setLink] = useState(readLink);
  const [settings, setSettings] = useState<OtpSettings>();
  const [way, setWay] = useState<"email" | "sms">("email");
  const [isTestMail, setIsTestMail] = useState(false);
  const [isWidgetReady, setIsWidgetReady] = useState(false);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [codeId, setCodeId] = useState("");
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  const { busy, error, setError, run } = useAction();
  const isEmail = way === "email";
  const isTest = isEmail ? isTestMail : Boolean(settings?.testMode);
  const isReady = Boolean(settings) && (isEmail || isTest || isWidgetReady);

  useEffect(() => {
    api<OtpSettings>("/auth/otp-settings")
      .then((loaded) => {
        setSettings(loaded);
        if (!loaded.email) setWay("sms");
      })
      .catch((loadError: Error) => setError(loadError.message));
  }, [setError]);

  // MSG91 is only loaded when somebody wants an SMS.
  useEffect(() => {
    if (!settings || isEmail || isTest) return;
    startWidget(settings.widgetId, settings.widgetToken)
      .then(() => setIsWidgetReady(true))
      .catch((loadError: Error) => setError(loadError.message));
  }, [settings, isEmail, isTest, setError]);

  useEffect(() => {
    if (!wait) return undefined;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  // The code doesn't stay in the address bar or the history.
  useEffect(() => {
    if (link) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [link]);

  const digits = phone.replace(/\D/g, "").slice(-10);

  const requestCode = async (isAgain: boolean) => {
    if (!/^[6-9]\d{9}$/.test(digits)) {
      throw new Error("Enter a valid 10-digit mobile number.");
    }
    if (isEmail) {
      const body = purpose === "signup" ? { purpose, phone: digits, email } : { purpose, phone: digits };
      const answer = await api<{ id: string; isTest: boolean }>("/auth/email-code", { method: "POST", body });
      setCodeId(answer.id);
      setIsTestMail(answer.isTest);
    } else if (!isTest) {
      await (isAgain ? resendOtp() : sendOtp(`91${digits}`));
    }
    setSent(true);
    setOtp("");
    setWait(45);
  };
  const send = (isAgain = false) => run(() => requestCode(isAgain));

  const verify = (code: string) =>
    run(async () => {
      const result = isEmail
        ? await api<Omit<Verified, "phone">>("/auth/verify-email", { method: "POST", body: { id: codeId, code } })
        : await api<Omit<Verified, "phone">>("/auth/verify-phone", {
            method: "POST",
            body: { phone: digits, proof: isTest ? code : await verifyOtp(code) },
          });
      onVerified({ ...result, phone: digits });
    });
  // A code by email always has 6 digits. The last one also sends it.
  const type = (text: string) => {
    const code = text.replace(/\D/g, "").slice(0, 6);
    setOtp(code);
    if (isEmail && code.length === 6 && code !== otp && !busy) void verify(code);
  };
  // Not every browser lets a page read what was copied.
  const paste = () =>
    navigator.clipboard.readText().then(
      (text) => {
        // Also when the whole email was copied. Never part of a phone number.
        const code = `${text.trim().replace(/^(\d{3})\s(\d{3})$/, "$1$2")} `.match(/(?:^|\D)(\d{4,6})\D/)?.[1];
        if (code) type(code);
        else setError("Copy the code first, then tap Paste.");
      },
      () => setError("Your browser doesn’t allow this. Hold your finger on the field and choose Paste."),
    );

  const change = (next: "email" | "sms") => {
    setWay(next);
    setSent(false);
    setOtp("");
    setWait(0);
    setError("");
  };
  const otherWay = settings?.email && settings.sms && (
    <button type="button" className="link" disabled={busy} onClick={() => change(isEmail ? "sms" : "email")}>
      {isEmail ? "Send it by SMS instead" : "Send it by email instead"}
    </button>
  );

  if (link) return <FromEmail link={link} onVerified={onVerified} onNew={() => setLink(undefined)} />;
  if (!sent) {
    return (
      <form className="form" onSubmit={onSubmit(() => void send())}>
        <PhoneField value={phone} onChange={setPhone} hint={purpose === "signup" ? "You log in with this number" : undefined} />
        {isEmail && settings && purpose === "signup" && (
          <Field
            label="Email"
            hint="We send a code to it"
            type="email"
            autoComplete="email"
            placeholder="you@gmail.com"
            maxLength={200}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        )}
        {isEmail && settings && purpose === "reset" && <p>We send a code to the email of your account.</p>}
        <Notice>{error}</Notice>
        <Button type="submit" busy={busy || (!isReady && !error)} disabled={!isReady}>
          {isEmail ? "Email me the code" : "Send OTP"}
        </Button>
        {otherWay}
        {/* hCaptcha asks for this text when its box isn't shown. */}
        {!isEmail && !isTest && isWidgetReady && (
          <small className="auth-check">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>
              Protected by hCaptcha. Its <a href="https://www.hcaptcha.com/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>{" "}
              and <a href="https://www.hcaptcha.com/terms" target="_blank" rel="noreferrer">Terms</a> apply.
            </span>
          </small>
        )}
      </form>
    );
  }
  return (
    <form className="form" onSubmit={onSubmit(() => void verify(otp))}>
      <p>
        {isTest ? (
          <>Test mode: nothing is sent. The code is <strong>123456</strong>.</>
        ) : !isEmail ? (
          <>OTP sent to <strong>+91 {digits}</strong>.</>
        ) : purpose === "signup" ? (
          <>Code sent to <strong className="auth-email">{email.trim()}</strong>. Not there? Look in spam too.</>
        ) : (
          <>If <strong>+91 {digits}</strong> has an account with an email, the code is on its way there. Look in spam too.</>
        )}{" "}
        <button type="button" className="link" onClick={() => change(way)}>
          {isEmail && purpose === "signup" ? "Change number or email" : "Change number"}
        </button>
      </p>
      <Field
        label={isEmail ? "Code" : "OTP"}
        inputMode="numeric"
        autoComplete="one-time-code"
        value={otp}
        onChange={(event) => type(event.target.value)}
        autoFocus
        required
      />
      {"clipboard" in navigator && "readText" in navigator.clipboard && (
        <Button kind="light" disabled={busy} onClick={() => void paste()}><ClipboardPaste size={18} aria-hidden="true" /> Paste the code</Button>
      )}
      <Notice>{error}</Notice>
      <Button type="submit" busy={busy} disabled={otp.length < (isEmail ? 6 : 4)}>
        Verify
      </Button>
      {!isTest && (
        <button type="button" className="link" disabled={wait > 0 || busy} onClick={() => void send(true)}>
          {wait > 0 ? `Send again in ${wait}s` : "Send again"}
        </button>
      )}
      {otherWay}
    </form>
  );
}

export function Login() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();

  const login = () =>
    run(async () => {
      await api("/auth/login", { method: "POST", body: { phone, password } });
      navigate("/enquiries", { replace: true });
    });

  return (
    <AuthPage title="Log in">
      <form className="form" onSubmit={onSubmit(login)}>
        <PhoneField value={phone} onChange={setPhone} />
        <PasswordField isNew={false} value={password} onChange={setPassword} />
        <Notice>{error}</Notice>
        <Button type="submit" busy={busy}>Log in</Button>
      </form>
      <p className="auth-links">
        <Link to="/reset-password">Forgot password?</Link>
        <span>New here? <Link to="/signup">Create an account</Link></span>
      </p>
    </AuthPage>
  );
}

export function SignUp() {
  const navigate = useNavigate();
  const [verified, setVerified] = useState<Verified>();
  const ticket = verified && !verified.hasAccount ? verified.ticket : "";
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();

  const signUp = () =>
    run(async () => {
      await api("/auth/signup", {
        method: "POST",
        body: { ticket, name, city, password },
      });
      navigate("/enquiries", { replace: true });
    });

  if (!site.signUp.isOpen) {
    return (
      <AuthPage title="Not open right now">
        <p>{site.signUp.text || "New accounts aren’t open right now. Please try again later."}</p>
        <p className="auth-links"><Link to="/login">I have an account</Link></p>
      </AuthPage>
    );
  }
  if (verified?.hasAccount) {
    return (
      <AuthPage title="You already have an account">
        <p>This number or email is registered. Log in with your mobile number and password.</p>
        <p className="auth-links">
          <Link to="/login">Log in</Link>
          <Link to="/reset-password">Forgot password?</Link>
        </p>
      </AuthPage>
    );
  }
  return (
    <AuthPage title={ticket ? "Your studio" : "Create your account"}>
      <p>Free for {trialDays()} {trialDays() === 1 ? "day" : "days"}, without a card. After that, {rupees(PRICES.month)} a month or {rupees(PRICES.year)} a year.</p>
      {ticket ? (
        <form className="form" onSubmit={onSubmit(signUp)}>
          <p>You log in with <strong>+91 {verified?.phone}</strong>.</p>
          <Field
            label="Artist or studio name"
            hint="Clients see this on your booking page"
            autoComplete="organization"
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            required
          />
          <Field
            label="City"
            autoComplete="address-level2"
            maxLength={60}
            value={city}
            onChange={(event) => setCity(event.target.value)}
            required
          />
          <PasswordField isNew value={password} onChange={setPassword} />
          <Notice>{error}</Notice>
          <Button type="submit" busy={busy}>Create account</Button>
          <small>
            By creating an account you agree to the{" "}
            <a href="/terms" target="_blank" rel="noreferrer">Terms</a> and the{" "}
            <a href="/privacy-policy" target="_blank" rel="noreferrer">Privacy Policy</a>.
          </small>
        </form>
      ) : (
        <Verify purpose="signup" onVerified={setVerified} />
      )}
      <p className="auth-links">
        <span>Have an account? <Link to="/login">Log in</Link></span>
      </p>
    </AuthPage>
  );
}

export function ResetPassword() {
  const navigate = useNavigate();
  const [verified, setVerified] = useState<Verified>();
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();

  const save = () =>
    run(async () => {
      await api("/auth/reset-password", {
        method: "POST",
        body: { ticket: verified?.ticket, password },
      });
      navigate("/enquiries", { replace: true });
    });

  return (
    <AuthPage title="Reset password">
      {!verified ? (
        <Verify purpose="reset" onVerified={setVerified} />
      ) : verified.hasAccount ? (
        <form className="form" onSubmit={onSubmit(save)}>
          <PasswordField isNew value={password} onChange={setPassword} />
          <Notice>{error}</Notice>
          <Button type="submit" busy={busy}>Save and log in</Button>
        </form>
      ) : (
        <p>
          This number has no account yet. <Link to="/signup">Create an account</Link>
        </p>
      )}
      <p className="auth-links">
        <Link to="/login">Back to log in</Link>
      </p>
    </AuthPage>
  );
}
