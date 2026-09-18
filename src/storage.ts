// 管理经过校验的本地成绩与设置，在隐私模式或存储损坏时安全降级。
import type { Mode } from './game/rules';
export type ArtStyle = 'basic' | 'advanced';
export interface Settings { sound: boolean; particles: boolean; vibration: boolean; art: ArtStyle }
export interface RecordEntry { score: number; combo: number; rounds: number }
export interface SaveData { version: 1; settings: Settings; records: Record<Mode, RecordEntry>; totalFruit: number }
const KEY = 'fruit-dojo-save-v1';

/** 创建独立的默认存档，避免共享可变对象污染下一次读取。 */
export function defaultSave(): SaveData {
  return { version: 1, settings: { sound: true, particles: true, vibration: true, art: 'basic' },
    records: { classic: { score: 0, combo: 0, rounds: 0 }, arcade: { score: 0, combo: 0, rounds: 0 }, zen: { score: 0, combo: 0, rounds: 0 } }, totalFruit: 0 };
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
const pendingSaves = new WeakMap<SaveData, { base: SaveData; changed: SaveData }>();

/** 将此前未能写入的增量合并到最新存档，避免恢复存储时丢失本会话成绩。 */
function mergePending(latest: SaveData, base: SaveData, changed: SaveData): void {
  if (base.settings.art !== changed.settings.art) latest.settings.art = changed.settings.art;
  for (const key of ['sound', 'particles', 'vibration'] as const) {
    if (base.settings[key] !== changed.settings[key]) latest.settings[key] = changed.settings[key];
  }
  for (const mode of ['classic', 'arcade', 'zen'] as const) {
    latest.records[mode].score = Math.max(latest.records[mode].score, changed.records[mode].score);
    latest.records[mode].combo = Math.max(latest.records[mode].combo, changed.records[mode].combo);
    latest.records[mode].rounds += changed.records[mode].rounds - base.records[mode].rounds;
  }
  latest.totalFruit += changed.totalFruit - base.totalFruit;
}

/** 在浏览器读写事务内读取并更新完整存档，跨标签页由数据库保证原子性。 */
function transactSave(change: (raw: string | null) => SaveData): Promise<SaveData> {
  return new Promise((resolve, reject): void => {
    const request = indexedDB.open('fruit-dojo', 1);
    request.onupgradeneeded = (): void => { request.result.createObjectStore('saves'); };
    request.onerror = (): void => reject(request.error);
    request.onsuccess = (): void => {
      const database = request.result;
      const transaction = database.transaction('saves', 'readwrite');
      const records = transaction.objectStore('saves'); const read = records.get(KEY);
      let latest: SaveData;
      read.onsuccess = (): void => {
        try { latest = change(typeof read.result === 'string' ? read.result : null); records.put(JSON.stringify(latest), KEY); }
        catch (error) { transaction.abort(); reject(error); }
      };
      transaction.oncomplete = (): void => { database.close(); resolve(latest); };
      transaction.onabort = (): void => { database.close(); reject(transaction.error ?? new Error('Save transaction aborted')); };
    };
  });
}

/** 合并本次变化与未保存的增量，事务失败时保留内存状态供下次恢复。 */
export function updateSave(current: SaveData, change: (latest: SaveData) => void,
  storage?: Pick<Storage, 'getItem' | 'setItem'>): Promise<boolean> {
  const operation = saveQueue.then(async (): Promise<boolean> => {
    const pending = pendingSaves.get(current); let intended: SaveData | undefined;
    let base = structuredClone(pending?.base ?? current); let saved = false;
    /** 基于事务读取的数据应用增量，保留失败恢复所需的原始快照。 */
    const prepare = (latest: SaveData): SaveData => {
      base = structuredClone(latest); intended = structuredClone(latest);
      if (pending) mergePending(intended, pending.base, pending.changed);
      change(intended); return intended;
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
    Object.assign(current.settings, intended!.settings); current.records = intended!.records; current.totalFruit = intended!.totalFruit;
    if (saved) pendingSaves.delete(current);
    else pendingSaves.set(current, { base, changed: structuredClone(current) });
    return saved;
  });
  saveQueue = operation.then((): void => {}, (): void => {});
  return operation;
}
