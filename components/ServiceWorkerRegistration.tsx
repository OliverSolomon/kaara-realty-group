"use client";

import { useEffect } from "react";

/**
 * Removes the old video-caching service worker from visitors' browsers.
 *
 * It broke video playback on iPhone and could serve stale files after a
 * deploy. Nothing is registered any more; any existing registration and its
 * caches are cleared. public/sw.js is a self-destroying stub that does the
 * same for browsers that update the worker before this code runs.
 */
export default function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) =>
        // The installable admin app registers its own worker under /admin/. Keep it.
        Promise.all(registrations.filter((r) => !new URL(r.scope).pathname.startsWith("/admin")).map((r) => r.unregister()))
      )
      .catch(() => {});

    if ("caches" in window) {
      caches
        .keys()
        .then((keys) => Promise.all(keys.filter((key) => !key.startsWith("kaara-admin")).map((key) => caches.delete(key))))
        .catch(() => {});
    }
  }, []);

  return null;
}
