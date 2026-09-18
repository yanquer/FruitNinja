// 从项目原创 SVG 图标生成 PWA 位图，使用本机 Chrome，避免另引图像处理依赖。
import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  const svg = await readFile(new URL('../public/assets/icon.svg', import.meta.url), 'utf8');
  for (const size of [192, 512]) {
    const data = await page.evaluate(async ({ svg, size }) => {
      const image = new Image(); image.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
      await image.decode(); const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
      canvas.getContext('2d').drawImage(image, 0, 0, size, size); return canvas.toDataURL('image/png').split(',')[1];
    }, { svg, size });
    await writeFile(new URL(`../public/assets/icon-${size}.png`, import.meta.url), Buffer.from(data, 'base64'));
  }
} finally { await browser.close(); }
