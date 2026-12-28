// 验证本地数据读写、损坏恢复、字段校验以及存储不可用时的降级。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultSave, readSave, updateSave, writeSave, type SaveData } from '../src/storage';

afterEach((): void => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('装备偏好恢复', (): void => {
  it('保存失败后切换回原刀刃仍覆盖旧标签页偏好，且不丢战绩增量', async (): Promise<void> => {
    const current = defaultSave(); current.records.zen.rounds = 1;
    let raw = JSON.stringify(current); let blocked = true;
    const storage = { getItem: (): string => raw, setItem: (_key: string, value: string): void => {
      if (blocked) throw new Error('QuotaExceededError'); raw = value;
    } };
    vi.spyOn(console, 'warn').mockImplementation((): void => {});
    expect(await updateSave(current, (latest: SaveData): void => { latest.settings.blade = 'frost'; latest.totalFruit += 3; }, storage)).toBe(false);
    expect(await updateSave(current, (latest: SaveData): void => { latest.settings.blade = 'bamboo'; }, storage)).toBe(false);
    const other = readSave(storage); other.settings.blade = 'frost'; raw = JSON.stringify(other); blocked = false;
    expect(await updateSave(current, (): void => {}, storage)).toBe(true);
    expect(readSave(storage).settings.blade).toBe('bamboo'); expect(readSave(storage).totalFruit).toBe(3);
  });
});

describe('数据库故障收口', (): void => {
  it('缺少 structuredClone 时仍能保留失败的结算并在恢复后仅写入一次', async (): Promise<void> => {
    vi.stubGlobal('structuredClone', undefined);
    vi.spyOn(console, 'warn').mockImplementation((): void => {});
    const save = defaultSave();
    let raw = JSON.stringify(save);
    const storage = { getItem: (): string => raw, setItem: (_key: string, value: string): void => { raw = value; } };
    const blocked = { ...storage, setItem: (): never => { throw new Error('QuotaExceededError'); } };
    expect(await updateSave(save, (latest: SaveData): void => { latest.records.arcade.rounds++; }, blocked)).toBe(false);
    expect(save.records.arcade.rounds).toBe(1);
    expect(readSave(storage).records.arcade.rounds).toBe(0);
    expect(await updateSave(save, (): void => {}, storage)).toBe(true);
    expect(await updateSave(save, (): void => {}, storage)).toBe(true);
    expect(readSave(storage).records.arcade.rounds).toBe(1);
  });
  it.each(['{broken', '{"version":2,"totalFruit":120}'])('无法解析的原档 %s 不被覆盖，恢复后只合并一次', async (source: string): Promise<void> => {
    vi.spyOn(console, 'warn').mockImplementation((): void => {});
    let raw = source; const save = defaultSave();
    const storage = { getItem: (): string => raw, setItem: (_key: string, value: string): void => { raw = value; } };
    expect(await updateSave(save, latest => { latest.totalFruit += 2; }, storage)).toBe(false);
    expect(raw).toBe(source); expect(save.totalFruit).toBe(2);
    raw = JSON.stringify({ ...defaultSave(), totalFruit: 56 });
    for (let i = 0; i < 2; i++) expect(await updateSave(save, (): void => {}, storage)).toBe(true);
    expect(readSave(storage).totalFruit).toBe(58);
  });
  it('事务创建异常返回失败并关闭连接，后续保存仍能恢复', async (): Promise<void> => {
    vi.spyOn(console, 'warn').mockImplementation((): void => {});
    const close = vi.fn();
    const request = { result: { close, transaction: (): never => { throw new Error('InvalidStateError'); } }, onsuccess: null as (() => void) | null };
    vi.stubGlobal('indexedDB', { open: (): object => request });
    const save = defaultSave(); const operation = updateSave(save, (latest: SaveData): void => { latest.records.arcade.rounds++; });
    await Promise.resolve(); request.onsuccess!();
    expect(await operation).toBe(false); expect(close).toHaveBeenCalledOnce(); expect(save.records.arcade.rounds).toBe(1);
  });
  it('读取迁移标记失败时回滚事务并保留原始原因', async (): Promise<void> => {
    const warning = vi.spyOn(console, 'warn').mockImplementation((): void => {});
    const cause = new DOMException('Migration marker read failed', 'InvalidStateError');
    const active = {
      objectStore: (): object => ({ get: (): never => { throw cause; } }),
      onabort: null as (() => void) | null,
      /** 按测试夹具的回滚时序通知事务取消。 */
      abort(): void { this.onabort?.(); },
    };
    const close = vi.fn(); const save = defaultSave();
    const request = { result: { close, transaction: (): object => active }, onsuccess: null as (() => void) | null };
    vi.stubGlobal('indexedDB', { open: (): object => request });
    vi.stubGlobal('localStorage', { getItem: (): null => null });
    const operation = updateSave(save, (latest: SaveData): void => { latest.totalFruit++; });
    await Promise.resolve(); request.onsuccess!();
    expect(await operation).toBe(false); expect(close).toHaveBeenCalledOnce();
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('Save transaction failed'), cause);
    expect(save.totalFruit).toBe(1);
  });
  it('事务超时先等待回滚，再允许队列重试，避免重复结算', async (): Promise<void> => {
    vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation((): void => {});
    const read = { result: undefined, onsuccess: null as (() => void) | null };
    const active = { abort: vi.fn(), objectStore: (): object => ({ get: (): object => read, put: vi.fn() }), onabort: null as (() => void) | null };
    const request = { result: { close: vi.fn(), transaction: (): object => active }, onsuccess: null as (() => void) | null };
    vi.stubGlobal('indexedDB', { open: (): object => request });
    const save = defaultSave(); const operation = updateSave(save, (latest: SaveData): void => { latest.totalFruit += 3; });
    await Promise.resolve(); request.onsuccess!(); read.onsuccess!();
    await vi.advanceTimersByTimeAsync(5100); expect(active.abort).toHaveBeenCalledOnce();
    expect(await Promise.race([operation, Promise.resolve('pending')])).toBe('pending');
    active.onabort!(); expect(await operation).toBe(false); expect(save.totalFruit).toBe(3);
  });
  it('打开挂起后恢复操作，迟到连接不得重复写入待恢复成绩', async (): Promise<void> => {
    vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation((): void => {});
    const close = vi.fn(); const transaction = vi.fn();
    const request = { result: { close, transaction }, onsuccess: null as (() => void) | null };
    vi.stubGlobal('indexedDB', { open: (): object => request });
    const save = defaultSave();
    const operation = updateSave(save, (latest: SaveData): void => { latest.records.zen.rounds++; latest.totalFruit += 3; });
    await vi.advanceTimersByTimeAsync(5100);
    expect(await Promise.race([operation, Promise.resolve('pending')])).toBe(false);
    expect(save.records.zen.rounds).toBe(1); expect(save.totalFruit).toBe(3);
    request.onsuccess!(); expect(close).toHaveBeenCalledOnce(); expect(transaction).not.toHaveBeenCalled();
    let raw = JSON.stringify(defaultSave());
    expect(await updateSave(save, (): void => {}, {
      getItem: (): string => raw, setItem: (_key: string, value: string): void => { raw = value; },
    })).toBe(true);
    expect(JSON.parse(raw)).toMatchObject({ records: { zen: { rounds: 1 } }, totalFruit: 3 });
  });
});

