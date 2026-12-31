import { afterEach, expect, it, vi } from 'vitest';
import workerSource from '../../../public/sw.js?raw';
import { keepOfflineCopy } from '../offlineCopy';

const CACHE_NAME = 'rogue-descent:offline';
const ORIGIN = 'https://game.example';
const OLD_SCRIPT = '/assets/entry-old.js';
const NEW_SCRIPT = '/assets/entry-new.js';
const STYLES = '/assets/style-shared.css';
const NEW_PRELOAD = '/assets/chunk-new.js';
const OLD_PAGE = `<script type="module" src="${OLD_SCRIPT}"></script><link rel="stylesheet" href="${STYLES}">`;
const NEW_PAGE = `<script type="module" src="${NEW_SCRIPT}"></script><link rel="modulepreload" href="${NEW_PRELOAD}"><link rel="stylesheet" href="${STYLES}">`;

function stubBrowser() {
  const copied = new Map<string, Response>();
  const onServer = new Map([
    ['/', OLD_PAGE],
    [OLD_SCRIPT, 'old script'],
    [STYLES, 'shared styles'],
  ]);
  const fetch = vi.fn(async (request: string | { url: string }) => {
    const { pathname } = new URL(typeof request === 'string' ? request : request.url, ORIGIN);
    const body = onServer.get(pathname);
    return body === undefined ? new Response(null, { status: 404 }) : new Response(body);
  });
  const cache = {
    keys: async () => [...copied.keys()].map((path) => new Request(new URL(path, ORIGIN))),
    addAll: async (paths: string[]) => {
      const fetched = await Promise.all(paths.map(async (path) => {
        const response = await fetch(path);
        if (!response.ok) throw new Error(`Unavailable: ${path}`);
        return [path, response] as const;
      }));
      for (const [path, response] of fetched) copied.set(path, response);
    },
    put: vi.fn(async (path: string, response: Response) => { copied.set(path, response); }),
    delete: async (request: string | Request) => {
      const { pathname } = new URL(typeof request === 'string' ? request : request.url, ORIGIN);
      return copied.delete(pathname);
    },
  };
  const caches = {
    open: vi.fn(async () => cache),
    match: vi.fn(async (request: string | { url: string }, options: MultiCacheQueryOptions) => {
      const url = new URL(typeof request === 'string' ? request : request.url, ORIGIN);
      if (options.cacheName === CACHE_NAME && options.ignoreVary) {
        return copied.get(url.pathname + url.search)?.clone();
      }
    }),
  };
  const register = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', { serviceWorker: { register } });
  vi.stubGlobal('caches', caches);
  vi.stubGlobal('fetch', fetch);
  return { copied, onServer, cache, caches, fetch, register };
}

