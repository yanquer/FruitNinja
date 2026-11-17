// 管理经过校验的本地成绩与设置，在隐私模式或存储损坏时安全降级。
import type { Mode } from './game/rules';
import { availableBlade, type BladeId } from './game/blades';
import { LEVELS, type LevelRecord } from './game/levels';
export type ArtStyle = 'basic' | 'advanced';
export interface Settings { sound: boolean; particles: boolean; vibration: boolean; art: ArtStyle; blade: BladeId }
export interface RecordEntry { score: number; combo: number; rounds: number }
export interface SaveData { version: 1; settings: Settings; records: Record<Mode, RecordEntry>; totalFruit: number; journey: Record<string, LevelRecord> }
const KEY = 'fruit-dojo-save-v1';

/** 创建独立的默认存档，避免共享可变对象污染下一次读取。 */
export function defaultSave(): SaveData {
  return { version: 1, settings: { sound: true, particles: true, vibration: true, art: 'basic', blade: 'bamboo' },
    records: { classic: { score: 0, combo: 0, rounds: 0 }, arcade: { score: 0, combo: 0, rounds: 0 }, zen: { score: 0, combo: 0, rounds: 0 } }, totalFruit: 0, journey: {} };
}

/** 将外部存档数字限制为合理的非负整数。 */
function safeNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(1e9, Math.max(0, Math.floor(value))) : 0;
}

/** 读取并逐字段验证存档，不信任浏览器存储中的任意对象。 */
export function readSave(storage?: Pick<Storage, 'getItem'>, memory?: SaveData): SaveData {
  const fallback = defaultSave();
  try {
    const raw: unknown = JSON.parse((storage ?? localStorage).getItem(KEY) ?? 'null');
    if (!raw || typeof raw !== 'object' || !('version' in raw) || raw.version !== 1) return memory ?? fallback;
    const data = raw as Partial<SaveData>;
    for (const key of ['sound', 'particles', 'vibration'] as const) {
      if (typeof data.settings?.[key] === 'boolean') fallback.settings[key] = data.settings[key];
    }
    if (data.settings?.art === 'advanced') fallback.settings.art = 'advanced';
    for (const mode of ['classic', 'arcade', 'zen'] as const) {
      const record = data.records?.[mode];
      if (record) fallback.records[mode] = { score: safeNumber(record.score), combo: safeNumber(record.combo), rounds: safeNumber(record.rounds) };
    }
    fallback.totalFruit = safeNumber(data.totalFruit);
    for (const level of LEVELS) {
      const record = data.journey?.[level.id];
      if (record && typeof record === 'object') fallback.journey[level.id] = {
        stars: Math.min(3, safeNumber(record.stars)), score: safeNumber(record.score), combo: safeNumber(record.combo), attempts: safeNumber(record.attempts),
      };
    }
    fallback.settings.blade = availableBlade(data.settings?.blade, fallback);
    return fallback;
  } catch (error) {
    console.warn('[storage] Unable to read local save; using defaults.', error);
    return memory ?? fallback;
  }
}

/** 保存成绩与设置；失败时告知界面，而不是中断游戏。 */
export function writeSave(data: SaveData, storage?: Pick<Storage, 'setItem'>): boolean {
  try { (storage ?? localStorage).setItem(KEY, JSON.stringify(data)); return true; }
  catch (error) { console.warn('[storage] Unable to persist local save.', error); return false; }
}

let saveQueue: Promise<void> = Promise.resolve();
const pendingSaves = new WeakMap<SaveData, { base: SaveData; changed: SaveData; settings: Set<keyof Settings> }>();
const saveSnapshots = new WeakMap<SaveData, SaveData>();

/** 将此前未能写入的增量合并到最新存档，避免恢复存储时丢失本会话成绩。 */
function mergePending(latest: SaveData, base: SaveData, changed: SaveData, settings: ReadonlySet<keyof Settings>): void {
  if (settings.has('art')) latest.settings.art = changed.settings.art;
  if (settings.has('blade')) latest.settings.blade = changed.settings.blade;
  for (const key of ['sound', 'particles', 'vibration'] as const) {
    if (settings.has(key)) latest.settings[key] = changed.settings[key];
  }
  for (const mode of ['classic', 'arcade', 'zen'] as const) {
    latest.records[mode].score = Math.max(latest.records[mode].score, changed.records[mode].score);
    latest.records[mode].combo = Math.max(latest.records[mode].combo, changed.records[mode].combo);
    latest.records[mode].rounds += changed.records[mode].rounds - base.records[mode].rounds;
  }
  latest.totalFruit += changed.totalFruit - base.totalFruit;
  for (const [id, record] of Object.entries(changed.journey)) {
    const current = latest.journey[id] ?? { stars: 0, score: 0, combo: 0, attempts: 0 };
    latest.journey[id] = { stars: Math.max(current.stars, record.stars), score: Math.max(current.score, record.score),
      combo: Math.max(current.combo, record.combo), attempts: current.attempts + record.attempts - (base.journey[id]?.attempts ?? 0) };
  }
}

