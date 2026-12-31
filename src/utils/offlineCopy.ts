const CACHE_NAME = 'rogue-descent:offline';

async function refreshOfflineCopy(): Promise<void> {
  const page = await fetch('/', { cache: 'no-cache' });
  if (!page.ok) return;

  // Vite writes root-relative script and stylesheet URLs into the built HTML.
  const html = await page.clone().text();
  const assetLinks = html.matchAll(/\s(?:href|src)\s*=\s*["'](\/assets\/[^"'\s]+)["']/g);
  const assets = new Set(Array.from(assetLinks, (match) => match[1]));
  const cache = await caches.open(CACHE_NAME);
  const entries = await cache.keys();
  const kept = new Map(entries.map((request) => {
    const { pathname, search } = new URL(request.url);
    return [pathname + search, request];
  }));
  const missing = [...assets].filter((asset) => !kept.has(asset));

  // addAll stores the batch atomically. The old page stays usable until the new
  // page and all its files have been stored.
  if (missing.length) await cache.addAll(missing);
  try {
    await cache.put('/', page);
  } catch (error) {
    await Promise.all(missing.map((asset) => cache.delete(asset, { ignoreVary: true })));
    throw error;
  }

  for (const [path, request] of kept) {
    if (path.startsWith('/assets/') && !assets.has(path)) {
      await cache.delete(request, { ignoreVary: true });
    }
  }
}

export async function keepOfflineCopy(): Promise<void> {
  try {
    if (!globalThis.navigator?.serviceWorker || !globalThis.caches || navigator.onLine === false) return;
    await navigator.serviceWorker.register('/sw.js');
    // Keep visits in different tabs from pruning each other's updates.
    if (navigator.locks) await navigator.locks.request(CACHE_NAME, refreshOfflineCopy);
    else await refreshOfflineCopy();
  } catch {
    // Registration, the network and storage are all optional for starting a game.
  }
}
