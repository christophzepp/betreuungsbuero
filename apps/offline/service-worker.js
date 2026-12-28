// Generated allowlist/version is inserted by tools/build-offline.mjs. No case/API caching.
const CACHE = '__CACHE__';
const FILES = __FILES__;
async function valid(response, file) {
  if (!response?.ok) return false;
  const body = await response.clone().arrayBuffer();
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', body))].map(x => x.toString(16).padStart(2, '0')).join('');
  return digest === file.sha256;
}
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  try {
    for (const file of FILES) {
      const response = await fetch(file.url, { cache: 'no-store', credentials: 'omit', redirect: 'error' });
      if (!(await valid(response, file))) throw new Error('Offline program missing or hash mismatch');
      await cache.put(file.url, response);
    }
  } catch (error) { await caches.delete(CACHE); throw error; }
})()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event => {
  if (event.data?.type !== 'VERIFY_SHELL' || !event.ports[0]) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const ready = (await Promise.all(FILES.map(async file => valid(await cache.match(file.url), file)))).every(Boolean);
    event.ports[0].postMessage({ ready });
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.search) return;
  const path = url.pathname === '/aussendienst/' ? '/aussendienst/index.html' : url.pathname;
  const file = FILES.find(file => file.url === path);
  if (!file) return;
  // Missing cache entries fail visibly. Never replace a pinned file with an unchecked new build.
  event.respondWith((async () => {
    const response = await (await caches.open(CACHE)).match(path);
    return await valid(response, file) ? response : new Response('Offlineprogramm unvollständig. Bitte online erneut vorbereiten.', { status: 503 });
  })());
});
