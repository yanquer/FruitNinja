// 管理经过校验的本地成绩与设置，在隐私模式或存储损坏时安全降级。
import type { Mode } from './game/rules';
import { availableBlade, type BladeId } from './game/blades';
import { LEVELS, type LevelRecord } from './game/levels';
export type ArtStyle = 'basic' | 'advanced';
export interface Settings { sound: boolean; particles: boolean; vibration: boolean; art: ArtStyle; blade: BladeId }
export interface RecordEntry { score: number; combo: number; rounds: number }
export interface SaveData { version: 1; settings: Settings; records: Record<Mode, RecordEntry>; totalFruit: number; journey: Record<string, LevelRecord> }
const KEY = 'fruit-dojo-save-v1';
const MIGRATION_KEY = KEY + '-pending-legacy-settings';
const settingKeys = ['art', 'blade', 'sound', 'particles', 'vibration'] as const;
const unreadLegacy = new WeakSet<SaveData>();

/** 供界面区分本次成绩已经写入、历史成绩仍待读取的情况。 */
export function hasPendingLegacy(save: SaveData): boolean { return unreadLegacy.has(save); }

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
  try {
    const text = (storage ?? localStorage).getItem(KEY);
    return text === null ? memory ?? defaultSave() : decodeSave(text);
  } catch (error) {
    console.warn('[storage] Unable to read local save; using defaults.', error);
    return memory ?? defaultSave();
  }
}

/** 读取失败可在内存降级，但写事务必须保留无法识别的原档。 */
function decodeSave(text: string): SaveData {
  const raw: unknown = JSON.parse(text);
  if (!raw || typeof raw !== 'object' || !('version' in raw) || raw.version !== 1) {
    throw new Error('Unsupported save format or version');
  }
  const fallback = defaultSave();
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
}

/** 保存成绩与设置；失败时告知界面，而不是中断游戏。 */
export function writeSave(data: SaveData, storage?: Pick<Storage, 'setItem'>): boolean {
  try { (storage ?? localStorage).setItem(KEY, JSON.stringify(data)); return true; }
  catch (error) { console.warn('[storage] Unable to persist local save.', error); return false; }
}

