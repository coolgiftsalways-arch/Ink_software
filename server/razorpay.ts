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

/* Problems at Razorpay go in the log. The artist gets a clear sentence. */
export async function ask<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error("Payment:", (error as Error).message);
    throw new HttpError(502, "The payment service isn’t answering. Please try again in a minute.");
  }
}
