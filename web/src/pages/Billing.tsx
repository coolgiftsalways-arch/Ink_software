/* Billing: the plan, what was paid, and how. */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useParams } from "react-router";
import { Building2, CreditCard, QrCode as Scan, ReceiptText, Smartphone } from "lucide-react";

import { api, ApiError, dateOf, rupees, type Plan, type PlanName } from "../api.ts";
import { useStudio } from "../Dashboard.tsx";
import { PlanCards } from "../PlanCards.tsx";
import { Button, Loading, Notice, useReveal } from "../ui.tsx";
import { daysLeft, PayWindow, PLAN_NAMES, type Wait } from "./Plan.tsx";

interface PlanPage {
  plan: Plan;
  payments: { id: string; plan: PlanName; paymentId: string; amountPaise: number; paidAt: string }[];
}
type Busy = "" | PlanName | "stop" | "check";

const LOOK_MS = 6000; // How often the page asks if the money arrived
const LOOK_FOR_MS = 20 * 60_000;

/* In the menu under Billing. */
export const BILLING_PARTS = [
  { id: "", name: "Subscription" },
  { id: "history", name: "Payment history" },
  { id: "methods", name: "Payment methods" },
];

const every = (name: PlanName) => (name === "year" ? "year" : "month");
const nameOf = (name: PlanName) => (name === "year" ? "Yearly plan" : "Monthly plan");

const Fact = ({ name, children }: { name: string; children: ReactNode }) => <div><dt>{name}</dt><dd>{children}</dd></div>;

export default function Billing() {
  const { part = "" } = useParams();
  const { plan } = useStudio();
  const here = BILLING_PARTS.find(({ id }) => id === part);
  const scope = useReveal<HTMLDivElement>(`billing-${part}`);
  useEffect(() => {
    document.title = `${here?.name ?? "Billing"} | Ink Convention`;
    window.scrollTo(0, 0);
  }, [here?.name]);
  if (!plan) return <Navigate to="/settings" replace />; // Everything is free
  if (!here) return <Navigate to="/billing" replace />;
  return (
    <div className={`settings billing ${part === "" ? "billing--wide" : ""}`} ref={scope}>
      <h1>{here.name}</h1>
      <Parts part={part} />
    </div>
  );
}

