// Service worker: lets the installed app open and score with no internet.
//
//   - The page itself (navigations): network first, so a new deploy shows up
//     right away; falls back to the cached copy when offline.
//   - Built files under /assets/ have content hashes in their names, so they
//     never change: cache first.
//   - Team logos from ESPN's image server: cache first once seen.
//
// The build fills in BUILD_FILES (every file Vite emits under /assets/) and
// VERSION (a hash of that list), so the first visit caches the whole app and
// each new deploy replaces the old caches. See precacheBuildFiles in
// vite.config.js. Unbuilt (dev) copies keep the defaults below.

const VERSION = 'dev';
const BUILD_FILES = [];
const SHELL = `scorebook-shell-${VERSION}`;
const RUNTIME = `scorebook-runtime-${VERSION}`;
const SHELL_FILES = ['/', '/index.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'];
const LOGO_HOST = 'a.espncdn.com';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll([...SHELL_FILES, ...BUILD_FILES]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== RUNTIME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok || response.type === 'opaque') {
    const cache = await caches.open(RUNTIME);
    cache.put(request, response.clone());
  }
  return response;
}

async function networkFirstPage(request) {
  try {
    const response = await fetch(request);
    const cache = await caches.open(SHELL);
    cache.put('/index.html', response.clone());
    return response;
  } catch {
    return (await caches.match('/index.html')) ?? (await caches.match('/')) ?? Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(networkFirstPage(request));
    return;
  }
  if (url.origin === self.location.origin && (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/'))) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (url.hostname === LOGO_HOST) {
    event.respondWith(cacheFirst(request).catch(() => Response.error()));
  }
});
