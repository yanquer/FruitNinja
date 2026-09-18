// 验证本地数据读写、损坏恢复、字段校验以及存储不可用时的降级。
import { describe, expect, it, vi } from 'vitest';
import { defaultSave, readSave, writeSave } from '../src/storage';

describe('本地存档', (): void => {
  it('空存储返回独立的默认值', (): void => {
    const a = readSave({ getItem: (): null => null }); const b = defaultSave();
    a.records.classic.score = 100; expect(b.records.classic.score).toBe(0);
  });
  it('损坏 JSON 自动恢复默认值', (): void => {
    const log = vi.spyOn(console, 'warn').mockImplementation((): void => {});
    expect(readSave({ getItem: (): string => '{broken' }).totalFruit).toBe(0); expect(log).toHaveBeenCalled(); log.mockRestore();
  });
  it('过滤非法分数和设置', (): void => {
    const data = readSave({ getItem: (): string => JSON.stringify({ version: 1, totalFruit: -1, settings: { sound: 'yes', particles: false }, records: { classic: { score: -50, rounds: '9', combo: 2.8 } } }) });
    expect(data.records.classic).toEqual({ score: 0, rounds: 0, combo: 2 });
    expect(data.settings.sound).toBe(true); expect(data.settings.particles).toBe(false); expect(data.totalFruit).toBe(0);
  });
  it('未知版本不误读', (): void => { expect(readSave({ getItem: (): string => '{"version":2,"totalFruit":100}' }).totalFruit).toBe(0); });
  it('存储额度不足返回失败但不抛出异常', (): void => {
    const log = vi.spyOn(console, 'warn').mockImplementation((): void => {});
    expect(writeSave(defaultSave(), { setItem: (): never => { throw new Error('QuotaExceededError'); } })).toBe(false); log.mockRestore();
  });
  it('持久化完整存档并能够还原', (): void => {
    let raw = ''; const save = defaultSave(); save.records.zen.score = 125; save.settings.sound = false;
    expect(writeSave(save, { setItem: (_key: string, value: string): void => { raw = value; } })).toBe(true);
    expect(readSave({ getItem: (): string => raw })).toEqual(save);
  });
  it('浏览器拒绝访问存储对象本身时也能正常启动', (): void => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const log = vi.spyOn(console, 'warn').mockImplementation((): void => {});
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: (): never => { throw new Error('SecurityError'); } });
    try { expect(readSave()).toEqual(defaultSave()); expect(writeSave(defaultSave())).toBe(false); }
    finally {
      if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
      else Reflect.deleteProperty(globalThis, 'localStorage');
      log.mockRestore();
    }
  });
});
