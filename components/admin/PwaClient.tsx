"use client";

import { useEffect } from "react";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

declare global {
  interface Window {
    __kaaraInstall?: InstallPrompt | null;
  }
}

/** Registers the admin service worker and keeps the install prompt for the Account page. */
export default function PwaClient() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/admin-sw.js", { scope: "/admin/" }).catch((error) => console.warn("Service worker failed:", error));

    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "notification") window.dispatchEvent(new CustomEvent("kaara:notification"));
    };
    navigator.serviceWorker.addEventListener("message", onMessage);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      window.__kaaraInstall = event as InstallPrompt;
      window.dispatchEvent(new CustomEvent("kaara:installable"));
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const onInstalled = () => {
      window.__kaaraInstall = null;
      window.dispatchEvent(new CustomEvent("kaara:installable"));
    };
    window.addEventListener("appinstalled", onInstalled);

    // Clear the home-screen badge whenever the app is in front.
    const clearBadge = () => {
      if (document.visibilityState === "visible" && "clearAppBadge" in navigator) (navigator as Navigator & { clearAppBadge: () => Promise<void> }).clearAppBadge().catch(() => undefined);
    };
    clearBadge();
    document.addEventListener("visibilitychange", clearBadge);

    return () => {
      navigator.serviceWorker.removeEventListener("message", onMessage);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      document.removeEventListener("visibilitychange", clearBadge);
    };
  }, []);
  return null;
}

const urlBase64ToUint8Array = (base64: string) => {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
};

export async function pushState(): Promise<"unsupported" | "denied" | "on" | "off"> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const registration = await navigator.serviceWorker.getRegistration("/admin/");
  const subscription = await registration?.pushManager.getSubscription();
  return subscription ? "on" : "off";
}

export async function enablePush() {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) throw new Error("Push is not configured on the server yet.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notifications were not allowed. You can allow them in your browser's site settings.");
  const registration = (await navigator.serviceWorker.getRegistration("/admin/")) ?? (await navigator.serviceWorker.register("/admin-sw.js", { scope: "/admin/" }));
  await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }));
  const response = await fetch("/api/admin/notifications", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ op: "subscribe", subscription: subscription.toJSON() }),
  });
  if (!response.ok) throw new Error("This device could not be registered for notifications.");
}

export async function disablePush() {
  const registration = await navigator.serviceWorker.getRegistration("/admin/");
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  await fetch("/api/admin/notifications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "unsubscribe", endpoint: subscription.endpoint }) });
  await subscription.unsubscribe();
}
