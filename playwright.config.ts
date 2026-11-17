// 用桌面和移动浏览器验证输入、暂停、结算及响应式行为。
import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e', timeout: 20000, fullyParallel: true, workers: 3,
  use: { baseURL: 'http://127.0.0.1:5186', trace: 'retain-on-failure' },
  webServer: { command: 'npm run dev -- --port 5186 --strictPort', url: 'http://127.0.0.1:5186', reuseExistingServer: false },
  projects: [
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1440, height: 1000 } } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'], channel: 'chrome', viewport: { width: 915, height: 412 } } },
    { name: 'tablet-webkit', use: { ...devices['iPad (gen 7) landscape'], browserName: 'webkit' } },
  ],
});
