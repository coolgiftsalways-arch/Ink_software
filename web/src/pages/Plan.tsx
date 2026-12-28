import { useEffect, useRef } from "react";
import { ExternalLink, LoaderCircle, ShieldCheck, X } from "lucide-react";

import { dateOf, type Plan, type PlanName } from "../api.ts";
import { QrCode } from "../QrCode.tsx";
import { Button, Notice } from "../ui.tsx";

export const PLAN_NAMES = { month: "monthly plan", year: "yearly plan" } as const;
export const planText = ({ state, until }: Plan) =>
  state === "over"
    ? "Your plan has ended"
    : state === "trial"
      ? `Free until ${dateOf(until)}`
      : `Paid until ${dateOf(until)}`;

export const daysLeft = ({ until }: Pick<Plan, "until">) => Math.max(0, Math.ceil((Date.parse(until) - Date.now()) / 86_400_000));

export interface Wait {
  url: string;
  isAutomatic: boolean;
  plan: PlanName;
  before: number; // Payments until now
}

/* Our own window with the code to scan. The payment itself is on Razorpay's page. */
export function PayWindow({ url, isAutomatic, title, about, error, busy, onPaid, onClose }: Wait & {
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
