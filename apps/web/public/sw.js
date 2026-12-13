// Service worker for push notifications. It runs in the browser's background, so a
// notification can be shown when no Mytodo tab is open.

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Mytodo", {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/" },
    })
  );
});

// Clicking a notification focuses an open Mytodo tab and takes it to the right page,
// or opens a new tab if there is none.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const existing = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (!existing) return self.clients.openWindow(url);
      await existing.focus();
      return existing.navigate(url).catch(() => self.clients.openWindow(url));
    })
  );
});
