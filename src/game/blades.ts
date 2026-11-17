// 定义成就刀刃与共用刀光绘制，提供纯外观奖励，不改变碰撞或计分。
import { achievements } from './achievements';
import type { SaveData } from '../storage';
import type { Point } from './rules';

export type BladeId = 'bamboo' | 'frost' | 'sunset' | 'blossom';
export interface Blade { id: BladeId; name: string; description: string; color: string; core: string; achievement?: string }
export const BLADES: readonly Blade[] = [
  { id: 'bamboo', name: '竹影', description: '青竹掠影，落刀干净利落。', color: '#b4e9b4', core: '#fffdeb' },
  { id: 'frost', name: '霜月', description: '月白冰蓝，一线清光划过。', color: '#87d9f4', core: '#effcff', achievement: 'first' },
  { id: 'sunset', name: '落日', description: '暖橘映金，把夕阳留在刀锋。', color: '#ffac65', core: '#fff0bf', achievement: 'hundred' },
  { id: 'blossom', name: '花信', description: '一抹桃粉，连斩间春意绽放。', color: '#f49dc6', core: '#ffeaf5', achievement: 'combo' },
];

/** 从已完成战绩推导装备进度，不单独维护解锁标记。 */
export function bladeProgress(blade: Blade, save: SaveData): { unlocked: boolean; value: number; target: number; description: string } {
  const goal = achievements(save).find((item): boolean => item.id === blade.achievement);
  return goal ? { unlocked: goal.value >= goal.target, value: Math.min(goal.value, goal.target), target: goal.target, description: goal.description }
    : { unlocked: true, value: 1, target: 1, description: '初始刀刃，随时可用' };
}

/** 校验装备名称和解锁条件，旧存档或非法选择回退到竹影。 */
export function availableBlade(value: unknown, save: SaveData): BladeId {
  const blade = BLADES.find((item): boolean => item.id === value);
  return blade && bladeProgress(blade, save).unlocked ? blade.id : 'bamboo';
}

/** 共用真实挥刀及静态预览的外沿与内芯绘制，恢复透明度以免影响后续画面。 */
export function drawBladeSegment(ctx: CanvasRenderingContext2D, from: Point, to: Point, blade: Blade, opacity: number, scale: number = 1): void {
  ctx.globalAlpha = opacity * 0.42; ctx.strokeStyle = blade.color; ctx.lineWidth = 12 * opacity * scale;
  ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
  ctx.globalAlpha = opacity; ctx.strokeStyle = blade.core; ctx.lineWidth = 3 * opacity * scale; ctx.stroke();
  ctx.globalAlpha = 1;
}
