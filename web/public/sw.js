/* Shows alerts for artists, also when the site is closed. It keeps no copies
   of pages, so an update of the site is always seen at once. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const { title, body, url, tag } = event.data?.json() ?? { title: "Ink Convention", body: "", url: "/enquiries", tag: "news" };
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, icon: "/icon-192.png", badge: "/badge.png", data: { url } }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? "/enquiries", self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window" });
      const open = windows.find((client) => /^\/(enquiries|inbox|calendar|my-page|settings|stats|clients|reviews)/.test(new URL(client.url).pathname));
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      return open.navigate(url);
    })(),
  );
});
