// 验证本地数据读写、损坏恢复、字段校验以及存储不可用时的降级。
import { describe, expect, it, vi } from 'vitest';
import { defaultSave, readSave, updateSave, writeSave, type SaveData } from '../src/storage';

describe('本地存档', (): void => {
  it('旧存档及非法美术值默认基础版，高级版偏好能够还原', (): void => {
    for (const art of [undefined, null, 'unknown', true]) {
      expect(readSave({ getItem: (): string => JSON.stringify({ version: 1, settings: { art } }) }).settings.art).toBe('basic');
    }
    expect(readSave({ getItem: (): string => JSON.stringify({ version: 1, settings: { art: 'advanced' } }) }).settings.art).toBe('advanced');
  });
  it('美术偏好写入失败后恢复，不覆盖另一页面的战绩', async (): Promise<void> => {
    const log = vi.spyOn(console, 'warn').mockImplementation((): void => {});
    const save = defaultSave(); let raw = JSON.stringify(save); let failed = true;
    const storage = { getItem: (): string => raw, setItem: (_key: string, value: string): void => {
      if (failed) throw new Error('QuotaExceededError'); raw = value;
    } };
    try {
      expect(await updateSave(save, (latest: SaveData): void => { latest.settings.art = 'advanced'; }, storage)).toBe(false);
      const other = defaultSave(); other.records.zen.score = 90; raw = JSON.stringify(other); failed = false;
      expect(await updateSave(save, (): void => {}, storage)).toBe(true);
      expect(readSave(storage)).toMatchObject({ settings: { art: 'advanced' }, records: { zen: { score: 90 } } });
    } finally { log.mockRestore(); }
  });
  it('串行合并不同页面的新战绩和设置，保留引擎设置引用', async (): Promise<void> => {
    let raw: string | null = null; const first = defaultSave(); const stale = defaultSave(); const settings = stale.settings;
    const storage = { getItem: (): string | null => raw, setItem: (_key: string, value: string): void => { raw = value; } };
    await updateSave(first, (latest: SaveData): void => { latest.records.arcade = { score: 45, combo: 3, rounds: 1 }; latest.totalFruit = 3; }, storage);
    await updateSave(stale, (latest: SaveData): void => { latest.settings.sound = false; }, storage);
    expect(readSave(storage)).toMatchObject({ records: { arcade: { score: 45, combo: 3, rounds: 1 } }, totalFruit: 3, settings: { sound: false } });
    expect(stale.settings).toBe(settings); expect(settings.sound).toBe(false);
  });
  it('连续存储失败保留本会话累积战绩，恢复后再次保存', async (): Promise<void> => {
    const log = vi.spyOn(console, 'warn').mockImplementation((): void => {});
    const save = defaultSave(); let raw = JSON.stringify(save); let failed = true;
    const storage = { getItem: (): string => raw, setItem: (_key: string, value: string): void => {
      if (failed) throw new Error('QuotaExceededError'); raw = value;
    } };
    const addRound = (latest: SaveData): void => { latest.records.zen.rounds++; };
    try {
      expect(await updateSave(save, addRound, storage)).toBe(false);
      expect(await updateSave(save, addRound, storage)).toBe(false); expect(save.records.zen.rounds).toBe(2);
      failed = false; expect(await updateSave(save, addRound, storage)).toBe(true);
      expect(readSave(storage).records.zen.rounds).toBe(3);
    } finally { log.mockRestore(); }
  });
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
