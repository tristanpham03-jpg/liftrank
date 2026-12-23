// SBLift notifications. Only that: no caching and no fetch handler, so pages always come from the site.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Every push must show something: phones switch off notifications for sites that receive one silently.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data.json();
  } catch {}
  event.waitUntil(
    self.registration.showNotification(data.title || "SBLift", {
      body: data.body || "You have a new message",
      tag: data.tag || "message", // one per chat: the newest replaces the last
      renotify: true,
      icon: "/icons/icon-192.png",
      data: { url: data.url || "/community/messages" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let url = new URL((event.notification.data && event.notification.data.url) || "/community/messages", self.location.origin);
  if (url.origin !== self.location.origin) url = new URL("/community/messages", self.location.origin);
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window" });
      if (open) {
        try {
          await open.focus();
          if (await open.navigate(url.href)) return;
        } catch {}
      }
      await self.clients.openWindow(url.href);
    })(),
  );
});
