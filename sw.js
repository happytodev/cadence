// Cadence — service worker.
//
// Network first, cache as the fallback: a visitor who is online always gets the files
// that were just deployed (a cache-first rule once left a browser with a new HTML and an
// old app.js, and the app rendered nothing). Offline, the cached copy takes over.
// Bump CACHE when you ship new files: the previous cache is dropped on activate.
const CACHE = 'cadence-v1.0.1';
const ASSETS = [
  './',
  './index.html',
  './docs.html',
  './css/styles.css',
  './js/app.js',
  './js/trophies.js',
  './js/i18n.js',
  './js/qrcode.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // cache: 'reload' bypasses the browser's HTTP cache: the new cache must hold
      // the files as deployed now, not the copy the browser remembered.
      .then((cache) => Promise.all(ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // navigations: network, then the cached shell
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // assets: network first (fresh deploy wins), cache as the offline fallback
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
  );
});
