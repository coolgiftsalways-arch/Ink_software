/* A PDF receipt for one payment. */
import { createRequire } from "node:module";
import path from "node:path";
import { eq } from "drizzle-orm";
import type { Response } from "express";
import PDFDocument from "pdfkit";

import { payments, studioMembers, studios, users } from "../database/schema.ts";
import type { Database } from "./db.ts";
import { HttpError } from "./http.ts";
import { PLANS } from "./prices.ts";
import { site } from "./site.ts";

/* Who takes the money. The same as on the legal pages. */
const SELLER = [
  "Ink Convention",
  "Plot C-66, G Block, Bandra Kurla Complex (BKC)",
  "Bandra East, Mumbai, Maharashtra 400051, India",
];

// The .woff files: pdfkit draws the .woff2 ones wrong.
const FONTS = path.join(path.dirname(createRequire(import.meta.url).resolve("@fontsource/noto-sans/package.json")), "files");
const fontFile = (script: string, weight: 400 | 700) => path.join(FONTS, `noto-sans-${script}-${weight}-normal.woff`);

export const receiptNumber = (no: number) => `INK-${String(no).padStart(5, "0")}`;

/* Inside withStudio an artist finds only their own, inside asAdmin all. */
export async function readReceipt(tx: Database, id: string) {
  const [receipt] = await tx
    .select({
      no: payments.receiptNo,
      paidAt: payments.paidAt,
      paymentId: payments.paymentId,
      amountPaise: payments.amountPaise,
      plan: payments.plan,
      name: studios.name,
      city: studios.city,
      phone: users.phone,
    })
    .from(payments)
    .innerJoin(studios, eq(studios.id, payments.studioId))
    .innerJoin(studioMembers, eq(studioMembers.studioId, studios.id))
    .innerJoin(users, eq(users.id, studioMembers.userId))
    .where(eq(payments.id, id))
    .orderBy(studioMembers.role)
    .limit(1);
  if (!receipt?.paidAt || !receipt.no) throw new HttpError(404, "This receipt doesn’t exist.");
  return { ...receipt, no: receipt.no, paidAt: receipt.paidAt };
}
type Receipt = Awaited<ReturnType<typeof readReceipt>>;

export function sendReceipt(res: Response, receipt: Receipt) {
  const number = receiptNumber(receipt.no);
  const doc = new PDFDocument({ size: "A4", margin: 56, info: { Title: `Receipt ${number}`, Author: "Ink Convention" } });
  for (const [script, weights] of [["latin", [400, 700]], ["latin-ext", [400, 700]], ["devanagari", [400, 700]]] as const) {
    for (const weight of weights) doc.registerFont(`${script}-${weight}`, fontFile(script, weight));
  }
  const left = 56;
  const right = doc.page.width - 56;

  /* A name can mix scripts, and each font file has only one. */
  function write(text: string, x: number, y: number, { size = 11, bold = false, color = "#12161d", align = "left" as "left" | "right" } = {}) {
    const weight = bold ? 700 : 400;
    const runs: { font: string; text: string }[] = [];
    for (const letter of text) {
      const script = /[\u0900-\u097f\u200c\u200d]/.test(letter) ? "devanagari" : /[\u0100-\u024f\u1e00-\u1eff\u20a0-\u20bf]/.test(letter) ? "latin-ext" : "latin";
      const last = runs.at(-1);
      if (last?.font === `${script}-${weight}`) last.text += letter;
      else runs.push({ font: `${script}-${weight}`, text: letter });
    }
    doc.fontSize(size).fillColor(color);
    const width = runs.reduce((sum, run) => sum + doc.font(run.font).widthOfString(run.text), 0);
    let at = align === "right" ? x - width : x;
    for (const run of runs) {
      doc.font(run.font).text(run.text, at, y, { lineBreak: false, baseline: "alphabetic" });
      at += doc.widthOfString(run.text);
    }
  }
  const line = (y: number, color = "#dedacf") => doc.moveTo(left, y).lineTo(right, y).lineWidth(1).strokeColor(color).stroke();
  const muted = { color: "#5d6067", size: 10 };
  const amount = `₹${(receipt.amountPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
  const day = receipt.paidAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });

  doc.rect(0, 0, doc.page.width, 118).fill("#12161d");
  doc.path("M70 38l5 19 19 5-19 5-5 19-5-19-19-5 19-5z").fill("#f2634d");
  write("INK CONVENTION", 108, 69, { size: 20, bold: true, color: "#ffffff" });
  write("Receipt", right, 60, { size: 20, bold: true, color: "#ffffff", align: "right" });
  write(number, right, 80, { size: 11, color: "#fbc7a6", align: "right" });

  write("From", left, 164, muted);
  [...SELLER, site.contact.email].forEach((text, index) => write(text, left, 184 + index * 17, { size: index ? 10 : 12, bold: !index }));
  write("To", 370, 164, muted);
  const name = receipt.name.length > 34 ? `${receipt.name.slice(0, 33)}…` : receipt.name;
  write(name, 370, 184, { size: 12, bold: true });
  write(receipt.city.slice(0, 40), 370, 201, { size: 10 });
  write(`+${receipt.phone}`, 370, 218, { size: 10 });

  line(268);
  write("Paid on", left, 292, muted);
  write(day, left, 310, { bold: true });
  write("Payment ID", 220, 292, muted);
  write(receipt.paymentId ?? "", 220, 310, { bold: true });
  write("Paid with", 440, 292, muted);
  write("Razorpay", 440, 310, { bold: true });

  doc.roundedRect(left, 344, right - left, 30, 6).fill("#f3f1ea");
  write("What", left + 14, 363, { size: 10, bold: true });
  write("Amount", right - 14, 363, { size: 10, bold: true, align: "right" });
  write(`Ink Convention, ${PLANS[receipt.plan].name}`, left + 14, 400);
  write(amount, right - 14, 400, { align: "right" });
  line(420);
  write("Total paid", left + 14, 448, { size: 14, bold: true });
  write(amount, right - 14, 448, { size: 14, bold: true, align: "right" });

  write("Thank you! This is a receipt for your payment, not a GST tax invoice.", left, 500, muted);
  write(`Questions or a refund: ${site.contact.email}`, left, 517, muted);

  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="Ink-Convention-${number}.pdf"` });
  doc.pipe(res);
  doc.end();
}
