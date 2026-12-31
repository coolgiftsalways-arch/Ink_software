import type { QuoteDetails } from "../../../server/quote-details.ts";
import { longDay, rupees } from "../api.ts";

/* The price with the advance, the balance and the terms. */
export function QuoteLines({ amountPaise, advancePaise, sittings, validUntil, terms }: QuoteDetails & { amountPaise: number }) {
  const lines = [
    ...(advancePaise ? [["Advance", rupees(advancePaise)], ["Balance", rupees(amountPaise - advancePaise)]] : []),
    ...(sittings ? [["Sittings", String(sittings)]] : []),
    ...(validUntil ? [["Valid until", longDay(validUntil)]] : []),
  ];
  return (
    <>
      {lines.length > 0 && <dl className="quote-lines">{lines.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
      {terms && <p className="quote-terms">{terms}</p>}
    </>
  );
}
