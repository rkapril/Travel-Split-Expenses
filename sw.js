const CACHE_NAME = 'roamledger-static-v47';
const PRECACHE = ['./', './index.html', './styles.css', './manifest.webmanifest', './icons/icon.svg'];

function networkFirst(request, { updateCache = true } = {}) {
  return fetch(request, { cache: 'no-store' })
    .then((response) => {
      if (updateCache && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    })
    .catch(() => caches.match(request));
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const u = new URL(event.request.url);
  if (event.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/api/')) return;

  const path = u.pathname;
  const isAppJs = path.includes('/js/app/');
  const isCritical =
    isAppJs ||
    path.endsWith('/index.html') ||
    path.endsWith('/sw.js') ||
    path.endsWith('/styles.css') ||
    path.endsWith('/manifest.webmanifest');

  if (isCritical) {
    event.respondWith(networkFirst(event.request));
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => cached || networkFirst(event.request)),
  );
});