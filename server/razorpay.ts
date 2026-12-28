/* Talks to Razorpay. */
import { HttpError } from "./http.ts";
import type { Keys } from "./razorpay-keys.ts";

export class RazorpayError extends Error {
  constructor(readonly status: number, reason: string) {
    super(`Razorpay said ${status}: ${reason}`);
  }
}

export async function razorpay<T>({ keyId, keySecret }: Keys, path: string, body?: object): Promise<T> {
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const answer = (await response.json().catch(() => null)) as any;
  if (!response.ok) throw new RazorpayError(response.status, answer?.error?.description ?? "no reason");
  return answer as T;
}

/* The keys are wrong or were replaced, so trying again doesn't help. */
const isRefused = (error: unknown) => error instanceof RazorpayError && [401, 403].includes(error.status);

/* For the owner: what works with these keys, and Razorpay's reason if not.
   It only reads, so nothing is made or paid. */
export async function testKeys(keys: Keys) {
  const look = async (path: string, off: string) => {
    try {
      await razorpay(keys, `${path}?count=1`);
      return { isOk: true, reason: "" };
    } catch (error) {
      if (!(error instanceof RazorpayError)) {
        const { name, cause } = error as Error & { cause?: { code?: string } };
        return { isOk: false, reason: `The site can’t reach Razorpay (${cause?.code ?? name}). Try again in a few minutes. If it stays like this, ask your host if it blocks api.razorpay.com.` };
      }
      if (error.status === 401) return { isOk: false, reason: "Razorpay doesn’t accept these keys. Make a new key in Razorpay and save both parts here." };
      if (error.status >= 500) return { isOk: false, reason: "Razorpay has a problem itself. Try again later." };
      return { isOk: false, reason: `${off} ${error.message}` };
    }
  };
  const [once, automatic] = await Promise.all([
    look("/payment_links", "Check in Razorpay if Payment Links work in your account."),
    look("/subscriptions", "Turn on Subscriptions in Razorpay."),
  ]);
  return { once, automatic };
}

/* Problems at Razorpay go in the log. The artist gets a clear sentence. */
export async function ask<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error("Payment:", (error as Error).message);
    if (isRefused(error)) throw new HttpError(502, "Payments aren’t set up correctly at the moment. We have to fix this, so please try again later.");
    throw new HttpError(502, "The payment service isn’t answering. Please try again in a minute.");
  }
}
