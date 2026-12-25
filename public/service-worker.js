// Shows the start page when the app is opened while the server is off. Nothing else is stored, so updates show at once.
const CACHE = 'offline-2';
const PAGE = 'offline.html';
const FILES = [PAGE, 'offline.js', 'styles.css', 'icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { mode, url } = event.request;
  if (mode === 'navigate') event.respondWith(fetch(event.request).catch(() => caches.match(PAGE)));
  else if (FILES.includes(new URL(url).pathname.slice(1))) event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});
