/* LostLink Service Worker — Privacy-Safe, Form-Safe & Deployment-Safe PWA Caching
 *
 * SECURITY & RELIABILITY INVARIANTS (A-11):
 * - Caches ONLY public static icons (/icons/*) and the self-contained /offline.html document.
 * - NEVER caches /_next/static/* JavaScript/CSS chunks inside the Service Worker
 *   (Next.js + Vercel CDN already serve hashed chunks with immutable HTTP caching).
 * - NEVER caches /api/* responses, App Router RSC payloads (RSC: 1 / _rsc=),
 *   authenticated HTML pages, private student records, messages, ownership evidence,
 *   administrative dashboards, or signed private storage URLs.
 * - NEVER calls self.skipWaiting() unconditionally during install — waits cleanly until
 *   PwaManager sends { type: 'SKIP_WAITING' } so active student forms are never interrupted.
 */

const CACHE_VERSION = 'lostlink-static-v3';
const OFFLINE_FALLBACK_URL = '/offline.html';
const PRECACHE_URLS = [
  OFFLINE_FALLBACK_URL,
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];

function isSafeStaticIconOrOffline(url) {
  if (url.origin !== self.location.origin) return false;
  if (url.pathname === OFFLINE_FALLBACK_URL) return true;
  if (url.pathname.startsWith('/icons/')) return true;
  return false;
}

function isCacheablePublicResponse(response) {
  if (!response || response.status !== 200 || response.type !== 'basic') {
    return false;
  }
  const cacheControl = (response.headers.get('Cache-Control') || '').toLowerCase();
  if (cacheControl.includes('private') || cacheControl.includes('no-store')) {
    return false;
  }
  return true;
}

async function sanitizeStaticCache() {
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)));

  try {
    const cache = await caches.open(CACHE_VERSION);
    const requests = await cache.keys();
    await Promise.all(
      requests.map((req) => {
        const reqUrl = new URL(req.url);
        if (!isSafeStaticIconOrOffline(reqUrl)) {
          return cache.delete(req);
        }
        return Promise.resolve(false);
      })
    );
  } catch {
    // Ignore cache inspection issues
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => {})
  );
  // Deliberately omit self.skipWaiting() here so open forms are never forcibly reloaded mid-edit.
});

self.addEventListener('activate', (event) => {
  event.waitUntil(sanitizeStaticCache().then(() => self.clients.claim()));
});

self.addEventListener('message', (event) => {
  if (!event.data || typeof event.data !== 'object') return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data.type === 'CLEAR_USER_CACHE') {
    event.waitUntil(sanitizeStaticCache());
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // STRICTLY NEVER INTERCEPT API routes, Next.js build chunks, RSC flight payloads,
  // authenticated header requests, range requests, or cross-origin URLs.
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/_next/') ||
    url.searchParams.has('_rsc') ||
    request.headers.get('RSC') === '1' ||
    request.headers.get('Next-Router-Prefetch') === '1' ||
    request.headers.has('Authorization') ||
    request.headers.has('Range')
  ) {
    return;
  }

  // Public PWA icons & self-contained /offline.html: stale-while-revalidate
  if (isSafeStaticIconOrOffline(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (isCacheablePublicResponse(response)) {
              const copy = response.clone();
              caches
                .open(CACHE_VERSION)
                .then((cache) => cache.put(request, copy))
                .catch(() => {});
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  // HTML page navigations: strictly network-first (never store authenticated HTML),
  // falling back cleanly to self-contained /offline.html when the network is unreachable.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match(OFFLINE_FALLBACK_URL).then(
          (offlinePage) =>
            offlinePage ||
            new Response(
              '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>You are offline | lostlink.</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F5F3EB;color:#171C19;font-family:system-ui,sans-serif;padding:24px;text-align:center;"><main style="max-width:420px;background:#fff;border:1px solid #D7DFD4;border-radius:16px;padding:28px;"><h1 style="margin:0 0 10px;font-size:24px;">You are offline</h1><p style="margin:0 0 18px;color:#4B5D53;line-height:1.5;">Reconnect to campus Wi-Fi or mobile data to browse reports or submit items on LostLink.</p><button onclick="location.reload()" style="min-height:44px;padding:10px 20px;border-radius:12px;border:0;background:#163D30;color:#fff;font-weight:600;cursor:pointer;">Try again</button></main></body></html>',
              { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
            )
        )
      )
    );
  }
});

function isSafeInternalPath(candidate) {
  return (
    typeof candidate === 'string' &&
    candidate.startsWith('/') &&
    !candidate.startsWith('//') &&
    !candidate.startsWith('/\\')
  );
}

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
      if (parsed && isSafeInternalPath(parsed.url)) {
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
  const rawUrl = event.notification.data && event.notification.data.url;
  const targetUrl = isSafeInternalPath(rawUrl) ? rawUrl : '/notifications';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            if ('navigate' in client) {
              return client.navigate(targetUrl).then((navigated) => (navigated || client).focus());
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
