/*
  Email from the owner's own mailbox, for example at Hostinger. The login is
  always the real mailbox. An alias can only be the sender.
*/
import { createTransport } from "nodemailer";

import type { Config } from "./config.ts";

export interface Mail { to: string; subject: string; text: string; html?: string }
export type SendMail = (login: Config["mail"], mail: Mail) => Promise<void>;

export const hasMail = ({ mail }: Config) => Boolean(mail.user && mail.password);

const open = ({ host, user, password }: Config["mail"]) =>
  createTransport({
    host,
    port: 465,
    secure: true,
    auth: { user, pass: password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

export const sendMail: SendMail = async (login, mail) => {
  const mailbox = open(login);
  try {
    await mailbox.sendMail({ from: { name: "Ink Convention", address: login.from || login.user }, ...mail });
  } finally {
    mailbox.close();
  }
};

/* When the server starts: does the mailbox accept the login? Sends nothing. */
export async function checkMailbox(login: Config["mail"]) {
  const mailbox = open(login);
  try {
    await mailbox.verify();
  } finally {
    mailbox.close();
  }
}

/* What went wrong, in words for the owner. Never the server's own text. */
export function mailProblem(error: unknown): string {
  const { code = "", responseCode = 0 } = error as { code?: string; responseCode?: number };
  if (code === "EAUTH") return "The mailbox doesn’t accept this email and password. MAIL_USER must be the main mailbox, not an alias.";
  if (code === "EENVELOPE" || responseCode === 553) return "The mailbox may not send from this sender address. MAIL_FROM must be one of its aliases.";
  if (["ETIMEDOUT", "ESOCKET", "ECONNECTION", "ECONNREFUSED", "EDNS"].includes(code)) return "The mail server isn’t answering. Try again in a minute.";
  return `The email couldn’t be sent (${code || responseCode || "unknown reason"}).`;
}
