import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ExternalLink, LoaderCircle, ShieldCheck, X } from "lucide-react";

import { api, dateOf, rupees, type Plan, type PlanName } from "../api.ts";
import { useStudio } from "../App.tsx";
import { QrCode } from "../QrCode.tsx";
import { Button, Loading, Notice } from "../ui.tsx";

interface PlanPage {
  plan: Plan;
  payments: { id: string; plan: PlanName; paymentId: string; amountPaise: number; paidAt: string }[];
}
export const PLAN_NAMES = { month: "monthly plan", year: "yearly plan" } as const;
const LOOK_MS = 6000; // How often the page asks if the money arrived
const LOOK_FOR_MS = 20 * 60_000;

export const planText = ({ state, until }: Plan) =>
  state === "over"
    ? "Your plan has ended"
    : state === "trial"
      ? `Free until ${dateOf(until)}`
      : `Paid until ${dateOf(until)}`;

export const daysLeft = ({ until }: Pick<Plan, "until">) => Math.max(0, Math.ceil((Date.parse(until) - Date.now()) / 86_400_000));

interface Wait {
  url: string;
  isAutomatic: boolean;
  plan: PlanName;
  before: number; // Payments until now
}

/* Our own window with the code to scan. The payment itself is on Razorpay's page. */
function PayWindow({ url, isAutomatic, title, about, error, busy, onPaid, onClose }: Wait & {
  title: string;
  about: string;
  error: string;
  busy: boolean;
  onPaid: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []); // Escape closes it
  return (
    <dialog ref={dialog} className="pay-window" aria-labelledby="pay-title" onClose={onClose}>
      <button type="button" className="round" aria-label="Close" onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true" /></button>
      <h2 id="pay-title">{title}</h2>
      <p>{about}</p>
      <QrCode text={url} label="Code to open the payment page on your phone" />
      <p className="pay-hint">Scan this with your phone’s camera, or pay on this device:</p>
      <a className="button button--coral" href={url} target="_blank" rel="noreferrer">
        {isAutomatic ? "Agree with Razorpay" : "Pay with Razorpay"} <ExternalLink size={17} aria-hidden="true" />
      </a>
      <Notice>{error}</Notice>
      <p className="pay-status" role="status"><LoaderCircle className="spin" size={16} aria-hidden="true" /> Waiting for your payment</p>
      <Button kind="light" busy={busy} onClick={onPaid}>I’ve paid</Button>
      <small><ShieldCheck size={15} aria-hidden="true" /> Secure payment by Razorpay</small>
    </dialog>
  );
}

