/*
 * Kaara Workspace service worker, scoped to /admin/.
 *
 * - Share target: things shared from the phone arrive as a POST. The files are held in
 *   Cache Storage and the app opens /admin/shared?incoming=<id>, which uploads them.
 * - Push: shows notifications and opens the right page when one is tapped.
 * - Offline: page loads go to the network first; with no network a small offline page shows.
 *
 * Caches are named kaara-admin-* so the public site's clean-up leaves them alone.
 */
const VERSION = "kaara-admin-v1";
const SHARE_CACHE = "kaara-admin-share";
const OFFLINE_URL = "/admin/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll([OFFLINE_URL, "/admin-icons/icon-192.png"]))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith("kaara-admin-v") && key !== VERSION).map((key) => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});

async function holdShare(request) {
  const form = await request.formData();
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const cache = await caches.open(SHARE_CACHE);
  const files = form.getAll("files").filter((item) => item && typeof item === "object" && "size" in item && item.size > 0);
  const meta = {
    id,
    title: String(form.get("title") || ""),
    text: String(form.get("text") || ""),
    url: String(form.get("url") || ""),
    files: [],
    at: Date.now(),
  };
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const key = `/admin/__share/${id}/${index}`;
    meta.files.push({ key, name: file.name || `shared-${index + 1}`, type: file.type || "application/octet-stream", size: file.size });
    await cache.put(key, new Response(file, { headers: { "content-type": file.type || "application/octet-stream" } }));
  }
  await cache.put(`/admin/__share/${id}/meta`, new Response(JSON.stringify(meta), { headers: { "content-type": "application/json" } }));
  return Response.redirect(`/admin/shared?incoming=${id}`, 303);
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.method === "POST" && url.pathname === "/admin/share-target") {
    event.respondWith(
      holdShare(event.request).catch(() => Response.redirect("/admin/shared?incoming=failed", 303))
    );
    return;
  }

  if (event.request.method === "GET" && url.pathname.startsWith("/admin/__share/")) {
    event.respondWith(caches.open(SHARE_CACHE).then((cache) => cache.match(url.pathname)).then((hit) => hit || new Response("Gone", { status: 404 })));
    return;
  }

  if (event.request.mode === "navigate" && url.pathname.startsWith("/admin")) {
    event.respondWith(
      fetch(event.request).catch(async () => (await caches.match(OFFLINE_URL)) || new Response("You are offline.", { headers: { "content-type": "text/plain" } }))
    );
  }
});

self.addEventListener("message", (event) => {
  // The page tells us when it has uploaded a share, so the held files can go.
  if (event.data && event.data.type === "share-done" && event.data.id) {
    event.waitUntil(
      caches.open(SHARE_CACHE).then(async (cache) => {
        const keys = await cache.keys();
        await Promise.all(keys.filter((request) => new URL(request.url).pathname.startsWith(`/admin/__share/${event.data.id}/`)).map((request) => cache.delete(request)));
      })
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Kaara", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Kaara";
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, {
        body: data.body || "",
        icon: "/admin-icons/icon-192.png",
        badge: "/admin-icons/badge-96.png",
        tag: data.tag || undefined,
        renotify: Boolean(data.tag),
        data: { url: data.url || "/admin/notifications", id: data.id || null },
      });
      // Let open tabs refresh their bell.
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      clients.forEach((client) => client.postMessage({ type: "notification", id: data.id || null }));
      if ("setAppBadge" in self.navigator) self.navigator.setAppBadge().catch(() => undefined);
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/admin", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = clients.find((client) => new URL(client.url).pathname.startsWith("/admin"));
      if (open) {
        await open.focus();
        if ("navigate" in open) return open.navigate(target);
        return undefined;
      }
      return self.clients.openWindow(target);
    })()
  );
});
