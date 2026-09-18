// 单元测试只加载游戏规则与存档，不引入开发服务器或 PWA 构建。
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/*.test.ts'], environment: 'node' } });