function runWorker({ caches, fetch }: ReturnType<typeof stubBrowser>) {
  type FetchEvent = {
    request: { url: string; method: string; mode: RequestMode };
    respondWith: (response: Promise<Response>) => void;
  };
  const addEventListener = vi.fn<(_type: string, listener: (event: FetchEvent) => void) => void>();
  const self = { location: { origin: ORIGIN }, addEventListener };
  new Function('self', 'caches', 'fetch', workerSource)(self, caches, fetch);
  expect(addEventListener).toHaveBeenCalledExactlyOnceWith('fetch', expect.any(Function));
  const listener = addEventListener.mock.calls[0][1];

  return (path: string, mode: RequestMode = 'same-origin', method = 'GET') => {
    const respondWith = vi.fn<FetchEvent['respondWith']>();
    listener({ request: { url: new URL(path, ORIGIN).href, method, mode }, respondWith });
    return respondWith.mock.calls[0]?.[0];
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('ROGUEDESCENT-T24 a visit keeps the page and its files', async () => {
  const { copied, caches, fetch, register } = stubBrowser();
  await keepOfflineCopy();

  expect(register).toHaveBeenCalledExactlyOnceWith('/sw.js');
  expect(caches.open).toHaveBeenCalledExactlyOnceWith(CACHE_NAME);
  expect(fetch).toHaveBeenNthCalledWith(1, '/', { cache: 'no-cache' });
  expect([...copied.keys()]).toEqual([OLD_SCRIPT, STYLES, '/']);
  expect(await copied.get('/')?.text()).toBe(OLD_PAGE);
  expect(await copied.get(OLD_SCRIPT)?.text()).toBe('old script');
  expect(await copied.get(STYLES)?.text()).toBe('shared styles');
});

it('ROGUEDESCENT-T24 only a complete new version replaces the copy', async () => {
  const { copied, onServer, cache, fetch } = stubBrowser();
  await keepOfflineCopy();
  const oldCopy = new Map(copied);
  onServer.set('/', NEW_PAGE);
  onServer.set(NEW_SCRIPT, 'new script');

  await keepOfflineCopy(); // The deployment does not yet serve the preload.
  expect(copied).toEqual(oldCopy);

  onServer.set(NEW_PRELOAD, 'new preload');
  cache.put.mockRejectedValueOnce(new Error('Storage quota exceeded'));
  await keepOfflineCopy();
  expect(copied).toEqual(oldCopy);

  fetch.mockClear();
  await keepOfflineCopy();
  expect(await copied.get('/')?.text()).toBe(NEW_PAGE);
  expect(await copied.get(NEW_SCRIPT)?.text()).toBe('new script');
  expect(await copied.get(NEW_PRELOAD)?.text()).toBe('new preload');
  expect(copied.get(STYLES)).toBe(oldCopy.get(STYLES));
  expect(copied.has(OLD_SCRIPT)).toBe(false);
  expect(fetch.mock.calls.map(([request]) => request)).toEqual(['/', NEW_SCRIPT, NEW_PRELOAD]);
});

it('ROGUEDESCENT-T24 without a network the kept page and files are served', async () => {
  const browser = stubBrowser();
  const serve = runWorker(browser);
  const offline = new TypeError('Network unavailable');
  await keepOfflineCopy();
  browser.fetch.mockReset().mockRejectedValue(offline);

  expect(await (await serve('/?seed=12345', 'navigate'))?.text()).toBe(OLD_PAGE);
  expect(await (await serve(OLD_SCRIPT))?.text()).toBe('old script');
  expect(await (await serve(STYLES))?.text()).toBe('shared styles');
  expect(browser.fetch).toHaveBeenCalledTimes(1);
  expect(serve('/robots.txt')).toBeUndefined();
  expect(serve('/')).toBeUndefined();
  expect(serve('/other', 'navigate')).toBeUndefined();
  expect(serve('https://other.example/assets/entry.js')).toBeUndefined();
  expect(serve(OLD_SCRIPT, 'same-origin', 'POST')).toBeUndefined();

  browser.copied.clear();
  await expect(serve('/?seed=12345', 'navigate')).rejects.toBe(offline);
});

it('ROGUEDESCENT-T24 with a network the page is always the new one', async () => {
  const browser = stubBrowser();
  const serve = runWorker(browser);
  await keepOfflineCopy();
  browser.onServer.set('/', NEW_PAGE);
  browser.onServer.set(NEW_SCRIPT, 'new script');

  expect(await (await serve('/?seed=12345', 'navigate'))?.text()).toBe(NEW_PAGE);
  expect(await browser.copied.get('/')?.text()).toBe(OLD_PAGE);
  expect(await (await serve(NEW_SCRIPT))?.text()).toBe('new script');
  browser.caches.match.mockRejectedValueOnce(new Error('Cache storage blocked'));
  expect(await (await serve(OLD_SCRIPT))?.text()).toBe('old script');
});

it('ROGUEDESCENT-T24 a browser that keeps no copy still starts quietly', async () => {
  const { register, caches, fetch, onServer, copied } = stubBrowser();
  const reportError = vi.spyOn(console, 'error');

  vi.stubGlobal('navigator', {});
  await expect(keepOfflineCopy()).resolves.toBeUndefined();
  vi.stubGlobal('navigator', { serviceWorker: { register } });
  vi.stubGlobal('caches', undefined);
  await expect(keepOfflineCopy()).resolves.toBeUndefined();
  expect(register).not.toHaveBeenCalled();

  vi.stubGlobal('caches', caches);
  vi.stubGlobal('navigator', { serviceWorker: { register }, onLine: false });
  await expect(keepOfflineCopy()).resolves.toBeUndefined();
  expect(register).not.toHaveBeenCalled();

  vi.stubGlobal('navigator', { serviceWorker: { register } });
  register.mockRejectedValueOnce(new Error('Worker blocked'));
  await expect(keepOfflineCopy()).resolves.toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();

  caches.open.mockRejectedValueOnce(new Error('Cache storage blocked'));
  await expect(keepOfflineCopy()).resolves.toBeUndefined();
  onServer.delete('/');
  await expect(keepOfflineCopy()).resolves.toBeUndefined();
  expect(copied.size).toBe(0);
  expect(reportError).not.toHaveBeenCalled();
});
