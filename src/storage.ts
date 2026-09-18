// 管理经过校验的本地成绩与设置，在隐私模式或存储损坏时安全降级。
import type { Mode } from './game/rules';
export interface Settings { sound: boolean; particles: boolean; vibration: boolean }
export interface RecordEntry { score: number; combo: number; rounds: number }
export interface SaveData { version: 1; settings: Settings; records: Record<Mode, RecordEntry>; totalFruit: number }
const KEY = 'fruit-dojo-save-v1';

/** 创建独立的默认存档，避免共享可变对象污染下一次读取。 */
export function defaultSave(): SaveData {
  return { version: 1, settings: { sound: true, particles: true, vibration: true },
    records: { classic: { score: 0, combo: 0, rounds: 0 }, arcade: { score: 0, combo: 0, rounds: 0 }, zen: { score: 0, combo: 0, rounds: 0 } }, totalFruit: 0 };
}

/** 将外部存档数字限制为合理的非负整数。 */
function safeNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(1e9, Math.max(0, Math.floor(value))) : 0;
}

/** 读取并逐字段验证存档，不信任浏览器存储中的任意对象。 */
export function readSave(storage?: Pick<Storage, 'getItem'>): SaveData {
  const fallback = defaultSave();
  try {
    const raw: unknown = JSON.parse((storage ?? localStorage).getItem(KEY) ?? 'null');
    if (!raw || typeof raw !== 'object' || !('version' in raw) || raw.version !== 1) return fallback;
    const data = raw as Partial<SaveData>;
    for (const key of ['sound', 'particles', 'vibration'] as const) {
      if (typeof data.settings?.[key] === 'boolean') fallback.settings[key] = data.settings[key];
    }
    for (const mode of ['classic', 'arcade', 'zen'] as const) {
      const record = data.records?.[mode];
      if (record) fallback.records[mode] = { score: safeNumber(record.score), combo: safeNumber(record.combo), rounds: safeNumber(record.rounds) };
    }
    fallback.totalFruit = safeNumber(data.totalFruit);
    return fallback;
  } catch (error) {
    console.warn('[storage] Unable to read local save; using defaults.', error);
    return fallback;
  }
}

/** 保存成绩与设置；失败时告知界面，而不是中断游戏。 */
export function writeSave(data: SaveData, storage?: Pick<Storage, 'setItem'>): boolean {
  try { (storage ?? localStorage).setItem(KEY, JSON.stringify(data)); return true; }
  catch (error) { console.warn('[storage] Unable to persist local save.', error); return false; }
}
