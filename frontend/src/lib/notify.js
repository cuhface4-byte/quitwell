// Browser Notification + Web Push helpers
import { api } from "./api";

const REMINDER_KEY = "quitwell_reminder";

export function registerSW() {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }
}

export function getNotifPermission() {
  if (!("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export async function requestNotifPermission() {
  if (!("Notification" in window)) return "unsupported";
  return await Notification.requestPermission();
}

export function loadReminder() {
  try { return JSON.parse(localStorage.getItem(REMINDER_KEY) || "null"); } catch { return null; }
}

export function saveReminder(prefs) {
  localStorage.setItem(REMINDER_KEY, JSON.stringify(prefs));
  scheduleNextReminder();
}

let _timer = null;
export function scheduleNextReminder() {
  if (_timer) { clearTimeout(_timer); _timer = null; }
  const prefs = loadReminder();
  if (!prefs?.enabled) return;
  if (getNotifPermission() !== "granted") return;
  const now = new Date();
  const target = new Date();
  target.setHours(prefs.hour || 9, 0, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  const delay = target.getTime() - now.getTime();
  _timer = setTimeout(() => {
    try {
      new Notification("QuitWell · daily check-in", {
        body: "One block at a time. Time to log how today's going.",
        icon: "/favicon.ico",
        tag: "quitwell-daily",
      });
    } catch {/* ignore */}
    scheduleNextReminder();
  }, delay);
}

/* ---------- Web Push (VAPID) ---------- */
function urlB64ToUint8Array(b64) {
  const padding = "=".repeat((4 - (b64.length % 4)) % 4);
  const base64 = (b64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
  return out;
}

export function pushSupported() {
  return "serviceWorker" in navigator && "PushManager" in window;
}

export async function getPushSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return await reg.pushManager.getSubscription();
}

export async function enableWebPush() {
  if (!pushSupported()) throw new Error("Push not supported in this browser");
  const perm = await requestNotifPermission();
  if (perm !== "granted") throw new Error("Notification permission denied");

  const { data } = await api.get("/push/vapid-public-key");
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlB64ToUint8Array(data.public_key),
    });
  }
  const raw = sub.toJSON();
  await api.post("/push/subscribe", {
    endpoint: raw.endpoint,
    keys: { auth: raw.keys.auth, p256dh: raw.keys.p256dh },
  });
  return sub;
}

export async function disableWebPush() {
  const sub = await getPushSubscription();
  if (sub) {
    const ep = sub.endpoint;
    await sub.unsubscribe();
    try { await api.post("/push/unsubscribe", { endpoint: ep }); } catch {/* ignore */}
  }
}

export async function sendTestPush() {
  const { data } = await api.post("/push/test");
  return data;
}
