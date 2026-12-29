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
    await page.goto(process.argv.find(value => /^https?:\/\//.test(value)) ?? 'http://localhost:4173/');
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
    assert(!cached.some(url => url.endsWith('/icon-source.png')), '图标生成原图不应进入离线包');
    assert(cached.some(url => url.includes('icon-192.png')), '小尺寸安装图标必须离线缓存');
    assert(cached.some(url => url.includes('icon-512.png')), '安装图标必须离线缓存');
    assert(cached.some(url => url.includes('advanced/landscape.webp')), '高级背景必须离线缓存');
    assert(cached.some(url => url.includes('advanced/fruits.webp')), '高级水果图集必须离线缓存');
    await context.setOffline(true); await page.reload();
    await page.getByRole('heading', { name: '果切道场' }).waitFor();
    await page.getByRole('button', { name: '刀刃收藏', exact: true }).click();
    await page.getByRole('radio', { name: /霜月/ }).check();
    assert.equal(await page.locator('#blade-title').textContent(), '霜月');
    assert(await page.getByRole('button', { name: '完成目标后解锁' }).isDisabled());
    await page.getByRole('button', { name: '关闭', exact: true }).click();
    await page.getByRole('button', { name: '游戏设置' }).click();
    await page.getByRole('radio', { name: /高级版/ }).check();
    await page.locator('#app[data-art="advanced"][aria-busy="false"]').waitFor();
    await page.reload(); await page.locator('#app[data-art="advanced"]').waitFor();
    await page.getByRole('button', { name: '开始修行', exact: true }).click();
    await page.locator('#level-ready').waitFor({ state: 'hidden', timeout: 5000 });
    await page.getByRole('button', { name: '暂停游戏' }).click();
    await page.getByRole('button', { name: '返回道场', exact: true }).click();
    await page.getByRole('button', { name: '自由切果', exact: true }).click();
    await page.getByRole('button', { name: '开始游戏' }).click();
    await page.getByRole('button', { name: '暂停游戏' }).click(); await page.getByRole('button', { name: '继续游戏' }).waitFor();
    assert.deepEqual(errors, []);
    console.log(`${name}: offline reload, blade collection, advanced art switch/restore, assets, manifest, journey and free play/pause passed; ${cached.length} cached resources`);
  } finally { await browser.close(); }
}
