// This worker never intercepts requests or caches application assets.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));

function localPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null;
  const url = new URL(value, self.location.origin);
  return url.origin === self.location.origin ? url : null;
}

self.addEventListener('push', event => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  const url = localPath(payload?.path);
  if (!url || typeof payload.title !== 'string' || typeof payload.id !== 'string') return;
  event.waitUntil(self.registration.showNotification(payload.title, {
    tag: payload.id,
    body: 'Open to see this update on Beezio.',
    icon: '/beezio-icon-192.png',
    data: { path: url.pathname + url.search + url.hash, id: payload.id },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = localPath(event.notification.data?.path);
  if (!url) return;
  url.searchParams.set('beezio_notice', event.notification.data.id);
  event.waitUntil(self.clients.openWindow(url.href));
});
