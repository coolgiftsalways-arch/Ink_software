import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { ShieldCheck } from "lucide-react";

import { PRICES, trialDays } from "../../../server/prices.ts";
import { site } from "../../../server/site.ts";
import { api, rupees } from "../api.ts";
import { resendOtp, sendOtp, startWidget, verifyOtp } from "../msg91.ts";
import { Button, Field, Logo, Notice, useReveal } from "../ui.tsx";

type OtpSettings =
  | { testMode: true }
  | { testMode: false; widgetId: string; widgetToken: string };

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

function PhoneField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field
      label="Mobile number"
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

/* Mobile number, then OTP. Hands over a ticket that proves the number. */
function VerifyPhone({ onVerified }: {
  onVerified: (result: { ticket: string; hasAccount: boolean }) => void;
}) {
  const [settings, setSettings] = useState<OtpSettings>();
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  const { busy, error, setError, run } = useAction();

  useEffect(() => {
    api<OtpSettings>("/auth/otp-settings")
      .then(async (loaded) => {
        if (!loaded.testMode) await startWidget(loaded.widgetId, loaded.widgetToken);
        setSettings(loaded);
      })
      .catch((loadError: Error) => setError(loadError.message));
  }, [setError]);

  useEffect(() => {
    if (!wait) return undefined;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const digits = phone.replace(/\D/g, "").slice(-10);

  const send = () =>
    run(async () => {
      if (!/^[6-9]\d{9}$/.test(digits)) {
        throw new Error("Enter a valid 10-digit mobile number.");
      }
      if (!settings?.testMode) await sendOtp(`91${digits}`);
      setSent(true);
      setOtp("");
      setWait(45);
    });

  const verify = () =>
    run(async () => {
      const proof = settings?.testMode ? otp : await verifyOtp(otp);
      onVerified(
        await api("/auth/verify-phone", {
          method: "POST",
          body: { phone: digits, proof },
        }),
      );
    });

  if (!sent) {
    return (
      <form className="form" onSubmit={onSubmit(send)}>
        <PhoneField value={phone} onChange={setPhone} />
        <Notice>{error}</Notice>
        <Button type="submit" busy={busy || (!settings && !error)} disabled={!settings}>
          Send OTP
        </Button>
        {/* hCaptcha asks for this text when its box isn't shown. */}
        {settings && !settings.testMode && (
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
    <form className="form" onSubmit={onSubmit(verify)}>
      <p>
        {settings?.testMode ? (
          <>Test mode: no SMS is sent. The OTP is <strong>123456</strong>.</>
        ) : (
          <>OTP sent to <strong>+91 {digits}</strong>.</>
        )}{" "}
        <button type="button" className="link" onClick={() => setSent(false)}>
          Change number
        </button>
      </p>
      <Field
        label="OTP"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={otp}
        onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))}
        autoFocus
        required
      />
      <Notice>{error}</Notice>
      <Button type="submit" busy={busy} disabled={otp.length < 4}>
        Verify
      </Button>
      {!settings?.testMode && (
        <button
          type="button"
          className="link"
          disabled={wait > 0 || busy}
          onClick={() => run(async () => { await resendOtp(); setWait(45); })}
        >
          {wait > 0 ? `Send again in ${wait}s` : "Send again"}
        </button>
      )}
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
  const [ticket, setTicket] = useState("");
  const [hasAccount, setHasAccount] = useState(false);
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
  if (hasAccount) {
    return (
      <AuthPage title="You already have an account">
        <p>This number is registered. Log in with your password.</p>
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
        <VerifyPhone
          onVerified={(result) => {
            if (result.hasAccount) setHasAccount(true);
            else setTicket(result.ticket);
          }}
        />
      )}
      <p className="auth-links">
        <span>Have an account? <Link to="/login">Log in</Link></span>
      </p>
    </AuthPage>
  );
}

export function ResetPassword() {
  const navigate = useNavigate();
  const [verified, setVerified] = useState<{ ticket: string; hasAccount: boolean }>();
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
        <VerifyPhone onVerified={setVerified} />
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