export function PlanCard() {
  const { setPlan } = useStudio();
  const [page, setPage] = useState<PlanPage>();
  const [wanted, setWanted] = useState<PlanName>("month");
  const [busy, setBusy] = useState<"" | "auto" | "once" | "stop" | "check">("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [waiting, setWaiting] = useState<Wait>();

  const show = useCallback((fresh: PlanPage) => {
    setPage(fresh);
    setPlan(fresh.plan);
  }, [setPlan]);

  useEffect(() => {
    api<PlanPage>("/plan").then(show).catch((loadError: Error) => setError(loadError.message));
  }, [show]);

  async function run(what: "auto" | "once" | "stop" | "check", action: () => Promise<void>) {
    setBusy(what);
    setError("");
    setNote("");
    try {
      await action();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function pay(isAutomatic: boolean) {
    const before = page!.payments.length;
    const started = await api<PlanPage & { url?: string }>("/plan/pay", { method: "POST", body: { plan: wanted, isAutomatic } });
    if (started.url) return setWaiting({ url: started.url, isAutomatic, plan: wanted, before });
    show(started); // It had arrived after all
    setNote(started.plan.autopay ? "Automatic payment is already on." : "Your earlier payment has arrived. Thank you!");
  }

  const look = useCallback(async () => {
    if (!waiting) return false;
    const fresh = await api<PlanPage>("/plan/check", { method: "POST" });
    show(fresh);
    const isOn = waiting.isAutomatic && Boolean(fresh.plan.autopay);
    if (!isOn && fresh.payments.length <= waiting.before) return false;
    setWaiting(undefined);
    setError("");
    setNote(isOn ? "Automatic payment is on. Thank you!" : "Payment received. Thank you!");
    return true;
  }, [waiting, show]);

  /* Looks again and again, and at once when the artist comes back to this tab. */
  useEffect(() => {
    if (!waiting) return;
    const end = Date.now() + LOOK_FOR_MS;
    const again = () => {
      if (document.visibilityState === "visible" && Date.now() < end) void look().catch(() => {});
    };
    const timer = setInterval(again, LOOK_MS);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
    };
  }, [waiting, look]);

  const checkNow = () =>
    run("check", async () => {
      if (!(await look())) setError("It hasn’t arrived yet. If you just paid, wait a minute. Please don’t pay twice.");
    });

  /* They may have paid just before closing. */
  const close = () => {
    setWaiting(undefined);
    setError("");
    void look().catch(() => {});
  };

  const stop = () => {
    if (!window.confirm("Stop automatic payment? You keep the days you already have.")) return;
    void run("stop", async () => {
      show(await api<PlanPage>("/plan/stop", { method: "POST" }));
      setNote("Automatic payment is off. Nothing more is taken.");
    });
  };

  if (!page) return error ? <Notice>{error}</Notice> : <Loading />;
  const { plan, payments } = page;
  const { prices, autopay } = plan;
  const every = (name: PlanName) => (name === "year" ? "year" : "month");
  const price = rupees(prices[wanted]);
  const saved = prices.month * 12 - prices.year;
  const isLater = plan.state !== "over" && Date.parse(plan.until) > Date.now() + 86_400_000;
  return (
    <>
      <p>
        <strong>{planText(plan)}.</strong>{" "}
        {plan.state === "over"
          ? "Your page stays online, and you can still read everything and answer your chats. Pay to make quotes, designs and bookings again."
          : !autopay && "Paying early never costs you days."}
      </p>
      {waiting && (
        <PayWindow
          {...waiting}
          title={waiting.isAutomatic ? `${rupees(prices[waiting.plan])} every ${every(waiting.plan)}` : `Pay ${rupees(prices[waiting.plan])}`}
          about={`Ink Studio, ${PLAN_NAMES[waiting.plan]}${waiting.isAutomatic ? ", paid automatically" : ""}`}
          error={error}
          busy={busy === "check"}
          onPaid={() => void checkNow()}
          onClose={close}
        />
      )}
      <Notice>{waiting ? "" : error}</Notice>
      <Notice good>{note}</Notice>
      {autopay ? (
        <div className="autopay">
          <p>
            <strong>Automatic payment is on</strong>
            {autopay.isRetrying
              ? "The last payment didn’t work, and your bank tries again. Check your balance. Or stop this and pay once."
              : `${rupees(autopay.amountPaise)} every ${every(autopay.plan)}${autopay.nextChargeAt ? `, next on ${dateOf(autopay.nextChargeAt)}` : ""}.`}
          </p>
          <Button kind="light" busy={busy === "stop"} onClick={stop}>Stop</Button>
        </div>
      ) : (
        <>
          <fieldset className="plan-choice">
            <legend className="sr">Choose a plan</legend>
            {(["month", "year"] as const).map((name) => (
              <label key={name}>
                <input type="radio" name="plan" checked={wanted === name} onChange={() => setWanted(name)} />
                <span>{name === "year" ? "Yearly" : "Monthly"}{name === "year" && saved > 0 && <em>Save {rupees(saved)}</em>}</span>
                <strong>{rupees(prices[name])}</strong>
                <small>{name === "year" ? `for 12 months, ${rupees(Math.round(prices.year / 1200) * 100)} a month` : "for one month"}</small>
              </label>
            ))}
          </fieldset>
          <div className="actions">
            <Button kind="coral" busy={busy === "auto"} disabled={Boolean(busy)} onClick={() => void run("auto", () => pay(true))}>Pay automatically</Button>
            <Button kind="light" busy={busy === "once"} disabled={Boolean(busy)} onClick={() => void run("once", () => pay(false))}>Pay {price} once</Button>
          </div>
          <small className="small-print">
            <b>Automatically:</b> you agree once on Razorpay’s page, in your UPI app or with a card. Then {price} is taken every {every(wanted)}, {isLater ? `for the first time on ${dateOf(plan.until)}` : "starting today"}, until you stop it here. Your bank may take a small amount to check, and gives it back.
          </small>
          <small className="small-print">
            <b>Once:</b> scan the code, or tap Pay with Razorpay. Use a UPI app, a card or net banking. Nothing more is taken. <Link to="/refund-policy">Refunds</Link>
          </small>
        </>
      )}
      {payments.length > 0 && (
        <ul className="plain-list">
          {payments.map((payment) => (
            <li key={payment.id}>
              <span>{dateOf(payment.paidAt)}, {rupees(payment.amountPaise)}<small>{payment.plan === "year" ? "Yearly" : "Monthly"}, {payment.paymentId}</small></span>
              <a href={`/api/plan/receipts/${payment.id}`} download>Receipt</a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
