// 独立于渲染的单局状态机，统一处理计分、漏果、炸弹、暂停与倒计时。
import { MODES, bombPenalty, comboBonus, type Mode, type PowerUp } from './rules';
export type Phase = 'menu' | 'playing' | 'paused' | 'over';
export interface GameResult { mode: Mode; score: number; sliced: number; combo: number; elapsed: number; reason: string }
/** 保存单局状态，只有 playing 状态允许改变游戏进度。 */
export class Session {
  phase: Phase = 'menu';
  mode: Mode = 'classic';
  score = 0;
  sliced = 0;
  misses = 0;
  bestCombo = 0;
  elapsed = 0;
  reason = '';
  effects: Record<PowerUp, number> = { freeze: 0, double: 0, frenzy: 0 };

  /** 重置所有单局数据并进入游戏。 */
  start(mode: Mode): void {
    this.mode = mode; this.phase = 'playing'; this.score = 0; this.sliced = 0;
    this.misses = 0; this.bestCombo = 0; this.elapsed = 0; this.reason = '';
    this.effects = { freeze: 0, double: 0, frenzy: 0 };
  }
  /** 获取当前模式剩余秒数。 */
  get remaining(): number { return Math.max(0, MODES[this.mode].seconds - this.elapsed); }
  /** 推进游戏时间，限时模式到点自动结算。 */
  tick(seconds: number): void {
    if (this.phase !== 'playing' || !Number.isFinite(seconds) || seconds < 0) return;
    this.elapsed += seconds;
    for (const effect of Object.keys(this.effects) as PowerUp[]) this.effects[effect] = Math.max(0, this.effects[effect] - seconds);
    if (MODES[this.mode].seconds && this.remaining <= 0) this.finish('时间到，收刀！');
  }
  /** 命中一枚普通水果。 */
  slice(): void { if (this.phase === 'playing') { this.score += 10 * this.multiplier; this.sliced++; } }
  /** 双倍道具只影响切果和连斩奖励，不改变炸弹扣分。 */
  get multiplier(): number { return this.effects.double > 0 ? 2 : 1; }
  /** 街机特殊果刷新对应效果；不同道具可并存，同类不无限叠加时长。 */
  activate(effect: PowerUp): void {
    if (this.phase === 'playing' && this.mode === 'arcade') this.effects[effect] = 6;
  }
  /** 一次连续刀势结束后结算连斩额外分数。 */
  combo(count: number): number {
    if (this.phase !== 'playing') return 0;
    this.bestCombo = Math.max(this.bestCombo, count);
    const bonus = comboBonus(count) * this.multiplier; this.score += bonus; return bonus;
  }
  /** 仅经典模式记录漏果，三次漏果结束。 */
  miss(): void {
    if (this.phase !== 'playing' || this.mode !== 'classic') return;
    this.misses++; if (this.misses >= 3) this.finish('漏掉三枚水果，下次再接再厉。');
  }
  /** 执行模式对应的炸弹惩罚。 */
  bomb(): void {
    if (this.phase !== 'playing' || this.mode === 'zen') return;
    const result = bombPenalty(this.mode, this.score); this.score = result.score;
    if (result.ended) this.finish('碰到炸弹啦，下次留意刀锋。');
  }
  /** 只允许活动中的单局暂停。 */
  pause(): void { if (this.phase === 'playing') this.phase = 'paused'; }
  /** 恢复暂停的游戏而不重置倒计时。 */
  resume(): void { if (this.phase === 'paused') this.phase = 'playing'; }
  /** 结束当前局，阻止重复结算改变原因。 */
  finish(reason: string): void { if (this.phase === 'playing') { this.phase = 'over'; this.reason = reason; } }
  /** 生成无引用共享的结算数据。 */
  result(): GameResult {
    return { mode: this.mode, score: this.score, sliced: this.sliced, combo: this.bestCombo, elapsed: this.elapsed, reason: this.reason };
  }
}
