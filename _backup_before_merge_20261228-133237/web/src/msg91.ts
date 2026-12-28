/*
  MSG91's OTP widget. Its script adds sendOtp, retryOtp and verifyOtp to the
  page. It can only be started once per page load. Without a "captchaRenderId"
  it checks for robots in the background (hCaptcha), and only shows a puzzle
  when it isn't sure.
*/
type Callback = (value: unknown) => void;

declare global {
  interface Window {
    initSendOTP?: (settings: object) => void;
    hcaptcha?: unknown;
    getWidgetData?: () => { captchaValidations?: unknown; widgetMeta?: { captcha_type?: number } } | null | undefined;
    sendOtp?: (phone: string, done: Callback, failed: Callback) => void | Promise<void>;
    retryOtp?: (channel: null, done: Callback, failed: Callback, id?: string) => void;
    verifyOtp?: (otp: string, done: Callback, failed: Callback, id?: string) => void;
  }
}

let started: Promise<void> | undefined;
let requestId: string | undefined;

const waitUntil = (ready: () => boolean) =>
  new Promise<void>((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (!ready() && Date.now() - start < 15_000) return;
      clearInterval(timer);
      if (ready()) resolve();
      else reject(new Error("The OTP service didn’t load. Please refresh the page."));
    }, 100);
  });

export function startWidget(widgetId: string, tokenAuth: string): Promise<void> {
  started ??= (async () => {
    const script = document.createElement("script");
    script.src = "https://verify.msg91.com/otp-provider.js";
    document.head.append(script);
    await waitUntil(() => Boolean(window.initSendOTP));
    window.initSendOTP!({
      widgetId,
      tokenAuth,
      exposeMethods: true,
      success: () => {},
      failure: () => {},
    });
    await waitUntil(() => Boolean(window.sendOtp && window.verifyOtp && window.retryOtp));
    // An OTP sent before the check for robots is there would be refused.
    await waitUntil(() => {
      const widget = window.getWidgetData ? window.getWidgetData() : {};
      const needsCheck = widget?.captchaValidations && widget.widgetMeta?.captcha_type === 1;
      return Boolean(widget && (!needsCheck || window.hcaptcha));
    });
  })().catch((error) => {
    started = undefined;
    throw error;
  });
  return started;
}

/* The answers differ between versions, so look for a value by its name. */
function find(value: unknown, matches: (key: string, text: string) => boolean): string | undefined {
  if (typeof value === "string" && value.trim().startsWith("{")) {
    try {
      return find(JSON.parse(value), matches);
    } catch {
      return undefined;
    }
  }
  if (typeof value === "string") return matches("", value) ? value : undefined;
  if (typeof value !== "object" || value === null) return undefined;
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string" && matches(key, item)) return item;
    const nested = find(item, matches);
    if (nested) return nested;
  }
  return undefined;
}

const call = (run: (done: Callback, failed: Callback) => void | Promise<void>, fallback: string) =>
  new Promise<unknown>((resolve, reject) => {
    const end = run(resolve, (error) => {
      const message = (error as { message?: unknown } | null)?.message;
      reject(new Error(typeof message === "string" && message ? message : fallback));
    });
    // MSG91 says nothing when somebody closes the puzzle. It just stops.
    end?.then(() => reject(new Error("Please finish the security check, then tap Send OTP again.")), reject);
  });

const rememberRequest = (answer: unknown) => {
  requestId =
    find(answer, (key) => /^(reqId|req_id|requestId|request_id)$/.test(key)) ?? requestId;
};

export async function sendOtp(phone: string) {
  requestId = undefined;
  rememberRequest(
    await call((done, failed) => window.sendOtp!(phone, done, failed), "The OTP couldn’t be sent. Try again."),
  );
}

export async function resendOtp() {
  rememberRequest(
    await call(
      (done, failed) => void window.retryOtp!(null, done, failed, requestId),
      "The OTP couldn’t be sent. Try again.",
    ),
  );
}

/* Returns MSG91's token, which our server checks with MSG91. */
export async function verifyOtp(otp: string): Promise<string> {
  const answer = await call(
    (done, failed) => void window.verifyOtp!(otp, done, failed, requestId),
    "That OTP is wrong or too old.",
  );
  const token = find(answer, (_key, text) => /^[\w-]+\.[\w-]+\.[\w-]+$/.test(text));
  if (!token) throw new Error("That OTP didn’t work. Try again.");
  return token;
}
