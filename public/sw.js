// Keep this cache name in sync with src/utils/offlineCopy.ts. If the game needs
// a file outside /assets/, add it to both the saved copy and the worker routing.
const CACHE_NAME = 'rogue-descent:offline';

async function matchCopy(request) {
  try {
    return await caches.match(request, { cacheName: CACHE_NAME, ignoreVary: true });
  } catch {
    // Cache storage can be unavailable even after the worker registers.
    return undefined;
  }
}

async function openPage(request) {
  try {
    return await fetch(request, { cache: 'no-cache' });
  } catch (error) {
    const page = await matchCopy('/');
    if (page) return page;
    throw error;
  }
}

async function openAsset(request) {
  return (await matchCopy(request)) ?? fetch(request);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;

  if (request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(openPage(request));
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(openAsset(request));
  }
});
