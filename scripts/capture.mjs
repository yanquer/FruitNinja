// 在隔离的 Chrome 会话中批量截取桌面、手机和平板，供一次性视觉验收。
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
await mkdir('.impeccable/review', { recursive: true });
try {
  for (const [name, width, height, touch] of [['desktop', 1440, 1000, false], ['mobile', 390, 844, true], ['tablet', 1024, 768, true], ['landscape', 844, 390, true]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://localhost:5173'); await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `.impeccable/review/${name}.png`, fullPage: true });
    console.log(JSON.stringify({ name, errors, overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) }));
    await page.close();
  }
} finally { await browser.close(); }
