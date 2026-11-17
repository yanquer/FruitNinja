// 验证高速滑动碰撞、模式处罚、连斩及暂停状态，防止核心玩法回归。
import { describe, expect, it } from 'vitest';
import { bombPenalty, comboBonus, segmentCircleEntry, segmentHitsCircle } from '../src/game/rules';
import { Session } from '../src/game/session';
import { LEVELS, levelStars, levelUnlocked, levelWave, recommendedLevel } from '../src/game/levels';

describe('轨迹碰撞', (): void => {
  it('按圆边界首次接触位置排序，支持起点在圆内和反向划动', (): void => {
    expect(segmentCircleEntry({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 0 }, 20)).toBeCloseTo(0.3);
    expect(segmentCircleEntry({ x: 100, y: 0 }, { x: 0, y: 0 }, { x: 50, y: 0 }, 20)).toBeCloseTo(0.3);
    expect(segmentCircleEntry({ x: 50, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 0 }, 20)).toBe(0);
    expect(segmentCircleEntry({ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 50, y: 0 }, 20)).toBe(1);
  });
  it('高速划过水果中心也能命中', (): void => {
    expect(segmentHitsCircle({ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 500, y: 0 }, 20)).toBe(true);
  });
  it('线段之外的延长线不算命中', (): void => {
    expect(segmentHitsCircle({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 40, y: 0 }, 10)).toBe(false);
  });
  it('切线计为命中，超过边界不算', (): void => {
    expect(segmentHitsCircle({ x: 0, y: 20 }, { x: 100, y: 20 }, { x: 50, y: 0 }, 20)).toBe(true);
    expect(segmentHitsCircle({ x: 0, y: 21 }, { x: 100, y: 21 }, { x: 50, y: 0 }, 20)).toBe(false);
  });
  it('静止指针命中圆内且不会产生除零', (): void => {
    expect(segmentHitsCircle({ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }, 20)).toBe(true);
    expect(segmentHitsCircle({ x: 50, y: 50 }, { x: 50, y: 50 }, { x: 5, y: 5 }, 20)).toBe(false);
  });
});

describe('十二关修行规则', (): void => {
  it('只开放首关，通过前一关后顺序开放，推荐进度来自实际星级', (): void => {
    expect(LEVELS).toHaveLength(12); expect(new Set(LEVELS.map((level): string => level.id)).size).toBe(12);
    expect(LEVELS.filter((level): boolean => levelUnlocked(level, {}))).toEqual([LEVELS[0]]);
    const records = { [LEVELS[0].id]: { stars: 1, score: 120, combo: 2, attempts: 1 } };
    expect(levelUnlocked(LEVELS[1], records)).toBe(true); expect(levelUnlocked(LEVELS[2], records)).toBe(false);
    expect(recommendedLevel(records)).toBe(LEVELS[1]);
  });
  it('同一波次可重现，首关没有炸弹和道具，教学按章节逐步暴露', (): void => {
    for (const level of LEVELS) for (let wave = 0; wave < 10; wave++) {
      expect(levelWave(level, wave)).toEqual(levelWave(level, wave));
      expect(levelWave(level, wave).count).toBeLessThanOrEqual(5);
    }
    expect(LEVELS.slice(0, 3).every((level): boolean => !level.bombs && !level.powers.length)).toBe(true);
    expect(LEVELS[5].powers).toEqual(['freeze']); expect(LEVELS[6].powers).toEqual(['double']);
  });
  it('关卡暂停冻结、漏果可继续、触雷三次结束，重开恢复完整状态', (): void => {
    const game = new Session(); game.start('arcade', LEVELS[3]);
    for (let index = 0; index < 8; index++) game.miss();
    expect(game.misses).toBe(8); expect(game.phase).toBe('playing');
    game.pause(); game.bomb(); game.tick(100); expect(game.elapsed).toBe(0); expect(game.bombHits).toBe(0);
    game.resume(); game.bomb(); game.bomb(); expect(game.phase).toBe('playing'); game.bomb();
    expect(game.result()).toMatchObject({ levelId: 'bamboo-4', stars: 0, bombHits: 3 });
    game.start('zen'); expect(game.level).toBeUndefined(); expect(game.bombHits).toBe(0);
  });
  it('星级要求时间、双目标与避弹均达标，二星不能掩盖未完成的连斩', (): void => {
    const level = LEVELS[1];
    const result = { score: 500, sliced: 30, combo: 3, bombHits: 0, elapsed: 28 };
    expect(levelStars(level, result)).toBe(3);
    expect(levelStars(level, { ...result, bombHits: 1 })).toBe(2);
    expect(levelStars(level, { ...result, score: 180 })).toBe(1);
    expect(levelStars(level, { ...result, combo: 2 })).toBe(0);
    expect(levelStars(level, { ...result, sliced: 17 })).toBe(0);
    expect(levelStars(level, { ...result, elapsed: 27.99 })).toBe(0);
    expect(levelStars(level, { ...result, bombHits: 3 })).toBe(0);
  });
  it('关卡使用独立时长和限定道具，自由模式不会沿用关卡时长', (): void => {
    const game = new Session(); game.start('arcade', LEVELS[5]); game.activate('double'); expect(game.multiplier).toBe(1);
    game.activate('freeze'); expect(game.effects.freeze).toBe(6); game.tick(100);
    expect(game.elapsed).toBe(34); expect(game.phase).toBe('over');
    game.start('arcade'); expect(game.duration).toBe(60); expect(game.level).toBeUndefined();
  });
});