/** 旧 WebView 缺少原生深拷贝时，按存档自身的 JSON 格式隔离快照。 */
function cloneSave(save: SaveData): SaveData {
  return typeof structuredClone === 'function' ? structuredClone(save) : JSON.parse(JSON.stringify(save));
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

interface MigrationSave { save: SaveData; legacySettings?: (keyof Settings)[] }

/** 读取当前成绩；旧档访问恢复时，合并独立保存的新成绩与显式修改过的偏好。 */
function readTransactionSave(raw: string | null, base: SaveData, legacySettings?: (keyof Settings)[]): MigrationSave {
  const current = raw === null ? base : decodeSave(raw);
  if (raw !== null && !legacySettings) return { save: current };
  let legacy: SaveData;
  try {
    const legacyText = localStorage.getItem(KEY);
    if (legacyText === null) return { save: current };
    legacy = decodeSave(legacyText);
  } catch (error) {
    console.warn('[storage] Legacy save read failed; deferring migration.', error);
    return { save: raw === null ? defaultSave() : current, legacySettings: legacySettings ?? [] };
  }
  if (legacySettings) {
    const defaults = defaultSave();
    const edited = new Set<keyof Settings>(legacySettings);
    // 兼容仅更新主记录的旧标签页，其已保存的非默认选择同样需要保留。
    for (const key of settingKeys) if (current.settings[key] !== defaults.settings[key]) edited.add(key);
    mergePending(legacy, defaults, current, edited);
  }
  return { save: legacy };
}

/** 在浏览器读写事务内读取并更新完整存档，跨标签页由数据库保证原子性。 */
function transactSave(change: (raw: string | null, legacySettings?: (keyof Settings)[]) => MigrationSave, mode: IDBTransactionMode = 'readwrite'): Promise<SaveData> {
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
      if (settled || mode === 'readonly') { request.transaction?.abort(); return; }
      request.result.createObjectStore('saves');
    };
    request.onerror = (): void => finish(request.error);
    request.onblocked = (): void => finish(new Error('Save database upgrade blocked'));
    request.onsuccess = (): void => {
      database = request.result;
      if (settled) { database.close(); return; }
      database.onversionchange = (): void => database?.close();
      try {
        const active = database.transaction('saves', mode); transaction = active;
        let latest: SaveData;
        active.oncomplete = (): void => finish(undefined, latest);
        active.onabort = (): void => finish(failureCause ?? active.error ?? new Error('Save transaction aborted'));
        const records = active.objectStore('saves');
        // 同一事务按请求顺序读取；单独保存迁移标记，旧版标签页更新主记录也不会擦除它。
        const marker = records.get(MIGRATION_KEY);
        const read = records.get(KEY);
        read.onsuccess = (): void => {
          try {
            const legacySettings = Array.isArray(marker.result) ? settingKeys.filter((key): boolean => marker.result.includes(key)) : undefined;
            if (read.result !== undefined && typeof read.result !== 'string') throw new Error('Unexpected IndexedDB save type');
            const updated = change(read.result ?? null, legacySettings);
            latest = updated.save;
            if (mode === 'readonly') return;
            records.put(JSON.stringify(latest), KEY);
            if (updated.legacySettings) records.put(updated.legacySettings, MIGRATION_KEY);
            else if (legacySettings) records.delete(MIGRATION_KEY);
          } catch (error: unknown) { failureCause = error; active.abort(); }
        };
      } catch (error) {
        if (transaction) { failureCause = error; transaction.abort(); } else finish(error);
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
    let base = cloneSave(pending?.base ?? saveSnapshots.get(current) ?? current); let saved = false;
    /** 基于事务读取的数据应用增量，保留失败恢复所需的原始快照。 */
    const prepare = (latest: SaveData): SaveData => {
      base = cloneSave(latest); intended = cloneSave(latest);
      if (pending) mergePending(intended, pending.base, pending.changed, pending.settings);
      const before = { ...intended.settings };
      change(intended);
      // 即使连续失败期间改回原值，也保留显式修改过的字段及其最后选择。
      for (const key of settingKeys) {
        if (before[key] !== intended.settings[key]) changedSettings.add(key);
      }
      return intended;
    };
    try {
      if (storage) {
        const text = storage.getItem(KEY);
        saved = writeSave(prepare(text === null ? base : decodeSave(text)), storage);
      } else {
        let needsMigration = false;
        await transactSave((raw, legacySettings): MigrationSave => {
          const stored = readTransactionSave(raw, base, legacySettings);
          const save = prepare(stored.save);
          needsMigration = stored.legacySettings !== undefined;
          if (!stored.legacySettings) return { save };
          return { save, legacySettings: [...new Set([...stored.legacySettings, ...changedSettings])] };
        });
        if (needsMigration) unreadLegacy.add(current); else unreadLegacy.delete(current);
        saved = true;
      }
    } catch (error) {
      console.warn('[storage] Save transaction failed; retaining the change in memory.', error);
      if (!intended) {
        const firstRead = !storage && !pending && !saveSnapshots.has(current);
        prepare(firstRead ? readSave(undefined, base) : base);
      }
    }
    Object.assign(current.settings, intended!.settings); current.records = intended!.records; current.totalFruit = intended!.totalFruit; current.journey = intended!.journey;
    saveSnapshots.set(current, cloneSave(current));
    if (saved) pendingSaves.delete(current);
    else pendingSaves.set(current, { base, changed: cloneSave(current), settings: changedSettings });
    return saved;
  });
  saveQueue = operation.then((): void => {}, (): void => {});
  return operation;
}

/** 收藏页只读跨页解锁进度，合并本会话待存变化，不在试刀时提交或迁移存档。 */
export async function previewSave(current: SaveData): Promise<SaveData> {
  await saveQueue;
  const pending = pendingSaves.get(current);
  return transactSave((raw, marker): MigrationSave => {
    const data = readTransactionSave(raw, cloneSave(pending?.base ?? current), marker);
    if (pending) mergePending(data.save, pending.base, pending.changed, pending.settings);
    return data;
  }, 'readonly');
}
