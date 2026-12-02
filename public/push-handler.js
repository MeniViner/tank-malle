/* Web Push for טנק מלא. Imported into the generated service worker (vite.config.ts → workbox.importScripts).
 * The sender includes category-specific fallback copy for an incomplete notification. */
const notificationText = value => typeof value === 'string' && value.trim() ? value : '';
function notificationPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/notifications';
  try {
    const url = new URL(value, self.location.origin);
    if (url.origin === self.location.origin) return url.pathname + url.search + url.hash;
  } catch { /* Use the notifications list. */ }
  return '/notifications';
}
self.addEventListener('push', (event) => {
  let message = {};
  try { message = event.data ? event.data.json() : {}; } catch { message = { body: event.data ? event.data.text() : '' }; }
  if (!message || typeof message !== 'object') message = {};
  const title = notificationText(message.title) || notificationText(message.categoryTitle) || 'טנק מלא';
  event.waitUntil(self.registration.showNotification(title, {
    body: notificationText(message.body) || notificationText(message.categoryBody),
    tag: typeof message.tag === 'string' ? message.tag : undefined,
    data: { url: notificationPath(message.url) },
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    lang: 'he',
    dir: 'rtl',
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(notificationPath(event.notification.data?.url), self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue;
      // navigate() works only on a window this worker controls (not one opened before it took
      // over); when it is refused, open the page instead of leaving the user where they were.
      await client.focus().catch(() => {});
      try {
        if (!('navigate' in client)) throw new Error('no navigate');
        await client.navigate(url);
      } catch {
        await self.clients.openWindow(url);
      }
      return;
    }
    await self.clients.openWindow(url);
  })());
});