/** 在浏览器读写事务内读取并更新完整存档，跨标签页由数据库保证原子性。 */
function transactSave(change: (raw: string | null) => SaveData): Promise<SaveData> {
  return new Promise((resolve, reject): void => {
    let settled = false; let database: IDBDatabase | undefined; let transaction: IDBTransaction | undefined; let failureCause: unknown;
    /** 只在结果确定后释放连接，避免超时后仍提交造成重试重复累计。 */
    const finish = (error?: unknown, latest?: SaveData): void => {
      if (settled) return;
      settled = true; clearTimeout(timeout); database?.close();
      if (latest) resolve(latest); else reject(error);
    };
    const timeout = setTimeout((): void => {
      if (!transaction) { finish(new Error('Save database open timed out')); return; }
      // 已创建的事务必须等待取消或提交结果，不能仅让 Promise 超时。
      try { failureCause = new Error('Save transaction timed out'); transaction.abort(); } catch { /* 事务已结束时由完成事件提供最终结果。 */ }
    }, 5000);
    let request: IDBOpenDBRequest;
    try { request = indexedDB.open('fruit-dojo', 1); }
    catch (error) { finish(error); return; }
    request.onupgradeneeded = (): void => {
      if (settled) { request.transaction?.abort(); return; }
      request.result.createObjectStore('saves');
    };
    request.onerror = (): void => finish(request.error);
    request.onblocked = (): void => finish(new Error('Save database upgrade blocked'));
    request.onsuccess = (): void => {
      database = request.result;
      if (settled) { database.close(); return; }
      database.onversionchange = (): void => database?.close();
      try {
        const active = database.transaction('saves', 'readwrite'); transaction = active;
        let latest: SaveData;
        active.oncomplete = (): void => finish(undefined, latest);
        active.onabort = (): void => finish(failureCause ?? active.error ?? new Error('Save transaction aborted'));
        const records = active.objectStore('saves'); const read = records.get(KEY);
        read.onsuccess = (): void => {
          try { latest = change(typeof read.result === 'string' ? read.result : null); records.put(JSON.stringify(latest), KEY); }
          catch (error: unknown) { failureCause = error; active.abort(); }
        };
      } catch (error) {
        if (transaction) transaction.abort(); else finish(error);
      }
    };
  });
}

/** 合并本次变化与未保存的增量，事务失败时保留内存状态供下次恢复。 */
export function updateSave(current: SaveData, change: (latest: SaveData) => void,
  storage?: Pick<Storage, 'getItem' | 'setItem'>): Promise<boolean> {
  const operation = saveQueue.then(async (): Promise<boolean> => {
    const pending = pendingSaves.get(current); let intended: SaveData | undefined;
    const changedSettings = new Set<keyof Settings>(pending?.settings);
    // 界面可能已乐观修改设置；失败恢复的基线必须取上次完成保存流程的快照。
    let base = structuredClone(pending?.base ?? saveSnapshots.get(current) ?? current); let saved = false;
    /** 基于事务读取的数据应用增量，保留失败恢复所需的原始快照。 */
    const prepare = (latest: SaveData): SaveData => {
      base = structuredClone(latest); intended = structuredClone(latest);
      if (pending) mergePending(intended, pending.base, pending.changed, pending.settings);
      const before = { ...intended.settings };
      change(intended);
      // 即使连续失败期间改回原值，也保留显式修改过的字段及其最后选择。
      for (const key of ['art', 'blade', 'sound', 'particles', 'vibration'] as const) {
        if (before[key] !== intended.settings[key]) changedSettings.add(key);
      }
      return intended;
    };
    try {
      if (storage) saved = writeSave(prepare(readSave(storage, base)), storage);
      else {
        await transactSave((raw: string | null): SaveData => prepare(readSave({ getItem: (): string | null => raw }, base)));
        saved = true;
      }
    } catch (error) {
      console.warn('[storage] Save transaction failed; retaining the change in memory.', error);
      if (!intended) prepare(base);
    }
    Object.assign(current.settings, intended!.settings); current.records = intended!.records; current.totalFruit = intended!.totalFruit; current.journey = intended!.journey;
    saveSnapshots.set(current, structuredClone(current));
    if (saved) pendingSaves.delete(current);
    else pendingSaves.set(current, { base, changed: structuredClone(current), settings: changedSettings });
    return saved;
  });
  saveQueue = operation.then((): void => {}, (): void => {});
  return operation;
}
