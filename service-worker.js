// Keep this URL available so older installations can retire their app-shell cache.
self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const prefix = `primochart:${self.registration.scope}:`;
    try {
      const names = await caches.keys();
      await Promise.all(names.filter(name => name.startsWith(prefix)).map(name => caches.delete(name)));
    } finally {
      await self.registration.unregister();
    }
  })());
});
