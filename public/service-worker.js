// Keeps the files of the app, so that its window opens at once, and shows the start page while the app is off.
// Chats and answers are never kept here. They stay in the app itself.
importScripts('build/files.js');

const { version, files } = self.BUILD;
const PREFIX = 'app-';
const CACHE = PREFIX + version;
const PAGE = 'offline.html';
const START_FILES = [PAGE, 'offline.js', 'styles.css', 'icon.svg'];
/** A computer that is off does not answer at all, and a phone would wait for a minute. */
const LONGEST_WAIT_MS = 6000;

self.addEventListener('install', (event) => {
  const keep = async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(START_FILES.map((file) => new Request(file, { cache: 'reload' })));
    await cache.addAll(files);
    await self.skipWaiting();
  };
  event.waitUntil(keep());
});

self.addEventListener('activate', (event) => {
  const tidy = async () => {
    const names = await caches.keys();
    // The version before this one stays, because a window that is still open may need its files.
    const recent = names.filter((name) => name.startsWith(PREFIX)).slice(-2);
    await Promise.all(names.filter((name) => name !== CACHE && !recent.includes(name)).map((name) => caches.delete(name)));
    await self.clients.claim();
  };
  event.waitUntil(tidy());
});

async function openPage(request) {
  try {
    return await fetch(request, { signal: AbortSignal.timeout(LONGEST_WAIT_MS) });
  } catch {
    return (await caches.match(PAGE)) ?? Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  const file = pathname.slice(1);
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  // The name of these files changes with their content, so a kept one is always right.
  else if (/^build\/.+-[A-Z0-9]{8}\.(js|css)$/.test(file)) event.respondWith(caches.match(request).then((kept) => kept ?? fetch(request)));
  else if (START_FILES.includes(file)) event.respondWith(fetch(request).catch(async () => (await caches.match(request)) ?? Response.error()));
});

// Wake-up calls carry no text, so the app itself is asked what happened.
self.addEventListener('push', (event) => {
  const show = async () => {
    const notice = await fetch('/api/notice', { headers: { 'x-harness': '1' } })
      .then((response) => (response.ok ? response.json() : undefined))
      .catch(() => undefined);
    await self.registration.showNotification(notice?.title ?? 'Local AI Agent needs you', {
      body: notice?.body ?? 'Open the app to see what happened.',
      tag: 'local-ai-agent',
      icon: 'icons/192.png',
    });
  };
  event.waitUntil(show());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const open = async () => {
    const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const page = pages[0];
    if (page) await page.focus();
    else await self.clients.openWindow('/');
  };
  event.waitUntil(open());
});
