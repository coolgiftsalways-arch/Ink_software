import { api } from "./api.ts";

export type AlertState = "unsupported" | "needs_home_screen" | "denied" | "off" | "on";

const isIos = () => /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia("(display-mode: standalone)").matches;

interface Settings {
  publicKey: string;
  address: string | null;
}

const worker = () => navigator.serviceWorker.register("/sw.js");

export async function alertState(): Promise<AlertState> {
  const { publicKey, address } = await api<Settings>("/alerts");
  if (!publicKey) return "unsupported";
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
    return isIos() && !isInstalled() ? "needs_home_screen" : "unsupported";
  }
  if (Notification.permission === "denied") return "denied";
  const found = await (await navigator.serviceWorker.getRegistration("/sw.js"))?.pushManager.getSubscription();
  return address && found?.endpoint === address ? "on" : "off";
}

/* Has to follow a tap: browsers only ask for permission then. */
export async function turnOnAlerts(): Promise<AlertState> {
  if ((await Notification.requestPermission()) !== "granted") return "denied";
  const { publicKey } = await api<Settings>("/alerts");
  await worker();
  const { pushManager } = await navigator.serviceWorker.ready;
  const old = await pushManager.getSubscription();
  await old?.unsubscribe(); // It may have been made with another key
  const { endpoint, keys } = (await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })).toJSON();
  await api("/alerts", { method: "POST", body: { kind: "web", address: endpoint, keys } });
  await api("/alerts/test", { method: "POST" });
  return "on";
}

export async function turnOffAlerts(): Promise<AlertState> {
  await api("/alerts", { method: "DELETE" });
  const found = await (await navigator.serviceWorker.getRegistration("/sw.js"))?.pushManager.getSubscription();
  await found?.unsubscribe();
  return "off";
}
