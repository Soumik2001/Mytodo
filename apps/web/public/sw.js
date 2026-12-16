// Service worker for notifications. It runs in the browser's background, so a notification can
// be shown, and answered, when no Mytodo tab is in front or even open.
//
// Two things ask it to show a notification, with the same data shape:
//   a push from the API (the app is not open), and
//   a message from an open page that is in a background tab.
// data: { title, body, url, message?: { id, teamId, chat } }
// `message` marks a chat message: those get Reply and Mark as read, and all the messages of one
// conversation share one notification instead of stacking up.

const ICON = "/icon-192.png";

self.addEventListener("install", () => self.skipWaiting()); // a new version takes over at once
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

function show(data) {
  const message = data.message;
  return self.registration.showNotification(data.title || "Mytodo", {
    body: data.body || "",
    icon: ICON,
    badge: ICON,
    timestamp: Date.now(),
    ...(message
      ? {
          tag: `chat-${message.teamId}-${message.chat}`, // one notification per conversation
          renotify: true, // still alert again when a new message replaces the old one
          actions: [
            // Browsers that support typing in a notification show a text box; others show a
            // plain Reply button, which opens the conversation instead.
            { action: "reply", type: "text", title: "Reply", placeholder: "Type a reply" },
            { action: "read", title: "Mark as read" },
          ],
        }
      : {}),
    data: { url: data.url || "/", message },
  });
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(show(data));
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "notify") event.waitUntil(show(event.data.data));
});

// The sign-in cookie goes along, so the API knows who is replying.
function post(path, body) {
  return fetch(`/api${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    credentials: "include",
  }).then((res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  });
}

async function openApp(url, message) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const existing = windows.find((w) => new URL(w.url).origin === self.location.origin);
  if (existing) {
    // An open tab is told where to go, which keeps what the user had there (no reload).
    await existing.focus();
    existing.postMessage({ type: "open", url, message });
    return;
  }
  // No tab: open one, with the conversation in the address for the app to pick up.
  await self.clients.openWindow(message ? `${url}#chat=${message.teamId}:${message.chat}` : url);
}

self.addEventListener("notificationclick", (event) => {
  const { url, message } = event.notification.data || {};
  event.notification.close();

  if (message && event.action === "reply" && event.reply) {
    event.waitUntil(
      post("/messages", { to: message.chat, text: event.reply, teamId: message.teamId })
        .then(() => post("/messages/read", { chat: message.chat, messageId: message.id, teamId: message.teamId }))
        .catch(() =>
          self.registration.showNotification("Reply not sent", {
            body: "Open Mytodo to send it. You may need to sign in again.",
            icon: ICON,
            data: { url: "/chat", message },
          })
        )
    );
    return;
  }
  if (message && event.action === "read") {
    event.waitUntil(
      post("/messages/read", { chat: message.chat, messageId: message.id, teamId: message.teamId }).catch(() => {})
    );
    return;
  }
  // Only the path and query are kept, so a notification can never send the app to another site.
  const target = new URL(url || "/", self.location.origin);
  event.waitUntil(openApp(target.pathname + target.search, message));
});
