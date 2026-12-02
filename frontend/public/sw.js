// Network-only pass-through Service Worker: enables native Desktop/Mobile browser install
// while guaranteeing every Vercel deployment update loads fresh without stale caches.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', () => {
  // Intentionally pass straight through to native browser network stack
});
