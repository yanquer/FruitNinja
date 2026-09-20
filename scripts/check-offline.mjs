// 在隔离浏览器中验证生产包缓存完整，并在完全断网后重新加载与开局。
import { chromium, webkit } from '@playwright/test';
import assert from 'node:assert/strict';
// WebKit 的离线导航在当前 Playwright 环境返回内部错误，保留显式复现入口，不误报通过。
const targets = [['Chrome', chromium, { channel: 'chrome' }]];
if (process.argv.includes('--webkit')) targets.push(['WebKit', webkit, {}]);
for (const [name, launcher, options] of targets) {
  const browser = await launcher.launch({ ...options, headless: true });
  try {
    const context = await browser.newContext(); const page = await context.newPage(); const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://localhost:4173/');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
    const manifest = await page.evaluate(async () => (await fetch('./manifest.webmanifest')).json());
    assert.equal(manifest.icons.length, 2);
    assert.equal(manifest.orientation, 'landscape', '安装配置必须声明横屏');
    const cached = await page.evaluate(async () => {
      const names = await caches.keys(); const urls = [];
      for (const name of names) { const cache = await caches.open(name); for (const request of await cache.keys()) urls.push(request.url); }
      return urls;
    });
    assert(cached.some(url => url.includes('title-font.ttf')), '中文字体必须离线缓存');
    assert(cached.some(url => url.includes('icon-512.png')), '安装图标必须离线缓存');
    assert(cached.some(url => url.includes('advanced/landscape.webp')), '高级背景必须离线缓存');
    assert(cached.some(url => url.includes('advanced/fruits.webp')), '高级水果图集必须离线缓存');
    await context.setOffline(true); await page.reload();
    await page.getByRole('heading', { name: '果切道场' }).waitFor();
    await page.getByRole('button', { name: '游戏设置' }).click();
    await page.getByRole('radio', { name: /高级版/ }).check();
    await page.locator('#app[data-art="advanced"][aria-busy="false"]').waitFor();
    await page.reload(); await page.locator('#app[data-art="advanced"]').waitFor();
    await page.getByRole('button', { name: '开始游戏' }).click();
    await page.getByRole('button', { name: '暂停游戏' }).click(); await page.getByRole('button', { name: '继续游戏' }).waitFor();
    assert.deepEqual(errors, []);
    console.log(`${name}: offline reload, advanced art switch/restore, assets, manifest and play/pause passed; ${cached.length} cached resources`);
  } finally { await browser.close(); }
}
