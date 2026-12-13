// Browser side of push notifications: the service worker in public/sw.js shows them,
// and this file turns the subscription on and off.
import { api } from "@/lib/api";

export type PushState =
  | "unsupported" // this browser, or a page that is not https/localhost, cannot do push
  | "blocked" // the user chose "Block" in the browser; only they can undo that in site settings
  | "off"
  | "on";

const supported = () =>
  typeof window !== "undefined" &&
  window.isSecureContext &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js");
}

export async function pushState(): Promise<PushState> {
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const existing = await navigator.serviceWorker.getRegistration("/");
  const subscription = await existing?.pushManager.getSubscription();
  return subscription && Notification.permission === "granted" ? "on" : "off";
}

/** Asks the browser for permission (it shows its own prompt) and registers this browser with the API. */
export async function enablePush(): Promise<PushState> {
  if (!supported()) return "unsupported";
  if ((await Notification.requestPermission()) !== "granted") {
    return Notification.permission === "denied" ? "blocked" : "off";
  }
  const { publicKey } = await api<{ publicKey: string }>("/push/key");
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const subscription =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }));
  await api("/push/subscribe", { method: "POST", body: subscription.toJSON() });
  return "on";
}

/** Stops push for this browser. Also called on sign-out, so a signed-out browser gets nothing. */
export async function disablePush(): Promise<void> {
  if (!supported()) return;
  const existing = await navigator.serviceWorker.getRegistration("/");
  const subscription = await existing?.pushManager.getSubscription();
  if (!subscription) return;
  await api("/push/unsubscribe", { method: "POST", body: { endpoint: subscription.endpoint } }).catch(() => {});
  await subscription.unsubscribe();
}

/**
 * For when the app is open in a tab the user is not looking at: show a system notification
 * through the service worker. Returns false if that is not possible, so the caller can toast.
 */
export async function notifyInBackground(title: string, body: string, url: string): Promise<boolean> {
  if (!supported() || !document.hidden || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.getRegistration("/");
  if (!reg) return false;
  await reg.showNotification(title, { body, icon: "/icon-192.png", data: { url } });
  return true;
}