function Parts({ part }: { part: string }) {
  const { setPlan } = useStudio();
  const [page, setPage] = useState<PlanPage>();
  const [isAutomatic, setIsAutomatic] = useState(true);
  const [busy, setBusy] = useState<Busy>("");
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

  async function run(what: Busy, action: () => Promise<void>) {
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

  async function pay(plan: PlanName) {
    const before = page!.payments.length;
    const started = await api<PlanPage & { url?: string }>("/plan/pay", { method: "POST", body: { plan, isAutomatic } }).catch((failure: unknown) => {
      // Not possible at the moment, so the next tap pays once.
      if (isAutomatic && failure instanceof ApiError && failure.status === 503) setIsAutomatic(false);
      throw failure;
    });
    if (started.url) return setWaiting({ url: started.url, isAutomatic, plan, before });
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
  const { prices, autopay, state } = plan;
  const now = autopay?.plan ?? (state === "trial" ? undefined : payments[0]?.plan);
  const messages = (
    <>
      <Notice>{waiting ? "" : error}</Notice>
      <Notice good>{note}</Notice>
    </>
  );
  const automatic = autopay && (
    <div className="autopay">
      <p>
        <strong>Automatic payment is on</strong>
        {autopay.isRetrying
          ? "The last payment didn’t work, and your bank tries again. Check your balance. Or stop this and pay once."
          : `${rupees(autopay.amountPaise)} every ${every(autopay.plan)}${autopay.nextChargeAt ? `, next on ${dateOf(autopay.nextChargeAt)}` : ""}.`}
      </p>
      <Button kind="light" busy={busy === "stop"} onClick={stop}>Stop</Button>
    </div>
  );

  if (part === "history") {
    return (
      <section className="card" data-reveal>
        {payments.length === 0 ? (
          <div className="billing-empty">
            <ReceiptText size={30} aria-hidden="true" />
            <p>Nothing paid yet. Your payments and their receipts come here.</p>
            <Link className="button button--light" to="/billing">See the plans</Link>
          </div>
        ) : (
          <ul className="plain-list billing-list">
            {payments.map((payment) => (
              <li key={payment.id}>
                <span>{nameOf(payment.plan)}<small>{dateOf(payment.paidAt)}, {payment.paymentId}</small></span>
                <span className="billing-paid"><strong>{rupees(payment.amountPaise)}</strong> <a href={`/api/plan/receipts/${payment.id}`} download>Receipt</a></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  if (part === "methods") {
    return (
      <>
        {messages}
        <section className="card" data-reveal>
          <h2>Automatic payment</h2>
          {automatic || <p>It’s off. Choose a plan with “Pay automatically”, and it renews by itself.</p>}
          {autopay
            ? <p className="card-note">To use another UPI app or card, stop it and choose your plan again.</p>
            : <div className="actions"><Link className="button button--light" to="/billing">See the plans</Link></div>}
        </section>
        <section className="card" data-reveal>
          <h2>How you can pay</h2>
          <ul className="pay-ways">
            <li><Scan size={20} aria-hidden="true" /> Scan the code with your phone</li>
            <li><Smartphone size={20} aria-hidden="true" /> A UPI app</li>
            <li><CreditCard size={20} aria-hidden="true" /> A credit or debit card</li>
            <li><Building2 size={20} aria-hidden="true" /> Net banking, to pay once</li>
          </ul>
          <p className="card-note">You enter these on Razorpay’s page. We never see or save your card number or UPI PIN.</p>
        </section>
      </>
    );
  }

  const left = daysLeft(plan);
  const isLater = state !== "over" && Date.parse(plan.until) > Date.now() + 86_400_000;
  return (
    <>
      <section className="card" data-reveal>
        <dl className="billing-now">
          <Fact name="Subscription">{now ? nameOf(now) : state === "paid" ? "Free days" : "Free trial"}</Fact>
          <Fact name="Status">
            <span className={`badge ${state === "over" ? "badge--ended" : state === "paid" ? "badge--booked" : "badge--new"}`}>
              {state === "over" ? "Ended" : state === "paid" ? "Active" : `${left} ${left === 1 ? "day" : "days"} left`}
            </span>
          </Fact>
          <Fact name="Renewal price">{now ? `${rupees(autopay?.amountPaise ?? prices[now])} a ${every(now)}` : `From ${rupees(prices.month)} a month`}</Fact>
          <Fact name={state === "over" ? "Ended on" : autopay ? "Next payment" : state === "trial" ? "Free until" : "Paid until"}>
            {dateOf(autopay?.nextChargeAt ?? plan.until)}
          </Fact>
        </dl>
        {automatic}
        {state === "over" && <p className="card-note">Your page stays online, and you can still read everything and answer your chats. Choose a plan to make quotes, designs and bookings again.</p>}
      </section>
      {messages}

      <div className="plans-head">
        <h2>Plans</h2>
        {!autopay && (
          <fieldset className="pay-how">
            <legend className="sr">How do you want to pay?</legend>
            {[true, false].map((value) => (
              <label key={String(value)}>
                <input type="radio" name="how" checked={isAutomatic === value} onChange={() => setIsAutomatic(value)} />
                <span>{value ? "Pay automatically" : "Pay once"}</span>
              </label>
            ))}
          </fieldset>
        )}
      </div>
      <PlanCards
        prices={prices}
        action={(id) =>
          id === "trial" ? (
            <p className="plan-state">{state === "trial" ? "You have this now" : "Already used"}</p>
          ) : autopay ? (
            <p className="plan-state">{autopay.plan === id ? "You have this now" : "Stop autopay first"}</p>
          ) : (
            <Button kind={id === "year" ? "coral" : "light"} busy={busy === id} disabled={Boolean(busy)} aria-label={`Choose the ${PLAN_NAMES[id]}`} onClick={() => void run(id, () => pay(id))}>Choose plan</Button>
          )
        }
        note={(id) => {
          if (id === "trial") return state === "trial" ? `Free until ${dateOf(plan.until)}. Paying early never costs you days.` : "Every artist gets it once.";
          const price = rupees(prices[id]);
          if (!isAutomatic) return `You pay ${price} for ${id === "year" ? "12 months" : "one month"}. Nothing more is taken.`;
          return `${price} every ${every(id)}, ${isLater ? `first on ${dateOf(plan.until)}` : "starting today"}. Stop it here anytime.`;
        }}
      />
      <p className="small-print">
        “Pay automatically” means you agree once on Razorpay’s page. Your bank may take a small amount to check, and gives it back. <Link to="/refund-policy">Refunds</Link>
      </p>
      {waiting && (
        <PayWindow
          {...waiting}
          title={waiting.isAutomatic ? `${rupees(prices[waiting.plan])} every ${every(waiting.plan)}` : `Pay ${rupees(prices[waiting.plan])}`}
          about={`Ink Convention, ${PLAN_NAMES[waiting.plan]}${waiting.isAutomatic ? ", paid automatically" : ""}`}
          error={error}
          busy={busy === "check"}
          onPaid={() => void checkNow()}
          onClose={close}
        />
      )}
    </>
  );
}
