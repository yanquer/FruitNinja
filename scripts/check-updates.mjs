// 用独立本地服务器验证生产包更新、子目录缓存隔离和服务器不可用时的离线玩法。
import { chromium, webkit, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import assert from 'node:assert/strict';

/** 启动仅服务本项目构建产物的夹具，按路径独立切换版本和资源故障。 */
async function fixture() {
  const root = resolve('dist');
  const state = { revision: 1, unavailable: false, broken: false, fallback: false, workerOnly: false };
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf' };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (state.unavailable || (state.broken && url.pathname === '/a/assets/title-font.ttf')) { response.writeHead(503); response.end(); return; }
    if (state.fallback && url.pathname.startsWith('/a/assets/index-') && url.pathname.endsWith('.js')) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      response.end(await readFile(resolve(root, 'index.html'))); return;
    }
    const path = resolve(root, url.pathname.replace(/^\/(?:a\/-nested|a|b)\//, '').replace(/^\//, '') || 'index.html');
    if (!path.startsWith(root + sep)) { response.writeHead(404); response.end(); return; }
    try {
      let body = await readFile(path);
      if (url.pathname === '/a/service-worker.js') body = Buffer.from(body.toString().replace(/"revision":"[^"]+"(?=,"url":"assets\/icon\.svg")/, `"revision":"fixture-${state.revision}"`));
      if (url.pathname === '/a/service-worker.js' && state.workerOnly) body = Buffer.concat([body, Buffer.from('\n// worker-only update')]);
      const isVersionedIcon = url.pathname === '/a/assets/icon.svg';
      if (isVersionedIcon) body = Buffer.concat([body, Buffer.from(`<!-- fixture-${state.revision} -->`)]);
      response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'cache-control': isVersionedIcon ? 'max-age=3600' : 'no-store' }); response.end(body);
    } catch { response.writeHead(404); response.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { state, url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}

/** 等待页面获得已激活的离线包控制权。 @param {import('@playwright/test').Page} page */
async function ready(page) {
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  await expect(page.locator('#app')).not.toHaveAttribute('inert', '');
}

/** 更新指定安装范围并等待成功激活或明确失败。 @param {import('@playwright/test').Page} page */
async function update(page) {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    const installed = new Promise(resolve => {
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'activated' || worker.state === 'redundant') resolve(worker.state);
        });
      }, { once: true });
    });
    await registration.update();
    return Promise.race([installed, new Promise((_, reject) => setTimeout(() => reject(new Error('Service worker update timed out')), 15000))]);
  });
}

const targets = [['Chrome', chromium, { channel: 'chrome' }]];
if (process.argv.includes('--webkit')) targets.push(['WebKit', webkit, {}]);
for (const [name, launcher, options] of targets) {
  const host = await fixture(); const browser = await launcher.launch(options);
  try {
    const context = await browser.newContext(); context.setDefaultTimeout(15000);
    const first = await context.newPage(); const sibling = await context.newPage();
    const nested = await context.newPage();
    await nested.goto(host.url + '/a/-nested/'); await ready(nested);
    await first.goto(host.url + '/a/'); await ready(first);
    await sibling.goto(host.url + '/b/'); await ready(sibling);
    await first.getByRole('button', { name: '自由切果', exact: true }).click(); await first.getByText('禅意模式', { exact: true }).click();
    await first.getByRole('button', { name: '开始游戏' }).click();
    await first.getByRole('button', { name: '暂停游戏' }).click();
    await first.evaluate(() => { window.updateSentinel = 'keep-this-round'; });
    assert.match(await first.evaluate(async () => (await fetch('./assets/icon.svg')).text()), /fixture-1/);
    const previousCache = await first.evaluate(async () => {
      for (const name of await caches.keys()) {
        if (await caches.match(new URL('index.html', location.href), { cacheName: name })) return name;
      }
    });
    assert(previousCache, '更新前必须存在当前目录的旧离线包');
    host.state.revision = 2;
    // 页面重载会销毁 evaluate 上下文；也属于需要明确报出的回归。
    assert.equal(await update(first).catch(() => 'page-reloaded'), 'activated');
    await expect(first.getByRole('button', { name: '继续游戏' })).toBeVisible();
    assert.equal(await first.evaluate(() => window.updateSentinel), 'keep-this-round', '版本更新不能重载并丢弃未结束的游戏');
    assert.equal(await first.evaluate(async () => (await (await fetch('./assets/icon.svg')).text()).includes('fixture-2')), true,
      '新离线包必须使用当前版本的同名资源');
    assert.equal(await first.evaluate(name => caches.has(name), previousCache), false, '更新后应清理本目录的旧包');
    const siblingCached = await sibling.evaluate(async () => {
      for (const name of await caches.keys()) if (await (await caches.open(name)).match(location.href + 'index.html')) return true;
      return false;
    });
    assert(siblingCached, '更新一个子目录不得清除另一安装目录的离线入口');
    assert(await nested.evaluate(async () => Boolean(await caches.match(new URL('index.html', location.href)))),
      '上层安装和更新不得清除嵌套目录的离线入口');
    host.state.workerOnly = true; host.state.fallback = true;
    assert.equal(await update(first), 'activated', '同一资源版本更新 worker 应复用有效离线包');
    assert.match(await first.evaluate(async () => (await fetch(document.querySelector('script[type="module"]').src)).headers.get('content-type')), /javascript/);
    host.state.workerOnly = false; host.state.fallback = false;
    host.state.revision = 3; host.state.broken = true;
    assert.equal(await update(first), 'redundant', '缺失资源的新版本不得激活');
    host.state.revision = 4; host.state.broken = false; host.state.fallback = true;
    assert.equal(await update(first), 'redundant', '资源回退到 HTTP 200 首页时不能激活错误的离线包');
    assert.match(await first.evaluate(async () => (await fetch('./assets/icon.svg')).text()), /fixture-2/);
    host.state.unavailable = true;
    for (const page of [first, sibling, nested]) {
      await page.reload(); await ready(page);
      await page.getByRole('button', { name: '自由切果', exact: true }).click();
      await page.getByRole('button', { name: '开始游戏' }).click();
      await page.getByRole('button', { name: '暂停游戏' }).click();
      await expect(page.getByRole('button', { name: '继续游戏' })).toBeVisible();
      assert.equal(await page.evaluate(async () => (await fetch('./uncached-network-probe')).status), 503);
    }
    console.log(`${name}: update preserves round; sibling cache survives; failed update keeps old package; all three installation paths play with server unavailable`);
  } finally { await browser.close(); await host.close(); }
}
