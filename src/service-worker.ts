// 将整套游戏作为一个原子离线包缓存，避免运行时加载额外 Service Worker 依赖。
/// <reference lib="webworker" />
export {};
declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};
const manifest = self.__WB_MANIFEST;
const root = new URL('./', self.location.href);
const entryUrl = new URL('index.html', root).href;
const prefix = `fruit-dojo-${encodeURIComponent(root.href)}-`;
const cacheName = prefix + manifest.map((entry): string => entry.revision ?? entry.url).join('|');
// 同名资源的内容随 revision 变化，安装时必须重新获取，避免把 HTTP 缓存里的旧内容带入新包。
const requests = manifest.map((entry): Request => new Request(new URL(entry.url, root), {
  cache: entry.revision === null ? 'default' : 'reload',
}));

/** 安装时完整缓存资源，任何资源失败都不激活残缺的新版本。 */
async function installOfflinePackage(): Promise<void> {
  const alreadyCached = await caches.has(cacheName);
  try {
    const cache = await caches.open(cacheName);
    await cache.addAll(requests);
    await self.skipWaiting();
  } catch (error) {
    if (!alreadyCached) await caches.delete(cacheName);
    console.error('[offline] Atomic precache failed.', error);
    throw error;
  }
}

/** 激活完成后只清理本游戏的旧版本，保留同源其他应用的缓存。 */
async function activateOfflinePackage(): Promise<void> {
  const names = await caches.keys();
  for (const name of names) {
    if (!name.startsWith(prefix) || name === cacheName) continue;
    // 嵌套目录名以连字符开头时也会匹配前缀，按完整入口 URL 确认离线包归属。
    if (await caches.match(entryUrl, { cacheName: name, ignoreVary: true })) await caches.delete(name);
  }
  await self.clients.claim();
}

/** 导航返回本游戏入口，静态资源优先命中当前完整离线包。 */
async function cachedResponse(request: Request): Promise<Response> {
  const cache = await caches.open(cacheName);
  const key = request.mode === 'navigate' ? entryUrl : request;
  // 静态包不按 Origin 变体分发；忽略预览服务器的 Vary，兼容跨源模式加载的模块。
  const cached = await cache.match(key, { ignoreSearch: true, ignoreVary: true });
  return cached ?? fetch(request);
}

self.addEventListener('install', (event: ExtendableEvent): void => { event.waitUntil(installOfflinePackage()); });
self.addEventListener('activate', (event: ExtendableEvent): void => { event.waitUntil(activateOfflinePackage()); });
self.addEventListener('fetch', (event: FetchEvent): void => {
  const url = new URL(event.request.url);
  if (event.request.method === 'GET' && url.origin === root.origin && url.pathname.startsWith(root.pathname)) {
    event.respondWith(cachedResponse(event.request));
  }
});
