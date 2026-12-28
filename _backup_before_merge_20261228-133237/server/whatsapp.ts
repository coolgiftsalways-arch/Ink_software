import type { Config } from "./config.ts";

export type SendResult =
  | { status: "sent" }
  | { status: "failed"; reason: "rejected" | "unconfirmed" }
  | { status: "retry" }; // Certainly not sent. Safe to try again.

const NOT_CONNECTED = ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"];

/* Sends an approved WhatsApp template through Interakt. */
export async function sendTemplate(
  config: Config,
  message: { id: string; phone: string; template: string; values: string[] },
): Promise<SendResult> {
  let response: Response;
  try {
    response = await fetch("https://api.interakt.ai/v1/public/message/", {
      method: "POST",
      headers: {
        Authorization: `Basic ${config.interakt.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        countryCode: "+91",
        phoneNumber: message.phone.slice(2),
        callbackData: message.id,
        type: "Template",
        template: {
          name: message.template,
          languageCode: "en",
          bodyValues: message.values,
        },
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const code = (error as { cause?: { code?: string } }).cause?.code ?? "";
    // A timeout may still have been delivered, so never send that one again.
    return NOT_CONNECTED.includes(code)
      ? { status: "retry" }
      : { status: "failed", reason: "unconfirmed" };
  }

  if ([429, 503].includes(response.status)) return { status: "retry" };
  const answer = (await response.json().catch(() => null)) as {
    result?: boolean;
    message?: string;
  } | null;
  if (response.ok && answer?.result !== false) return { status: "sent" };
  if (response.status >= 500) return { status: "failed", reason: "unconfirmed" };
  console.error(`Interakt refused ${message.template}:`, response.status, answer?.message);
  return { status: "failed", reason: "rejected" };
}