describe('单局状态与计分', (): void => {
  it('街机双倍同时作用于切果与连斩，炸弹仍只扣十分', (): void => {
    const game = new Session(); game.start('arcade'); game.activate('double');
    game.slice(); game.slice(); game.slice(); expect(game.combo(3)).toBe(30);
    expect(game.score).toBe(90); game.bomb(); expect(game.score).toBe(80);
  });
  it('道具各自计时，同类刷新，暂停冻结，重新开始清空', (): void => {
    const game = new Session(); game.start('arcade'); game.activate('freeze'); game.tick(2);
    game.activate('double'); game.activate('freeze');
    expect(game.effects).toEqual({ freeze: 6, double: 6, frenzy: 0 });
    game.pause(); game.tick(100); game.activate('frenzy');
    expect(game.effects).toEqual({ freeze: 6, double: 6, frenzy: 0 });
    game.resume(); game.tick(6); expect(game.multiplier).toBe(1);
    game.activate('frenzy'); game.start('zen'); expect(game.effects.frenzy).toBe(0);
    game.activate('double'); game.slice(); expect(game.score).toBe(10);
  });
  it('缓速不延长街机倒计时，结束后不可激活道具', (): void => {
    const game = new Session(); game.start('arcade'); game.tick(59); game.activate('freeze'); game.tick(1);
    expect(game.phase).toBe('over'); game.activate('double'); expect(game.multiplier).toBe(1);
  });
  it('三枚起算连斩，额外每枚五分', (): void => {
    expect(comboBonus(2)).toBe(0); expect(comboBonus(3)).toBe(15); expect(comboBonus(8)).toBe(40);
  });
  it('经典漏三枚结束且结束后不能刷分', (): void => {
    const game = new Session(); game.start('classic'); game.slice(); game.miss(); game.miss();
    expect(game.phase).toBe('playing'); game.miss(); expect(game.phase).toBe('over');
    game.slice(); game.combo(6); expect(game.score).toBe(10);
  });
  it('经典触雷结束，街机触雷扣分且不为负数', (): void => {
    expect(bombPenalty('classic', 50)).toEqual({ score: 50, ended: true });
    expect(bombPenalty('arcade', 5)).toEqual({ score: 0, ended: false });
    const game = new Session(); game.start('arcade'); game.slice(); game.slice(); game.bomb();
    expect(game.score).toBe(10); expect(game.phase).toBe('playing');
  });
  it('禅意不受漏果和炸弹影响', (): void => {
    const game = new Session(); game.start('zen'); game.slice(); game.bomb();
    for (let i = 0; i < 10; i++) game.miss();
    expect(game.score).toBe(10); expect(game.misses).toBe(0); expect(game.phase).toBe('playing');
  });
  it('街机在六十秒结算，禅意在九十秒结算', (): void => {
    const game = new Session(); game.start('arcade'); game.tick(59.9); expect(game.phase).toBe('playing');
    game.tick(0.2); expect(game.phase).toBe('over'); expect(game.remaining).toBe(0);
    game.start('zen'); game.tick(60); expect(game.phase).toBe('playing'); game.tick(30); expect(game.phase).toBe('over');
  });
  it('经典不受计时限制', (): void => {
    const game = new Session(); game.start('classic'); game.tick(3600); expect(game.phase).toBe('playing');
  });
  it('暂停完全冻结时间、计分与失败状态', (): void => {
    const game = new Session(); game.start('arcade'); game.tick(10); game.pause(); game.tick(100); game.slice(); game.bomb();
    expect(game.elapsed).toBe(10); expect(game.score).toBe(0); expect(game.phase).toBe('paused');
    game.resume(); game.tick(1); expect(game.elapsed).toBe(11);
  });
  it('重开清空所有上局状态', (): void => {
    const game = new Session(); game.start('classic'); game.slice(); game.combo(3); game.miss(); game.tick(5); game.bomb(); game.start('zen');
    expect(game.result()).toMatchObject({ mode: 'zen', score: 0, sliced: 0, combo: 0, elapsed: 0, reason: '' });
    expect(game.misses).toBe(0);
  });
  it('无效时间增量被忽略，结束原因不被重复覆盖', (): void => {
    const game = new Session(); game.start('zen'); game.tick(-2); game.tick(NaN); expect(game.elapsed).toBe(0);
    game.finish('首个原因'); game.finish('第二个原因'); expect(game.reason).toBe('首个原因');
  });
});
