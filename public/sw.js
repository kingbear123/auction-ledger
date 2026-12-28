const CACHE_NAME = 'auction-ledger-shell-v12';
const PRECACHE_URLS = ['/', '/manifest.json', '/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Never intercept cross-origin APIs (Firebase Auth, Firestore, Google Drive, Daum Postcode)
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Network-first for HTML navigations so users always get fresh deploys
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((resp) => {
          if (resp && resp.status === 200) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => undefined);
          }
          return resp;
        })
        .catch(() =>
          caches.match('/').then((rootCached) => {
            if (rootCached) return rootCached;
            return caches.match(request).then(
              (reqCached) =>
                reqCached ||
                new Response(
                  '<!doctype html><html lang="ko"><meta charset="utf-8"><title>오프라인 — 부동산 장부</title><body style="font-family:sans-serif;padding:32px;text-align:center"><h2>인터넷 연결이 필요합니다</h2><p>네트워크를 다시 연결한 뒤 새로고침해 주세요.</p></body></html>',
                  { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
                )
            );
          })
        )
    );
    return;
  }

  // Stale-while-revalidate for local static assets (/assets/*, /icons/*)
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/icon.svg'
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((resp) => {
            if (resp && resp.status === 200) {
              const copy = resp.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
            }
            return resp;
          })
          .catch(() => cached || new Response('', { status: 504 }));
        return cached || networkFetch;
      })
    );
  }
});
