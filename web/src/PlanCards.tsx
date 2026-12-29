/* The plans side by side, on the start page and under Billing. */
import type { ReactNode } from "react";
import { Briefcase, Check, Images, MessagesSquare } from "lucide-react";

import { FEATURES, PRICES, trialDays } from "../../server/prices.ts";
import { rupees, type PlanName } from "./api.ts";

const ICONS = [Images, MessagesSquare, Briefcase];

function Features() {
  return (
    <div className="plan-features">
      {FEATURES.map(({ name, items }, index) => {
        const Icon = ICONS[index]!;
        return (
          <section key={name}>
            <h4><Icon size={18} aria-hidden="true" /> {name}</h4>
            <ul>{items.map((item) => <li key={item}><Check size={17} aria-hidden="true" /> {item}</li>)}</ul>
          </section>
        );
      })}
    </div>
  );
}

export function PlanCards({ prices = PRICES, action, note }: {
  prices?: Record<PlanName, number>;
  action: (plan: "trial" | PlanName) => ReactNode; // The button
  note: (plan: "trial" | PlanName) => string; // The small text below it
}) {
  const saved = prices.month * 12 - prices.year;
  const cards = [
    { id: "trial", name: "Free trial", about: "Try everything first.", price: "₹0", per: `for ${trialDays()} ${trialDays() === 1 ? "day" : "days"}` },
    { id: "month", name: "Monthly", about: "Pay month by month.", price: rupees(prices.month), per: "/mo" },
    {
      id: "year",
      name: "Yearly",
      about: "The lowest price.",
      price: rupees(Math.round(prices.year / 1200) * 100),
      per: "/mo",
      ...(saved > 0 && { tag: `Recommended • Save ${rupees(saved)}`, old: rupees(prices.month) }),
    },
  ] as { id: "trial" | PlanName; name: string; about: string; price: string; per: string; tag?: string; old?: string }[];
  return (
    <div className="plans">
      <ul className="plans-row">
        {cards.map(({ id, name, about, price, per, tag, old }) => (
          <li key={id} className={`plan-card ${id === "year" ? "plan-card--best" : ""}`}>
            <p className="plan-tag">{tag}</p>
            <h3>{name}</h3>
            <p className="plan-about">{about}</p>
            <p className="plan-old">{old && <><span className="sr">Instead of </span><s>{old}</s></>}</p>
            <p className="plan-price"><strong>{price}</strong> {per}</p>
            {action(id)}
            <small>{note(id)}</small>
            <Features />
          </li>
        ))}
      </ul>
      <div className="plans-all"><h3>In every plan</h3><Features /></div>
    </div>
  );
}
