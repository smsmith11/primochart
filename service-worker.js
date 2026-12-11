const CACHE_PREFIX = `primochart:${self.registration.scope}:`;
// Bump this version when releasing changes to the cached app shell.
const CACHE_NAME = `${CACHE_PREFIX}7`;
const launchURL = new URL(self.registration.scope);
const shell = new URL("index.html", launchURL);
const assets = new Set([
  "./index.html",
  "./styles.css",
  "./app.js",
  "./domain.js",
  "./storage.js",
  "./firebase-auth.js",
  "./firebase-config.js",
  "./manifest.webmanifest",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
].map(path => new URL(path, launchURL).href));

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll([...assets].map(url => new Request(url, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isAppPage = request.mode === "navigate" && url.origin === launchURL.origin &&
    (url.pathname === launchURL.pathname || url.pathname === shell.pathname);
  if (!isAppPage && !assets.has(url.href)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    return await cache.match(isAppPage ? shell.href : request) ?? await fetch(request);
  })());
});

self.addEventListener("message", event => {
  if (event.data !== "offline-status" || event.ports.length !== 1) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const missing = (await Promise.all([...assets].map(async url => (await cache.match(url)) ? null : url))).filter(Boolean);
    if (missing.length) await cache.addAll(missing.map(url => new Request(url, { cache: "reload" })));
    event.ports[0].postMessage(true);
  })().catch(() => event.ports[0].postMessage(false)));
});
