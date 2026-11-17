// 配置静态构建与离线缓存，使同一游戏可以安装到桌面和移动设备。
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [VitePWA({
    registerType: 'autoUpdate',
    strategies: 'injectManifest',
    srcDir: 'src',
    filename: 'service-worker.ts',
    // 图标已由 globPatterns 缓存，禁止重复注入不同 revision 的同一 URL。
    includeManifestIcons: false,
    manifest: {
      name: '果切道场 · 单机切水果', short_name: '果切道场', lang: 'zh-CN',
      description: '三章十二关，练习连斩与避弹。横屏开切的原创单机游戏。',
      theme_color: '#102622', background_color: '#102622', display: 'standalone',
      orientation: 'landscape', start_url: './', scope: './',
      icons: [
        { src: 'assets/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'assets/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      ],
    },
    injectManifest: {
      globPatterns: ['**/*.{js,css,html,png,webp,svg,woff2,ttf,ico}'],
      // 只有包含构建哈希的脚本与样式可免 revision，静态字体和图片需要内容版本。
      dontCacheBustURLsMatching: /-[A-Za-z0-9_-]{8}\.(?:js|css)$/,
      maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
    },
  })],
});
