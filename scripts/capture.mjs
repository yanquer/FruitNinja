// 在隔离的 Chrome 会话中批量截取桌面、手机和平板，供一次性视觉验收。
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
await mkdir('.impeccable/review', { recursive: true });
try {
  for (const [name, width, height, touch] of [['desktop', 1440, 1000, false], ['mobile', 390, 844, true], ['tablet', 1024, 768, true], ['landscape', 844, 390, true], ['small-landscape', 568, 320, true]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(process.argv[2] ?? 'http://localhost:5173'); await page.evaluate(() => document.fonts.ready); await page.waitForFunction(() => !document.querySelector('#app').inert);
    await page.screenshot({ path: `.impeccable/review/${name}.png`, fullPage: true });
    console.log(JSON.stringify({ name, errors, overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) }));
    if (name !== 'mobile') {
      await page.getByRole('button', { name: '自由切果', exact: true }).click();
      await page.getByRole('button', { name: '刀刃收藏', exact: true }).click();
      await page.getByRole('radio', { name: /霜月/ }).check();
      await page.screenshot({ path: `.impeccable/review/${name}-armory.png` });
      await page.getByRole('button', { name: '关闭', exact: true }).click();
      await page.getByRole('button', { name: '开始游戏' }).click();
      await page.evaluate(async () => {
        const { game } = await import(document.querySelector('script[src*="/src/main.ts"]').src);
        game.session.slice(); game.session.bomb();
      });
      await page.locator('.blade-reward').waitFor();
      await page.screenshot({ path: `.impeccable/review/${name}-result.png` });
      await page.getByRole('button', { name: '返回道场', exact: true }).click();
    }
    if (name === 'desktop' || name === 'landscape') {
      await page.getByText('街机模式', { exact: true }).click();
      await page.screenshot({ path: `.impeccable/review/${name}-arcade.png` });
      await page.getByRole('button', { name: /成就/ }).click();
      await page.getByRole('heading', { name: '每一刀，皆是修行' }).waitFor();
      await page.screenshot({ path: `.impeccable/review/${name}-achievements.png` });
      await page.getByRole('button', { name: '关闭', exact: true }).click();
    }
    if (name === 'landscape' || name === 'small-landscape') {
      await page.getByText('禅意模式', { exact: true }).click();
      await page.getByRole('button', { name: '开始游戏' }).click();
      await page.waitForTimeout(1450);
      await page.screenshot({ path: `.impeccable/review/${name === 'landscape' ? 'gameplay' : 'gameplay-small'}.png` });
      await page.getByRole('button', { name: '暂停游戏' }).click();
      await page.screenshot({ path: `.impeccable/review/${name === 'landscape' ? 'pause' : 'pause-small'}.png` });
      await page.getByRole('button', { name: '继续游戏' }).click();
      await page.screenshot({ path: `.impeccable/review/${name}-countdown.png` });
    }
    await page.close();
  }
} finally { await browser.close(); }
