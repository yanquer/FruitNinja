// 从现有战绩推导成就进度，兼容旧存档且无需维护重复的解锁数据。
import type { SaveData } from '../storage';
export interface Achievement { id: string; name: string; description: string; value: number; target: number }

/** 复用已保存的战绩计算六项长期目标，所有进度均来自真实完成的对局。 */
export function achievements(save: SaveData): Achievement[] {
  const records = Object.values(save.records);
  const journey = Object.values(save.journey);
  return [
    { id: 'first', name: '初入道场', description: '完成第一局游戏', value: records.reduce((sum, record): number => sum + record.rounds, 0) + journey.reduce((sum, record): number => sum + record.attempts, 0), target: 1 },
    { id: 'hundred', name: '百果斩', description: '累计切开 100 枚水果', value: save.totalFruit, target: 100 },
    { id: 'combo', name: '一刀五果', description: '达成一次 5 连斩', value: Math.max(...records.map((record): number => record.combo), ...journey.map((record): number => record.combo)), target: 5 },
    { id: 'explorer', name: '三境修行', description: '三种模式各完成一局', value: records.filter((record): boolean => record.rounds > 0).length, target: 3 },
    { id: 'classic', name: '刀锋高手', description: '经典模式达到 200 分', value: save.records.classic.score, target: 200 },
    { id: 'thousand', name: '千果达人', description: '累计切开 1,000 枚水果', value: save.totalFruit, target: 1000 },
  ];
}
