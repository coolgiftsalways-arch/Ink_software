import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Copy, IndianRupee } from "lucide-react";

import { rupees } from "../api.ts";
import { QrCode } from "../QrCode.tsx";
import { Button, DrawnCheck, Field, Notice } from "../ui.tsx";
import type { Act } from "./Compose.tsx";
import type { RoomData } from "./types.ts";

/* What every UPI app understands, also as a QR code. */
const upiLink = (upiId: string, name: string, paise: number) =>
  `upi://pay?pa=${encodeURIComponent(upiId).replace("%40", "@")}&pn=${encodeURIComponent(name)}&am=${(paise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent("Tattoo deposit")}`;

/* The deposit. The money goes straight to the artist's UPI ID, so only the
   artist can say whether it arrived. */
export function Deposit({ room, act, enquiryId }: { room: RoomData; act: Act; enquiryId?: string }) {
  const { deposit, upiId, studioName, side } = room;
  const [isPaying, setPaying] = useState(false);
  const [isAsking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState(String((room.quote?.advancePaise ?? room.depositPaise) / 100 || ""));
  const [copied, setCopied] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // The client's next step comes into view, for example after their yes.
  const card = useRef<HTMLElement>(null);
  const step = `${deposit?.number}-${deposit?.state}`;
  const lastStep = useRef(step);
  useEffect(() => {
    if (step !== lastStep.current && side === "client") card.current?.scrollIntoView({ block: "center" });
    lastStep.current = step;
  }, [step, side]);

  async function run(action: string, body: object) {
    setBusy(true);
    setError("");
    try {
      await act(action, "POST", body);
      setPaying(false);
      setAsking(false);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const answer = (value: "received" | "missing" | "waived") => () =>
    void run("/deposit/answer", { deposit: deposit!.number, answer: value });

  const sendBack = () => {
    const question = `Mark the deposit of ${rupees(deposit!.amountPaise)} as sent back? Ink Convention can’t move money, so send it in your UPI app first. The client sees this in the chat.`;
    if (window.confirm(question)) void run("/deposit/refund", { deposit: deposit!.number });
  };

  if (deposit?.state === "received") {
    return (
      <p className="agreed deposit-done">
        <DrawnCheck />
        <span>
          Deposit of {rupees(deposit.amountPaise)} received.{" "}
          {side === "artist" && enquiryId && room.status === "quoted" && <Link to={`/enquiries/${enquiryId}`}>Book the date</Link>}
          {side === "artist" && <> <button type="button" className="link" disabled={busy} onClick={sendBack}>I sent it back</button></>}
          {error && <small role="alert">{error}</small>}
        </span>
      </p>
    );
  }
  const isOpen = deposit?.state === "asked" || deposit?.state === "paid";

  if (deposit?.state === "refunded" && side === "client") {
    return <p className="deposit-ask"><IndianRupee size={17} aria-hidden="true" /> <span>{studioName} sent your deposit of {rupees(deposit.amountPaise)} back.</span></p>;
  }
  if (side === "client") {
    // "To keep your date" makes no sense without one they still want.
    if (!isOpen || room.status === "declined" || (deposit.state === "asked" && room.ended)) return null;
    const price = rupees(deposit.amountPaise);
    if (deposit.state === "paid") {
      return (
        <section className="deposit" ref={card}>
          <h2>Thanks! {studioName} checks the payment</h2>
          <p>You’ll see it here when your {price} has arrived.</p>
        </section>
      );
    }
    if (!upiId) {
      return (
        <section className="deposit">
          <h2>Deposit: {price}</h2>
          <p>Ask {studioName} in the chat how to pay.</p>
        </section>
      );
    }
    const link = upiLink(upiId, studioName, deposit.amountPaise);
    return (
      <section className="deposit" ref={card}>
        <h2>Pay {price} to keep your date</h2>
        {deposit.isMissing && <p className="tip">{studioName} didn’t find your payment. Check it in your UPI app, or ask in the chat.</p>}
        <p>Scan this with any UPI app. On this phone, take a screenshot and open it in the app’s scanner.</p>
        <QrCode text={link} label={`UPI code to pay ${price} to ${studioName}`} />
        <p className="upi-id">
          <span>UPI ID: <strong>{upiId}</strong></span>
          <Button
            kind="light"
            onClick={() =>
              void navigator.clipboard.writeText(upiId).then(
                () => setCopied("Copied"),
                () => setCopied("Press and hold the ID to copy it"),
              )
            }
          >
            <Copy size={17} aria-hidden="true" /> Copy
          </Button>
          <small role="status">{copied}</small>
        </p>
        <small>Check the name in your UPI app before you pay. The money goes straight to {studioName}, not to Ink Convention. Ask them about refunds.</small>
        <div className="actions">
          <a className="button button--light phone-only" href={link}>Open my UPI app</a>
          {!isPaying && <Button kind="coral" onClick={() => setPaying(true)}>I’ve paid</Button>}
        </div>
        {isPaying && (
          <form className="form" onSubmit={(event) => { event.preventDefault(); void run("/deposit/paid", { deposit: deposit.number, note }); }}>
            <Field label="UPI reference number (optional)" hint="It’s in your UPI app, under the payment. It helps the artist find it." inputMode="numeric" maxLength={40} value={note} onChange={(event) => setNote(event.target.value)} />
            <div className="actions">
              <Button type="submit" kind="coral" busy={busy}>Tell {studioName}</Button>
              <Button kind="light" onClick={() => setPaying(false)}>Not yet</Button>
            </div>
          </form>
        )}
        <Notice>{error}</Notice>
      </section>
    );
  }

  if (isOpen) {
    const isPaid = deposit.state === "paid";
    return (
      <section className={`deposit ${isPaid ? "deposit--check" : ""}`}>
        <h2>{isPaid ? `Did ${rupees(deposit.amountPaise)} arrive?` : `Waiting for the deposit of ${rupees(deposit.amountPaise)}`}</h2>
        {isPaid && (
          <p>
            The client says they paid{deposit.note && <>, reference <strong>{deposit.note}</strong></>}. Look in your own UPI app or bank first. A screenshot is not proof.
          </p>
        )}
        <div className="actions">
          <Button kind={isPaid ? "coral" : "light"} busy={busy} onClick={answer("received")}>{isPaid ? "Yes, it arrived" : "It arrived"}</Button>
          {isPaid
            ? <Button kind="light" busy={busy} onClick={answer("missing")}>Not yet</Button>
            : <Button kind="light" busy={busy} onClick={answer("waived")}>No deposit needed</Button>}
        </div>
        <Notice>{error}</Notice>
      </section>
    );
  }
  if (room.status !== "new" && room.status !== "quoted" && room.status !== "booked") return null;
  if (!upiId) {
    return (
      <p className="deposit-ask"><IndianRupee size={17} aria-hidden="true" /> <span>Want a deposit? <Link to="/settings/deposit">Add your UPI ID</Link></span></p>
    );
  }
  if (!isAsking) {
    return <p className="deposit-ask"><IndianRupee size={17} aria-hidden="true" /> <button type="button" className="link" onClick={() => setAsking(true)}>Ask for a deposit</button></p>;
  }
  return (
    <section className="deposit">
      <form className="form" onSubmit={(event) => { event.preventDefault(); void run("/deposit", { amount: Number(amount) }); }}>
        <Field label="Deposit in ₹" type="number" inputMode="numeric" min={1} max={100000} step={1} required autoFocus value={amount} onChange={(event) => setAmount(event.target.value)} />
        <Notice>{error}</Notice>
        <div className="actions">
          <Button type="submit" kind="coral" busy={busy}>Ask for it</Button>
          <Button kind="light" onClick={() => setAsking(false)}>Cancel</Button>
        </div>
      </form>
    </section>
  );
}
