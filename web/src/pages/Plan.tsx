import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";

import { api, dateOf, rupees, type Plan, type PlanName } from "../api.ts";
import { useStudio } from "../App.tsx";
import { Button, Loading, Notice } from "../ui.tsx";

interface PlanPage {
  plan: Plan;
  payments: { id: string; plan: PlanName; paymentId: string; amountPaise: number; paidAt: string }[];
}
interface Order {
  orderId?: string;
  subscriptionId?: string; // Instead of an order: automatic payment
  keyId: string;
  amountPaise: number;
  phone: string;
}

export const PLAN_NAMES = { month: "monthly plan", year: "yearly plan" } as const;
const CHECKOUT = "https://checkout.razorpay.com/v1/checkout.js";
let loading: Promise<void> | undefined;

/* Razorpay's own payment window. Loaded only when somebody wants to pay. */
const loadCheckout = () =>
  (loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error("The payment window didn’t open. Check your internet, and turn off an ad blocker for this page."));
    };
    document.head.append(script);
  }));

const UPI_FIRST = {
  display: {
    blocks: { upi: { name: "Scan the QR code, or use a UPI app", instruments: [{ method: "upi" }] } },
    sequence: ["block.upi"],
    preferences: { show_default_blocks: true }, // Cards and net banking below
  },
};

/* UPI comes first: a QR code to scan on a computer, the UPI apps on a phone.
   Resolves when the window closes: true after a payment. */
function payIn(order: Order, name: string, plan: PlanName) {
  return new Promise<boolean>((resolve) => {
    const Razorpay = (window as unknown as { Razorpay: new (options: object) => { open: () => void } }).Razorpay;
    new Razorpay({
      key: order.keyId,
      ...(order.subscriptionId
        ? { subscription_id: order.subscriptionId }
        : { order_id: order.orderId, amount: order.amountPaise, currency: "INR", config: UPI_FIRST }),
      name: "Ink Convention",
      description: `Ink Studio, ${PLAN_NAMES[plan]}`,
      prefill: { name, contact: `+${order.phone}`, method: "upi" },
      remember_customer: false,
      theme: { color: "#12161d" },
      handler: () => resolve(true),
      modal: { ondismiss: () => resolve(false), escape: false, backdropclose: false },
    }).open();
  });
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const planText = ({ state, until }: Plan) =>
  state === "over"
    ? "Your plan has ended"
    : state === "trial"
      ? `Free until ${dateOf(until)}`
      : `Paid until ${dateOf(until)}`;

export const daysLeft = ({ until }: Pick<Plan, "until">) => Math.max(0, Math.ceil((Date.parse(until) - Date.now()) / 86_400_000));

export function PlanCard() {
  const { studio, setPlan } = useStudio();
  const [page, setPage] = useState<PlanPage>();
  const [wanted, setWanted] = useState<PlanName>("month");
  const [busy, setBusy] = useState<"" | "auto" | "once" | "stop">("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const show = useCallback((fresh: PlanPage) => {
    setPage(fresh);
    setPlan(fresh.plan);
  }, [setPlan]);

  useEffect(() => {
    api<PlanPage>("/plan").then(show).catch((loadError: Error) => setError(loadError.message));
  }, [show]);

  async function run(what: "auto" | "once" | "stop", action: () => Promise<void>) {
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
    const started = await api<PlanPage & { order?: Order }>("/plan/pay", { method: "POST", body: { plan: wanted, isAutomatic } });
    if (!started.order) {
      show(started); // It had arrived after all
      setNote(started.plan.autopay ? "Automatic payment is already on." : "Your earlier payment has arrived. Thank you!");
      return;
    }
    await loadCheckout();
    const isDone = await payIn(started.order, studio.name, wanted);
    if (isDone) setNote("Received. Confirming it…");
    // The bank can need a few seconds. Closing the window can also mean "paid in the UPI app".
    for (let attempt = 0; attempt < (isDone ? 6 : 1); attempt += 1) {
      const fresh = await api<PlanPage>("/plan/check", { method: "POST" });
      show(fresh);
      if (isAutomatic && fresh.plan.autopay) return setNote("Automatic payment is on. Thank you!");
      if (fresh.payments.length > before) return setNote("Payment received. Thank you!");
      if (isDone) await wait(2500);
    }
    if (isDone) setNote("Your bank is still working on it. Open this page again in a few minutes. Please don’t pay twice.");
    else {
      setNote("");
      setError("Payment not finished yet. Tap a button to pay.");
    }
  }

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
      <Notice>{error}</Notice>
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
            <b>Automatically:</b> you agree once in your UPI app or with a card. Then {price} is taken every {every(wanted)}, {isLater ? `for the first time on ${dateOf(plan.until)}` : "starting today"}, until you stop it here. Your bank may take a small amount to check, and gives it back.
          </small>
          <small className="small-print">
            <b>Once:</b> scan the QR code, or use a UPI app, a card or net banking. Nothing more is taken. Secure payment by Razorpay. <Link to="/refund-policy">Refunds</Link>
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
