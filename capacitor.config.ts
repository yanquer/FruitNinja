// 将现有游戏和素材打包进 Android 应用，使用本地资源离线运行。
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fruitdojo.game',
  appName: '果切道场',
  webDir: 'dist',
  plugins: {
    // 容器默认会重新显示系统栏，显式隐藏以保持原生游戏全屏。
    SystemBars: { hidden: true }
  }
};

export default config;
