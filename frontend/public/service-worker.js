// BizTracker service worker.
//
// Strategy, deliberately conservative for a financial/business app:
//  - /api/* is NEVER cached — daily business, stock, and liter statement
//    data must always be fresh and correctly scoped to the logged-in user.
//  - Navigations (page loads) are network-first with a small offline page
//    as the fallback, so users never see a stale/blank shell.
//  - Hashed CRA build output under /static/ is cache-first (filenames change
//    on every deploy, so a cached copy can never go stale).
//  - Everything else same-origin (manifest, icons) is stale-while-revalidate.
//  - Cross-origin requests (Google Fonts, Font Awesome CDN) are left alone.
//
// Bump CACHE_VERSION on any change to this file's caching behavior so old
// caches are cleaned up on activate.
const CACHE_VERSION = 'v4';
const SHELL_CACHE = `biztracker-shell-${CACHE_VERSION}`;
const STATIC_CACHE = `biztracker-static-${CACHE_VERSION}`;
const CURRENT_CACHES = [SHELL_CACHE, STATIC_CACHE];

const OFFLINE_URL = '/offline.html';
const SHELL_URL = '/';
const PRECACHE_URLS = [OFFLINE_URL, SHELL_URL, '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch((error) => console.error('Service worker precache failed:', error))
  );
  // Do NOT call skipWaiting() here. The new worker waits until the app's
  // update banner asks it to (via postMessage), so we never yank an open
  // tab onto new code mid-session without the user's say-so.
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((name) => !CURRENT_CACHES.includes(name))
          .map((name) => caches.delete(name))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only ever intercept GET — never interfere with mutating API calls.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Leave cross-origin requests (fonts, icon CDN) to the network as-is.
  if (url.origin !== self.location.origin) return;

  // Business/financial/user data: always go to the network, never cache.
  if (url.pathname.startsWith('/api/')) return;

  // Page navigations: network-first. On success, keep a fresh copy of the
  // app shell so an offline reload/deep-link can still boot the real app
  // (which then shows its own offline-aware UI) instead of a dead end.
  // Only fall back to the static offline page if the shell was never cached
  // (e.g. offline on someone's very first-ever visit).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(SHELL_URL, clone));
          }
          return response;
        })
        .catch(() =>
          caches.match(SHELL_URL).then((cachedShell) => cachedShell || caches.match(OFFLINE_URL))
        )
    );
    return;
  }

  // Hashed, immutable build assets: cache-first.
  if (url.pathname.startsWith('/static/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // Everything else same-origin (manifest.json, icons): stale-while-revalidate.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