describe('本地存档', (): void => {
  it.each(['sound', 'particles', 'vibration', 'art'] as const)('连续失败后将 %s 改回原值，恢复仍以本页最后选择为准', async (key): Promise<void> => {
    vi.spyOn(console, 'warn').mockImplementation((): void => {});
    const save = defaultSave(); let raw = JSON.stringify(save); let denied = false;
    const storage = {
      getItem: (): string => { if (denied) throw new Error('SecurityError'); return raw; },
      setItem: (_key: string, value: string): void => { if (denied) throw new Error('SecurityError'); raw = value; },
    };
    await updateSave(save, (): void => {}, storage);
    const original = save.settings[key]; const changed = key === 'art' ? 'advanced' : false;
    denied = true; Object.assign(save.settings, { [key]: changed });
    await updateSave(save, (latest: SaveData): void => { Object.assign(latest.settings, { [key]: changed }); latest.totalFruit += 3; }, storage);
    const other = defaultSave(); Object.assign(other.settings, { [key]: changed }); other.totalFruit = 3; raw = JSON.stringify(other);
    Object.assign(save.settings, { [key]: original });
    await updateSave(save, (latest: SaveData): void => { Object.assign(latest.settings, { [key]: original }); latest.totalFruit += 3; }, storage);
    denied = false; expect(await updateSave(save, (): void => {}, storage)).toBe(true);
    expect(readSave(storage).settings[key]).toBe(original); expect(save.totalFruit).toBe(9);
    await updateSave(save, (): void => {}, storage); expect(save.totalFruit).toBe(9);
  });
  it.each(['sound', 'particles', 'vibration'] as const)('乐观关闭 %s 后读库失败，恢复时保留偏好与其他页面成绩', async (key): Promise<void> => {
    vi.spyOn(console, 'warn').mockImplementation((): void => {});
    const save = defaultSave(); let raw = JSON.stringify(save); let denied = false;
    const storage = {
      getItem: (): string => { if (denied) throw new Error('SecurityError'); return raw; },
      setItem: (_key: string, value: string): void => { if (denied) throw new Error('SecurityError'); raw = value; },
    };
    await updateSave(save, (): void => {}, storage); save.settings[key] = false; denied = true;
    expect(await updateSave(save, (latest: SaveData): void => { latest.settings[key] = false; }, storage)).toBe(false);
    const other = defaultSave(); other.records.classic = { score: 45, combo: 3, rounds: 1 }; other.totalFruit = 3;
    raw = JSON.stringify(other); denied = false;
    expect(await updateSave(save, (): void => {}, storage)).toBe(true);
    expect(readSave(storage).settings[key]).toBe(false);
    expect(save).toMatchObject({ records: { classic: { score: 45, combo: 3, rounds: 1 } }, totalFruit: 3 });
  });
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

describe('修行进度存储兼容与恢复', (): void => {
  it('旧存档可继续使用，损坏的关卡字段按范围校验', (): void => {
    const legacy = { version: 1, records: { classic: { score: 100, rounds: 1, combo: 3 } }, totalFruit: 10 };
    expect(readSave({ getItem: (): string => JSON.stringify(legacy) })).toMatchObject({ journey: {}, totalFruit: 10 });
    const data = readSave({ getItem: (): string => JSON.stringify({ ...legacy, journey: { 'bamboo-1': { stars: 99, score: -20, attempts: 2.7, combo: '5' }, removed: { stars: 3 } } }) });
    expect(data.journey).toEqual({ 'bamboo-1': { stars: 3, score: 0, combo: 0, attempts: 2 } });
  });
  it('并发合并最高星级与得分，次数累加且不污染自由模式纪录', async (): Promise<void> => {
    let raw: string | null = null;
    const storage = { getItem: (): string | null => raw, setItem: (_key: string, value: string): void => { raw = value; } };
    const first = defaultSave(); const stale = defaultSave();
    await updateSave(first, (save: SaveData): void => { save.journey['bamboo-1'] = { stars: 3, score: 300, combo: 5, attempts: 1 }; }, storage);
    await updateSave(stale, (save: SaveData): void => {
      const record = save.journey['bamboo-1']; record.attempts++; record.stars = Math.max(record.stars, 1);
    }, storage);
    expect(readSave(storage).journey['bamboo-1']).toEqual({ stars: 3, score: 300, combo: 5, attempts: 2 });
    expect(readSave(storage).records.arcade.rounds).toBe(0);
  });
  it('写入失败保留本局，重试合并另一页面进度且不会重复累计', async (): Promise<void> => {
    const log = vi.spyOn(console, 'warn').mockImplementation((): void => {});
    const save = defaultSave(); let raw = JSON.stringify(defaultSave()); let failed = true;
    const storage = { getItem: (): string => raw, setItem: (_key: string, value: string): void => { if (failed) throw new Error('QuotaExceededError'); raw = value; } };
    try {
      expect(await updateSave(save, (latest: SaveData): void => { latest.journey['bamboo-1'] = { stars: 2, score: 240, combo: 4, attempts: 1 }; }, storage)).toBe(false);
      const other = defaultSave(); other.journey['bamboo-1'] = { stars: 3, score: 320, combo: 5, attempts: 1 }; raw = JSON.stringify(other); failed = false;
      expect(await updateSave(save, (): void => {}, storage)).toBe(true);
      expect(readSave(storage).journey['bamboo-1']).toEqual({ stars: 3, score: 320, combo: 5, attempts: 2 });
      await updateSave(save, (): void => {}, storage); expect(readSave(storage).journey['bamboo-1'].attempts).toBe(2);
      expect(log).toHaveBeenCalled();
    } finally { log.mockRestore(); }
  });
});
