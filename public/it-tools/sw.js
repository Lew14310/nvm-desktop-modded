// Neutralized service worker.
//
// The upstream it-tools build ships a Workbox precache SW whose
// NavigationRoute answers EVERY navigation under /it-tools/ with a cached
// HTML (no denylist). Once a stale copy of the host app's index.html lands
// in that precache, the iframe renders the host app inside itself forever.
// This build is embedded locally, so offline caching is useless anyway.
//
// This stub replaces sw.js byte-for-byte so the browser picks up the update,
// wipes the old precache, then stays out of the way: no fetch handler means
// every request goes straight to the network and nothing is cached again.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});
