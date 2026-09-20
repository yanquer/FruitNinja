// 从 ChatGPT 生成原图统一导出 PWA 与 Android 图标，保留裁切安全区和各密度尺寸。
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const source = await readFile(new URL('../public/assets/icon-source.png', import.meta.url));
const variants = [
  { path: 'public/assets/icon-192.png', size: 192, round: false, inset: 0 },
  { path: 'public/assets/icon-512.png', size: 512, round: false, inset: 0 },
];
for (const [density, scale] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  const directory = `android/app/src/main/res/mipmap-${density}`;
  variants.push(
    { path: `${directory}/ic_launcher.png`, size: 48 * scale, round: false, inset: 0 },
    { path: `${directory}/ic_launcher_round.png`, size: 48 * scale, round: true, inset: 0 },
    { path: `${directory}/ic_launcher_foreground.png`, size: 108 * scale, round: false, inset: 1 / 6 },
  );
}
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  for (const variant of variants) {
    const data = await page.evaluate(
      /** 缩放原图并按需裁成圆形，使传统图标与系统自适应图标共用同一美术。
       * @param {{ source: string, size: number, round: boolean, inset: number }} options 位图与目标尺寸。
       * @returns {Promise<string>} PNG 的 Base64 内容。
       */
      async ({ source, size, round, inset }) => {
        const image = new Image(); image.src = `data:image/png;base64,${source}`;
        await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas 2D context unavailable');
        context.imageSmoothingQuality = 'high';
        if (round) { context.beginPath(); context.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); context.clip(); }
        // 自适应图标的系统可见区域约为 72/108，避免系统再次放大裁掉水果。
        context.fillStyle = '#032e23'; context.fillRect(0, 0, size, size);
        const padding = size * inset;
        context.drawImage(image, padding, padding, size - padding * 2, size - padding * 2);
        return canvas.toDataURL('image/png').split(',')[1];
      },
      { source: source.toString('base64'), size: variant.size, round: variant.round, inset: variant.inset },
    );
    const output = new URL(`../${variant.path}`, import.meta.url);
    await mkdir(new URL('.', output), { recursive: true });
    await writeFile(output, Buffer.from(data, 'base64'));
  }
  console.info(`[icons] Generated ${variants.length} PWA and Android icons.`);
} finally { await browser.close(); }
