// 定义游戏模式、连续线段碰撞和计分规则，供游戏循环与测试共同使用。
export type Mode = 'classic' | 'arcade' | 'zen';
export type PowerUp = 'freeze' | 'double' | 'frenzy';
export const POWER_UPS: Record<PowerUp, { name: string; color: string; mark: string; description: string }> = {
  freeze: { name: '缓速', color: '#9ae6ff', mark: '慢', description: '水果减速，持续 6 秒' },
  double: { name: '双倍', color: '#ffdc78', mark: '×2', description: '切果与连斩双倍得分，持续 6 秒' },
  frenzy: { name: '狂热', color: '#f4a2cb', mark: '狂', description: '密集抛果、不再生成炸弹，持续 6 秒' },
};
export type FruitKind = 'watermelon' | 'orange' | 'kiwi' | 'apple' | 'plum' | 'bomb';
export interface Point { x: number; y: number }
export interface ModeInfo { name: string; subtitle: string; description: string; seconds: number; bombs: boolean }
export const MODES: Record<Mode, ModeInfo> = {
  classic: { name: '经典模式', subtitle: '刀锋试炼', description: '三次漏果机会，切勿碰到炸弹。', seconds: 0, bombs: true },
  arcade: { name: '街机模式', subtitle: '争分夺秒', description: '60 秒冲刺，切开特殊果触发道具；炸弹扣 10 分。', seconds: 60, bombs: true },
  zen: { name: '禅意模式', subtitle: '自在一刻', description: '90 秒纯粹切果，没有炸弹，没有失误。', seconds: 90, bombs: false },
};
export const FRUITS: FruitKind[] = ['watermelon', 'orange', 'kiwi', 'apple', 'plum'];
export const JUICE: Record<FruitKind, string> = {
  watermelon: '#ff5c73', orange: '#ffb640', kiwi: '#b3dc51', apple: '#ff6d61', plum: '#bc8aef', bomb: '#d6b69b',
};

/** 计算滑动线段到水果中心的距离，避免快速挥刀穿过水果却未命中。 */
export function segmentHitsCircle(from: Point, to: Point, center: Point, radius: number): boolean {
  return segmentCircleEntry(from, to, center, radius) !== null;
}

/** 返回刀锋首次进入碰撞圆的线段比例，供同一刀势按实际经过顺序结算。 */
export function segmentCircleEntry(from: Point, to: Point, center: Point, radius: number): number | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = dx * dx + dy * dy;
  const offsetX = from.x - center.x; const offsetY = from.y - center.y;
  const distance = offsetX * offsetX + offsetY * offsetY - radius * radius;
  if (distance <= 0) return 0;
  if (length === 0) return null;
  const projection = offsetX * dx + offsetY * dy;
  const discriminant = projection * projection - length * distance;
  if (discriminant < 0) return null;
  const entry = (-projection - Math.sqrt(discriminant)) / length;
  return entry >= 0 && entry <= 1 ? entry : null;
}

/** 三连斩及以上获得额外奖励，单果始终为十分。 */
export function comboBonus(count: number): number { return count >= 3 ? count * 5 : 0; }

/** 根据模式处理炸弹处罚；经典模式直接结束。 */
export function bombPenalty(mode: Mode, score: number): { score: number; ended: boolean } {
  return { score: mode === 'arcade' ? Math.max(0, score - 10) : score, ended: mode === 'classic' };
}
