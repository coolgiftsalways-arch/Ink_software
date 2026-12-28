import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";

import { api, dateOf, rupees, type Plan } from "../api.ts";
import { useStudio } from "../App.tsx";
import { Button, Loading, Notice } from "../ui.tsx";

interface PlanPage {
  plan: Plan;
  payments: { id: string; paymentId: string; amountPaise: number; paidAt: string }[];
}
interface Order {
  orderId: string;
  keyId: string;
  amountPaise: number;
  phone: string;
}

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

/* UPI comes first: a QR code to scan on a computer, the UPI apps on a phone.
   Resolves when the window closes: true after a payment. */
function payIn(order: Order, name: string) {
  return new Promise<boolean>((resolve) => {
    const Razorpay = (window as unknown as { Razorpay: new (options: object) => { open: () => void } }).Razorpay;
    new Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amountPaise,
      currency: "INR",
      name: "Ink Convention",
      description: "Ink Studio, one month",
      prefill: { name, contact: `+${order.phone}`, method: "upi" },
      remember_customer: false,
      config: {
        display: {
          blocks: { upi: { name: "Scan the QR code, or use a UPI app", instruments: [{ method: "upi" }] } },
          sequence: ["block.upi"],
          preferences: { show_default_blocks: true }, // Cards and net banking below
        },
      },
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const show = useCallback((fresh: PlanPage) => {
    setPage(fresh);
    setPlan(fresh.plan);
  }, [setPlan]);

  useEffect(() => {
    api<PlanPage>("/plan").then(show).catch((loadError: Error) => setError(loadError.message));
  }, [show]);

  async function pay() {
    setBusy(true);
    setError("");
    setNote("");
    const before = page!.payments.length;
    try {
      const started = await api<PlanPage & { order?: Order }>("/plan/pay", { method: "POST" });
      if (!started.order) {
        show(started); // An earlier payment had arrived after all
        setNote("Your earlier payment has arrived. Thank you!");
        return;
      }
      await loadCheckout();
      const isDone = await payIn(started.order, studio.name);
      if (isDone) setNote("Payment received. Confirming it…");
      // The bank can need a few seconds. Closing the window can also mean "paid in the UPI app".
      for (let attempt = 0; attempt < (isDone ? 6 : 1); attempt += 1) {
        const fresh = await api<PlanPage>("/plan/check", { method: "POST" });
        show(fresh);
        if (fresh.payments.length > before) {
          setNote("Payment received. Thank you!");
          return;
        }
        if (isDone) await wait(2500);
      }
      if (isDone) setNote("Your bank is still working on it. Open this page again in a few minutes. Please don’t pay twice.");
      else setError("Payment not finished yet. Tap the button to pay.");
    } catch (payError) {
      setError((payError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!page) return error ? <Notice>{error}</Notice> : <Loading />;
  const { plan, payments } = page;
  return (
    <>
      <p>
        <strong>{planText(plan)}.</strong>{" "}
        {plan.state === "over"
          ? "Your page stays online, and you can still read everything and answer your chats. Pay to make quotes, designs and bookings again."
          : `After that it’s ${rupees(plan.pricePaise)} a month. Paying early never costs you days.`}
      </p>
      <Notice>{error}</Notice>
      <Notice good>{note}</Notice>
      <Button kind="coral" busy={busy} onClick={() => void pay()}>Pay {rupees(plan.pricePaise)} for 1 month</Button>
      <small className="small-print">
        Scan the QR code or use Google Pay, PhonePe, Paytm, a card or net banking. Secure payment by Razorpay. Nothing is taken automatically: you pay each month yourself. <Link to="/refund-policy">Refunds</Link>
      </small>
      {payments.length > 0 && (
        <ul className="plain-list">
          {payments.map((payment) => (
            <li key={payment.id}>
              <span>{dateOf(payment.paidAt)}<small>{payment.paymentId}</small></span>
              <strong>{rupees(payment.amountPaise)}</strong>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
