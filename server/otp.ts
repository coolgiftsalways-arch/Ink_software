import type { Config } from "./config.ts";
import { indianMobile } from "./phone.ts";

/* Works only with "npm run dev". */
export const TEST_CODE = "123456";

/* Every phone number in MSG91's answer. It has moved around over time. */
function phonesIn(value: unknown, found = new Set<string>(), depth = 0) {
  if (value === null || value === undefined || depth > 8) return found;
  if (typeof value === "object") {
    for (const item of Object.values(value)) phonesIn(item, found, depth + 1);
    return found;
  }
  const text = String(value).trim();
  if (/^[[{]/.test(text)) {
    try {
      return phonesIn(JSON.parse(text), found, depth + 1);
    } catch {
      return found;
    }
  }
  if (/^[+\d\s().-]+$/.test(text)) {
    const phone = indianMobile(text);
    if (phone) found.add(phone);
  }
  return found;
}

function tokenPayload(token: string): unknown {
  try {
    return JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
    );
  } catch {
    return null;
  }
}

/* True when MSG91 confirms that this token was issued for this number. */
export async function isPhoneProven(
  phone: string,
  proof: string,
  config: Config,
): Promise<boolean> {
  if (config.isDev) return proof === TEST_CODE;

  const response = await fetch(
    "https://api.msg91.com/api/v5/widget/verifyAccessToken",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        authkey: config.msg91.authKey,
      },
      body: JSON.stringify({ "access-token": proof }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  const answer = (await response.json().catch(() => null)) as {
    type?: string;
    success?: boolean;
  } | null;
  const accepted =
    response.ok &&
    answer !== null &&
    String(answer.type).toLowerCase() !== "error" &&
    answer.success !== false;
  if (!accepted) return false;

  // Only read the token itself after MSG91 has confirmed it.
  return phonesIn([answer, tokenPayload(proof)]).has(phone);
}
