/* LostLink Service Worker — Privacy-Safe PWA Caching
 *
 * SECURITY INVARIANT:
 * - Caches ONLY immutable static build assets (/_next/static/*), public icons, and /offline.
 * - NEVER caches /api/* responses, authenticated HTML pages, private student records,
 *   messages, ownership evidence, administrative dashboards, or signed private storage URLs.
 */

const CACHE_VERSION = 'lostlink-static-v1';
const PRECACHE_URLS = ['/offline', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(PRECACHE_URLS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (!event.data || typeof event.data !== 'object') return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data.type === 'CLEAR_USER_CACHE') {
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
        )
    );
  }
});

function isSafeStaticAsset(url) {
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith('/_next/static/')) return true;
  if (url.pathname.startsWith('/icons/')) return true;
  if (url.pathname === '/offline') return true;
  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // STRICTLY NEVER CACHE API routes, auth routes, or external storage signed URLs
  if (url.pathname.startsWith('/api/') || url.origin !== self.location.origin) {
    return;
  }

  // Immutable static assets: cache-first
  if (isSafeStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response && response.status === 200 && response.type === 'basic') {
              const copy = response.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
      )
    );
    return;
  }

  // HTML page navigations: strictly network-first (never serve stale authenticated pages),
  // falling back cleanly to /offline only when the network is unavailable.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match('/offline').then(
          (offlinePage) =>
            offlinePage ||
            new Response(
              '<!doctype html><html><body style="font-family:sans-serif;padding:2rem;text-align:center;"><h1>You are offline</h1><p>Reconnect to the internet to browse reports or submit items on LostLink.</p></body></html>',
              { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
            )
        )
      )
    );
  }
});

// Privacy-safe Web Push listener (never renders sensitive ownership details on lock screens)
self.addEventListener('push', (event) => {
  let payload = {
    title: 'LostLink Campus Update',
    body: 'You have a new campus recovery update. Open LostLink to view details securely.',
    url: '/notifications',
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed.title === 'string') payload.title = parsed.title.slice(0, 80);
      if (parsed && typeof parsed.body === 'string') payload.body = parsed.body.slice(0, 140);
      if (parsed && typeof parsed.url === 'string' && parsed.url.startsWith('/')) {
        payload.url = parsed.url;
      }
    }
  } catch {
    // Keep safe generic text
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: payload.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/notifications';
  event.waitUntil(self.clients.openWindow(targetUrl));
});
