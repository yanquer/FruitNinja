// 使用可控帧时钟与输入夹具验证真实引擎的计时、连斩结算及生命周期边界。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameEngine, type EngineCallbacks } from '../src/game/engine';
import { defaultSave } from '../src/storage';
import type { FruitKind, Point, PowerUp } from '../src/game/rules';
import { loadAdvancedArt } from '../src/game/advanced-art';
import { fruitSprite, paintLandscape } from '../src/game/art';
import * as blades from '../src/game/blades';
import { LEVELS, type Level } from '../src/game/levels';

vi.mock('../src/game/art', (): object => ({ paintLandscape: vi.fn(), fruitSprite: vi.fn() }));
vi.mock('../src/game/advanced-art', (): object => ({ loadAdvancedArt: vi.fn() }));
interface Fruit extends Point { delay?: number; id: number; kind: FruitKind; vx: number; vy: number; radius: number; rotation: number; spin: number; power?: PowerUp }
interface EngineProbe {
  fruits: Fruit[];
  strokes: Map<number, { point: Point; count: number; lastHit: number }>;
  clock: number;
  lastTime: number;
  update: (delta: number) => void;
  frame: (time: number) => void;
  resize: () => void;
  cut: (from: Point, to: Point, pointer: number) => void;
  endStroke: (pointer: number) => void;
  spawn: () => void;
  waveIndex: number;
  particles: unknown[];
  halves: Fruit[];
  trails: Point[];
  labels: (Point & { text: string })[];
  canvas: HTMLCanvasElement;
  render: () => void;
}
let engine: GameEngine;
let probe: EngineProbe;
let callbacks: EngineCallbacks;

/** 创建固定位置的水果或炸弹，消除随机抛物线对规则断言的干扰。 */
function fruit(id: number, x: number, kind: FruitKind = 'apple', y = 200): Fruit {
  return { id, x, y, kind, vx: 0, vy: 0, radius: 20, rotation: 0, spin: 0 };
}

/** 用真实碰撞流程切开三枚水果，保留尚未抬手的刀势。 */
function pendingCombo(pointer = 1): void {
  probe.fruits = [fruit(1, 100), fruit(2, 160), fruit(3, 220)];
  probe.strokes.set(pointer, { point: { x: 50, y: 200 }, count: 0, lastHit: probe.clock });
  probe.cut({ x: 50, y: 200 }, { x: 260, y: 200 }, pointer);
  expect(engine.session.score).toBe(30);
}

beforeEach((): void => {
  /** 画布夹具仅接收绘制指令，逐帧测试无需为每次方法读取分配调用记录。 */
  const draw = (): void => {};
  const canvas = Object.assign(new EventTarget(), {
    setPointerCapture: vi.fn(),
    getContext: (): object => new Proxy({}, { get: (_, key): unknown => key === 'measureText' ? () => ({ width: 144 }) : draw }),
    getBoundingClientRect: (): object => ({ width: 800, height: 600, left: 0, top: 0 }),
  });
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false, createElement: (): object => canvas }));
  vi.stubGlobal('window', new EventTarget());
  const motion = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', (): object => motion);
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('ResizeObserver', class {
    /** 测试通过探针显式触发尺寸变化。 */
    observe(): void {}
    /** 无实际观察器资源需要清理。 */
    disconnect(): void {}
  });
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  callbacks = { update: vi.fn(), end: vi.fn(), pause: vi.fn() };
  engine = new GameEngine(canvas as unknown as HTMLCanvasElement, { ...defaultSave().settings, sound: false, vibration: false }, callbacks);
  probe = engine as unknown as EngineProbe;
});
afterEach((): void => { engine.destroy(); vi.unstubAllGlobals(); });

describe('果阵节奏与连续切割', (): void => {
  it.each([20, 60, 120])('%i FPS 下双簇错峰，尚未出场的水果不能误切，暂停不消耗时差', (fps): void => {
    engine.start('arcade', LEVELS[2]);
    for (let i = 0; i < 1.4 * fps; i++) probe.update(1 / fps);
    const [first, , late] = probe.fruits;
    expect(first.y).toBeLessThan(600);
    expect(late.y).toBeGreaterThan(600);
    const wait = late.delay;
    expect(wait).toBeGreaterThan(0);
    probe.strokes.set(1, { point: late, count: 0, lastHit: probe.clock });
    probe.cut(late, late, 1);
    expect(engine.session.sliced).toBe(0);
    engine.pause(); probe.update(2);
    expect(late.delay).toBe(wait);
    engine.resume();
    for (let i = 0; i < 0.4 * fps; i++) probe.update(1 / fps);
    expect(late.y).toBeLessThan(600);
  });

  it('初学横排仍能横扫五连，末关扇形需沿弧线连接高低果', (): void => {
    /** 以相同出刀时刻和移动耗时对照两条刀路。 */
    function sweep(level: Level, follow: boolean): number {
      engine.start('arcade', level);
      for (let i = 0; i < 132; i++) probe.update(1 / 60);
      const points = probe.fruits.map(({ x, y }) => ({ x, y }));
      const from = { x: 100, y: points[0].y };
      probe.strokes.set(1, { point: from, count: 0, lastHit: probe.clock });
      let previous = from;
      for (const point of points) {
        const next = follow ? point : { x: point.x, y: from.y };
        probe.cut(previous, next, 1); previous = next;
        probe.update(0.05);
      }
      probe.endStroke(1);
      return engine.session.bestCombo;
    }
    expect(sweep(LEVELS[1], false)).toBe(5);
    expect(sweep(LEVELS[11], false)).toBeLessThan(5);
    expect(sweep(LEVELS[11], true)).toBe(5);
  });

  it.each(['classic', 'arcade', 'zen'] as const)('%s 在同一随机输入下保留齐发并轮换错峰', (mode): void => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      engine.start(mode); probe.spawn();
      expect(probe.fruits.every(fruit => !fruit.delay)).toBe(true);
      probe.fruits = []; probe.spawn();
      const first = probe.fruits[0]; const last = probe.fruits.at(-1)!;
      expect(first.delay).toBe(0);
      expect(last.delay).toBeGreaterThan(0);
      expect(first.vy).toBeLessThan(last.vy);
      engine.start(mode); probe.spawn();
      expect(probe.fruits.every(fruit => !fruit.delay)).toBe(true);
    } finally { random.mockRestore(); }
  });
});

describe('引擎真实时间', (): void => {
  it.each(LEVELS)('$id 的正式波次能够通过真实碰撞达成三星', (level: Level): void => {
    engine.start('arcade', level);
    for (let frame = 0; frame < level.seconds * 60 + 2 && engine.session.phase === 'playing'; frame++) {
      probe.update(1 / 60);
      const ripe = probe.fruits.some((item): boolean => item.kind !== 'bomb' && item.vy > -20 && item.vy < 20);
      if (!ripe) continue;
      const targets = probe.fruits.filter((item): boolean => item.kind !== 'bomb' && item.y > 120 && item.y < 540);
      probe.strokes.set(1, { point: { x: 0, y: 0 }, count: 0, lastHit: probe.clock });
      for (const target of targets) probe.cut(target, target, 1);
      probe.endStroke(1);
    }
    expect(engine.session.result(), level.id).toMatchObject({ stars: 3, bombHits: 0 });
  });
  it.each([20, 30, 60])('%i FPS 下首关波次数与规则计时保持一致', (fps: number): void => {
    engine.start('arcade', LEVELS[0]);
    for (let frame = 0; frame < fps * 10; frame++) probe.update(1 / fps);
    expect(engine.session.elapsed).toBeCloseTo(10); expect(engine.waveStatus).toBe('第 4 波');
  });
  // 同时保留旧版 1.6 秒波距的精确边界，并验证新波距未累积帧误差。
  for (const [level, deadline] of [[{ ...LEVELS[11], interval: 1.6 }, 44.4], [LEVELS[11], 43.44]] as const) {
    it.each([20, 30, 60, 90, 120, 144])(`%i FPS 下出师一刀第 25 波在 ${deadline} 秒抛出`, (fps: number): void => {
      engine.start('arcade', level);
      let releases = 0;
      for (let frame = 0; frame < Math.ceil(deadline * fps); frame++) {
        probe.update(1 / fps);
        if (probe.fruits.length) {
          releases++;
          if (releases === 25) expect(frame + 1).toBe(Math.ceil(deadline * fps));
          probe.fruits = [];
        }
      }
      expect(releases).toBe(25);
    });
  }
  it.each(LEVELS)('$id 基础末波在结束前完整入屏并留出一次预告长度的出刀时间', (level: Level): void => {
    const waves = [9, 11, 12, 13, 14, 16, 17, 18, 18, 20, 22, 25][LEVELS.indexOf(level)];
    engine.start('arcade', level);
    for (let i = 0; i < (level.seconds - 0.5) * 60; i++) probe.update(1 / 60);
    const targets = probe.fruits.filter(f => f.kind !== 'bomb');
    expect(targets).toHaveLength([2, 5, 4, 5, 5, 5, 5, 5, 4, 5, 5, 5][LEVELS.indexOf(level)]);
    expect(targets.every(f => f.y + f.radius <= 600)).toBe(true);
    expect(engine.waveStatus).toBe(`第 ${waves} 波`);
    for (let i = 0; i < 31; i++) probe.update(1 / 60);
    expect(probe.waveIndex).toBe(waves);
  });
  it.each([[3, 13], [9, 20], [1, 11]])('第 %i 号配置只预告能在结束前抛出的 %i 波', (index, waves): void => {
    const level = LEVELS[index];
    engine.start('arcade', level);
    for (let frame = 0; frame < level.seconds * 60 - 1; frame++) probe.update(1 / 60);
    expect(engine.waveStatus).toBe(`第 ${waves} 波`);
    expect(probe.waveIndex).toBe(waves);
  });
  it.each([[1, 0], [4, 4]])('金色时机第 %i 号波次从预告侧起刀能让整排享受双倍', (wave, slot): void => {
    engine.start('arcade', LEVELS[6]); probe.waveIndex = wave; probe.spawn();
    for (let i = 0; i < 100; i++) probe.update(1 / 60);
    expect(probe.fruits.findIndex(item => item.power === 'double')).toBe(slot);
    const targets = slot ? [...probe.fruits].reverse() : probe.fruits.slice();
    probe.strokes.set(1, { point: targets[0], count: 0, lastHit: probe.clock });
    targets.forEach((point, index) => probe.cut(targets[index - 1] ?? point, point, 1));
    probe.endStroke(1);
    expect(engine.session.score).toBe(150);
  });
  it('真实切割特殊果触发双倍，特殊果自身计分只发生一次', (): void => {
    engine.start('arcade'); probe.fruits = [{ ...fruit(1, 100), power: 'double' }];
    probe.strokes.set(1, { point: { x: 50, y: 200 }, count: 0, lastHit: 0 });
    probe.cut({ x: 50, y: 200 }, { x: 150, y: 200 }, 1);
    probe.cut({ x: 50, y: 200 }, { x: 150, y: 200 }, 1);
    expect(engine.session.score).toBe(20); expect(engine.session.effects.double).toBe(6);
  });
  it('缓速特殊果不打断同一刀中的普通果连斩', (): void => {
    engine.start('arcade'); probe.fruits = [fruit(1, 100), { ...fruit(2, 160), power: 'freeze' }, fruit(3, 220)];
    probe.strokes.set(1, { point: { x: 50, y: 200 }, count: 0, lastHit: 0 });
    probe.cut({ x: 50, y: 200 }, { x: 260, y: 200 }, 1); probe.endStroke(1);
    expect(engine.session.score).toBe(45); expect(engine.session.bestCombo).toBe(3);
  });
  it('双倍到期前兑现未抬手的连斩，抬手不重复结算', (): void => {
    engine.start('arcade'); engine.session.activate('double'); engine.session.effects.double = 0.01;
    probe.strokes.set(1, { point: { x: 50, y: 200 }, count: 3, lastHit: 0 });
    probe.update(0.02); expect(engine.session.score).toBe(30);
    probe.endStroke(1); expect(engine.session.score).toBe(30);
  });
  it('缓速只减慢物理，真实时间照常推进', (): void => {
    engine.start('arcade'); probe.fruits = [{ ...fruit(1, 100), vx: 100 }]; engine.session.activate('freeze');
    probe.update(0.02); expect(probe.fruits[0].x).toBeCloseTo(101.1); expect(engine.session.elapsed).toBe(0.02);
  });
  it.each(['预告时狂热', '出场前开启狂热', '无狂热'])('%s 时出场炸弹必须经过预警', (state: string): void => {
    engine.start('arcade', LEVELS[8]); probe.waveIndex = 2;
    if (state === '预告时狂热') engine.session.effects.frenzy = 0.45;
    probe.spawn();
    if (state === '出场前开启狂热') engine.session.activate('frenzy');
    for (let frame = 0; frame < 34; frame++) probe.update(1 / 60);
    expect(probe.fruits.filter(item => item.kind !== 'bomb')).toHaveLength(4);
    expect(probe.fruits.some(item => item.kind === 'bomb')).toBe(state === '无狂热');
  });
  it.each([3, 9, 11])('第 %i 号配置的雷道与跨波果实保持分离，首章固定、后两章换位', (index): void => {
    const level = LEVELS[index];
    engine.start('arcade', level);
    const lanes = new Set<number>();
    let nearest = Infinity;
    for (let i = 0; i < 60 * level.seconds; i++) {
      if (level.powers.includes('freeze')) engine.session.activate('freeze');
      probe.update(1 / 60);
      for (const bomb of probe.fruits.filter(f => f.kind === 'bomb' && f.y < 600)) {
        lanes.add(Math.round(Math.min(bomb.x, 800 - bomb.x)));
        for (const fruit of probe.fruits) {
          if (fruit.kind === 'bomb' || fruit.y > 600) continue;
          nearest = Math.min(nearest, Math.hypot(bomb.x - fruit.x, bomb.y - fruit.y) - bomb.radius - fruit.radius);
        }
      }
    }
    expect(lanes.size).toBe(level.chapter === 0 ? 1 : 2);
    expect(Number.isFinite(nearest)).toBe(true);
    expect(nearest).toBeGreaterThan(0);
  });
  it('跨波重叠时炸弹置顶，双倍果移出危险区域后恢复标记', (): void => {
    engine.start('arcade');
    const bomb = fruit(1, 200, 'bomb');
    const power: Fruit = { ...fruit(2, 200), power: 'double' };
    probe.fruits = [bomb, power];
    const draw = vi.spyOn(probe as EngineProbe & { drawPower: (item: Fruit) => void }, 'drawPower');
    try {
      probe.render();
      expect(vi.mocked(fruitSprite).mock.calls.slice(-2).map(call => call[0])).toEqual(['apple', 'bomb']);
      expect(draw).not.toHaveBeenCalled();
      expect(probe.fruits).toEqual([bomb, power]);
      power.x += 50; probe.render();
      expect(draw).toHaveBeenCalledWith(power);
    } finally { draw.mockRestore(); }
  });
  it('狂热不生成炸弹，单波严格限制在二十枚以内', (): void => {
    engine.start('arcade'); engine.session.tick(10); engine.session.activate('frenzy');
    probe.fruits = Array.from({ length: 19 }, (_, id): Fruit => fruit(id, 100)); probe.spawn();
    expect(probe.fruits).toHaveLength(20); expect(probe.fruits.some((item): boolean => item.kind === 'bomb')).toBe(false);
  });
  it('关闭果汁特效后不产生粒子，切果得分照常', (): void => {
    engine.start('zen'); engine.settings.particles = false; pendingCombo();
    expect(probe.particles).toHaveLength(0);
  });
  it.each([20, 30, 60])('%i FPS 下街机仍在实际六十秒结束', (fps: number): void => {
    engine.start('arcade'); probe.lastTime = 1000;
    for (let i = 1; i <= fps * 60 + 1; i++) probe.frame(1000 + i * 1000 / fps);
    expect(engine.session.phase).toBe('over');
    expect(callbacks.end).toHaveBeenCalledTimes(1);
  });
  it('运行期间切换减少动态偏好，菜单停绘并按新偏好生成粒子', (): void => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const render = vi.spyOn(probe, 'render');
    probe.frame(100);
    Object.assign(motion, { matches: true }); motion.dispatchEvent(new Event('change'));
    probe.frame(116); probe.frame(132);
    expect(render).toHaveBeenCalledTimes(2);
    engine.start('zen'); pendingCombo();
    expect(probe.particles).toHaveLength(15);
    Object.assign(motion, { matches: false }); motion.dispatchEvent(new Event('change'));
    engine.start('zen'); pendingCombo();
    expect(probe.particles).toHaveLength(54);
  });
  it('静止暂停画面不重复绘制，缩放、恢复与返回菜单后刷新', (): void => {
    const render = vi.spyOn(probe, 'render');
    engine.start('zen'); engine.pause(); probe.frame(100); probe.frame(116);
    expect(render).toHaveBeenCalledTimes(1);
    probe.resize(); probe.frame(132); probe.frame(148);
    expect(render).toHaveBeenCalledTimes(2);
    engine.resume(); probe.frame(164); probe.frame(180);
    expect(render).toHaveBeenCalledTimes(4);
    engine.menu(); probe.frame(196); expect(render).toHaveBeenCalledTimes(5);
  });
  it('暂停后的长间隔不计入游戏时长', (): void => {
    engine.start('zen'); probe.update(5); engine.pause(); probe.update(300);
    expect(engine.session.elapsed).toBe(5); engine.resume(); probe.update(1);
    expect(engine.session.elapsed).toBe(6);
  });
});

describe('连斩跨状态结算', (): void => {
  it('末帧从 59.983 秒恰好到 60 秒时仍结算未抬手的连斩', (): void => {
    engine.start('arcade'); engine.session.tick(59.983); pendingCombo();
    probe.lastTime = 60983; probe.frame(61000);
    expect(callbacks.end).toHaveBeenCalledWith(expect.objectContaining({ elapsed: 60, score: 45, sliced: 3, combo: 3 }));
  });
  it('倒计时结束前已命中的三枚水果仍获得十五分奖励', (): void => {
    engine.start('arcade'); engine.session.tick(59.99); pendingCombo(); probe.update(0.02);
    expect(engine.session.result()).toMatchObject({ score: 45, sliced: 3, combo: 3 });
    probe.endStroke(1); expect(engine.session.score).toBe(45);
  });
  it('经典同波连续漏果只显示最新计数，第三次后不再叠加', (): void => {
    engine.start('classic');
    probe.fruits = [1, 2].map(id => ({ ...fruit(id, 200, 'kiwi', 680), vy: 20 }));
    probe.update(0.01);
    expect(probe.labels.map(label => label.text)).toEqual(['漏果 2/3']);
    probe.fruits = [3, 4].map(id => ({ ...fruit(id, 300, 'kiwi', 680), vy: 20 }));
    probe.update(0.01);
    expect(probe.labels.map(label => label.text)).toEqual(['漏果 3/3']);
    expect(engine.session.phase).toBe('over');
  });
  it('第三次漏果结算前保留已取得的连斩', (): void => {
    engine.start('classic'); engine.session.miss(); engine.session.miss(); pendingCombo();
    probe.fruits = [{ ...fruit(4, 300, 'orange', 700), vy: 100 }]; probe.update(0.01);
    expect(engine.session.phase).toBe('over'); expect(engine.session.score).toBe(45);
  });
  it.each([false, true])('致命触雷不依赖下一帧保存成绩，修行=%s', (journey): void => {
    if (journey) {
      engine.start('arcade', LEVELS[3]);
      engine.session.bomb(); engine.session.bomb();
    } else engine.start('classic');
    pendingCombo();
    probe.fruits = [fruit(4, 400, 'bomb')];
    probe.canvas.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 1, clientX: 450, clientY: 200 }));
    expect(callbacks.end).toHaveBeenCalledWith(expect.objectContaining({ score: journey ? 35 : 45, sliced: 3, combo: 3 }));
    probe.frame(100); probe.frame(120);
    engine.menu();
    expect(callbacks.end).toHaveBeenCalledTimes(1);
  });
  it('另一根手指触雷结束时也结算已命中的连斩', (): void => {
    engine.start('classic'); pendingCombo(); probe.fruits = [fruit(4, 400, 'bomb')];
    probe.strokes.set(2, { point: { x: 400, y: 200 }, count: 0, lastHit: probe.clock });
    probe.cut({ x: 400, y: 200 }, { x: 400, y: 200 }, 2);
    expect(engine.session.phase).toBe('over'); expect(engine.session.score).toBe(45);
  });
  it('屏幕旋转结算当前刀势，后续抬手不重复加分', (): void => {
    engine.start('zen'); pendingCombo(); probe.resize(); probe.endStroke(1);
    expect(engine.session.score).toBe(45); expect(engine.session.bestCombo).toBe(3);
  });
  it.each([[219, 45], [220, 45], [221, 30]])('两帧之间命中间隔 %i 毫秒得 %i 分', (gap, score): void => {
    engine.start('zen');
    probe.frame(1000);
    probe.fruits = [fruit(1, 100), fruit(2, 160), fruit(3, 220)];
    for (const [type, x, time] of [['pointerdown', 50, 1000], ['pointermove', 175, 1010], ['pointerup', 260, 1010 + gap]] as const) {
      const event = Object.assign(new Event(type), { pointerId: 1, pointerType: 'touch', clientX: x, clientY: 200 });
      probe.canvas.dispatchEvent(Object.defineProperty(event, 'timeStamp', { value: time }));
    }
    expect(engine.session.score).toBe(score);
    expect(engine.session.bestCombo).toBe(gap > 220 ? 2 : 3);
  });
  it('暂停、取消与重复抬手只结算一次', (): void => {
    engine.start('zen'); pendingCombo(); engine.pause(); probe.endStroke(1); engine.pause();
    expect(engine.session.score).toBe(45); expect(engine.session.phase).toBe('paused');
  });
});

describe('多指刀光', (): void => {
  it('合并的快速折线沿采样点切果，不穿过折线内侧的炸弹', (): void => {
    engine.start('classic');
    probe.fruits = [fruit(1, 150, 'apple', 100), fruit(2, 150, 'bomb'), fruit(3, 250)];
    const pointer = { pointerId: 1, pointerType: 'touch' };
    probe.canvas.dispatchEvent(Object.assign(new Event('pointerdown'), pointer, { clientX: 50, clientY: 200 }));
    const turn = { ...pointer, clientX: 150, clientY: 100 };
    const end = { ...pointer, clientX: 250, clientY: 200 };
    probe.canvas.dispatchEvent(Object.assign(new Event('pointermove'), end, { getCoalescedEvents: () => [turn, end] }));
    expect(engine.session.phase).toBe('playing');
    expect(engine.session.score).toBe(20);
    expect(probe.trails.map(({ x, y }) => [x, y])).toEqual([[50, 200], [150, 100], [250, 200]]);
  });
  it.each(['pointerup', 'pointercancel', 'lostpointercapture'])('%s 仅正常抬手采纳末段坐标', (type: string): void => {
    engine.start('zen'); probe.fruits = [fruit(1, 100), fruit(2, 160), fruit(3, 220)];
    for (const [name, clientX] of [['pointerdown', 50], ['pointermove', 160], [type, 260], ['lostpointercapture', 0]] as const) {
      probe.canvas.dispatchEvent(Object.assign(new Event(name), { pointerId: 1, pointerType: 'touch', clientX, clientY: 200 }));
    }
    expect(engine.session.score).toBe(type === 'pointerup' ? 45 : 20);
    expect(probe.strokes.size).toBe(0);
  });
  it('原地抬手不切中新飞到指下的炸弹', (): void => {
    engine.start('classic'); probe.fruits = [fruit(1, 100, 'bomb')];
    probe.strokes.set(1, { point: { x: 100, y: 200 }, count: 0, lastHit: 0 });
    probe.canvas.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 1, clientX: 100, clientY: 200 }));
    expect(engine.session.phase).toBe('playing');
  });
  it('收刀位置与单果分数重合时，连斩浮字错开且等速上浮', (): void => {
    engine.start('zen'); pendingCombo();
    probe.strokes.get(1)!.point = { x: 220, y: 232 };
    probe.endStroke(1);
    const combo = probe.labels.find(item => item.text.includes('连斩'))!;
    const score = probe.labels.find(item => item.x === 220 && item.text === '+10')!;
    expect(Math.abs(combo.y - score.y)).toBeGreaterThanOrEqual(26);
    probe.update(0.1);
    expect(Math.abs(combo.y - score.y)).toBeGreaterThanOrEqual(26);
    expect(engine.session.score).toBe(45);
  });
  it('密集切果后抬手结算和第二指按下均遵守反馈上限', (): void => {
    engine.start('zen');
    probe.fruits = Array.from({ length: 18 }, (_, i) => fruit(i, 50 + i * 40));
    for (let i = 0; i < 100; i++) {
      probe.canvas.dispatchEvent(Object.assign(new Event(i ? 'pointermove' : 'pointerdown'), {
        pointerId: 1, pointerType: 'touch', clientX: i * 8, clientY: 200,
      }));
    }
    probe.endStroke(1);
    probe.canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerId: 2, pointerType: 'touch', clientX: 25, clientY: 20 }));
    expect(probe.trails).toHaveLength(100); expect(probe.labels).toHaveLength(18);
    expect(probe.labels.at(-1)?.text).toContain('18 连斩'); expect(engine.session.score).toBe(270);
  });
  it.each([-50, 850])('在画布外 x=%i 收刀时仍完整展示连斩奖励', (x: number): void => {
    engine.start('zen'); pendingCombo();
    probe.strokes.get(1)!.point = { x, y: 640 }; probe.endStroke(1);
    const label = probe.labels.find(item => item.text.includes('连斩'))!;
    expect(label.x - 72).toBeGreaterThan(0); expect(label.x + 72).toBeLessThan(800);
    expect(label.y).toBeLessThan(600);
  });
  it('横跨画布的快速长刀保留刀光，下一刀不连接上一次抬手', (): void => {
    const draw = vi.spyOn(blades, 'drawBladeSegment');
    try {
      engine.start('zen'); probe.fruits = [fruit(1, 400)];
      for (const [type, clientX] of [['pointerdown', 30], ['pointermove', 770], ['pointerup', 770], ['pointerdown', 40]] as const) {
        probe.canvas.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, pointerType: 'touch', clientX, clientY: 200 }));
        probe.render();
      }
      expect(engine.session.score).toBe(10);
      expect(draw.mock.calls.map(([, from, to]): number[] => [from.x, to.x])).toEqual([[30, 770], [30, 770]]);
    } finally { draw.mockRestore(); }
  });
  it.each([[80, 0], [0, 80], [-60, 60], [0, 0]])('切果分离垂直于刀段 (%i, %i) 并保留原速度', (dx, dy): void => {
    engine.start('zen');
    const from = { x: 200 - dx / 2, y: 200 - dy / 2 };
    probe.fruits = [{ ...fruit(1, 200), vx: 35, vy: -10 }];
    probe.strokes.set(1, { point: from, count: 0, lastHit: 0 });
    probe.cut(from, { x: from.x + dx, y: from.y + dy }, 1);
    const [left, right] = probe.halves;
    const vx = right.vx - left.vx; const vy = right.vy - left.vy;
    expect(vx * dx + vy * dy).toBeCloseTo(0);
    expect(Math.hypot(vx, vy)).toBeCloseTo(220);
    expect((left.vx + right.vx) / 2).toBeCloseTo(35);
    expect((left.vy + right.vy) / 2).toBeCloseTo(-55);
    if (!dx && !dy) expect(vx).toBe(220);
    expect(engine.session.score).toBe(10);
  });
  it('停刀超过刀光寿命后，下一段从最后触点起绘并按时淡出', (): void => {
    const draw = vi.spyOn(blades, 'drawBladeSegment');
    try {
      engine.start('zen'); probe.fruits = [fruit(1, 180), fruit(2, 300)];
      for (const [type, clientX] of [['pointerdown', 80], ['pointermove', 220], ['pointerup', 380]] as const) {
        probe.canvas.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, pointerType: 'touch', clientX, clientY: 200 }));
        probe.render();
        probe.update(0.3);
      }
      probe.render();
      expect(draw.mock.calls.map(([, from, to]) => [from.x, to.x])).toEqual([[80, 220], [220, 380]]);
      expect(probe.trails).toHaveLength(0);
    } finally { draw.mockRestore(); }
  });
  it('双指交错移动时分别绘制各自的连续轨迹', (): void => {
    const draw = vi.spyOn(blades, 'drawBladeSegment');
    try {
      engine.start('zen');
      for (const [type, pointerId, x, y] of [
        ['pointerdown', 1, 100, 100], ['pointerdown', 2, 300, 200],
        ['pointermove', 1, 120, 100], ['pointermove', 2, 320, 200],
        ['pointermove', 1, 140, 100], ['pointermove', 2, 340, 200],
      ] as const) {
        probe.canvas.dispatchEvent(Object.assign(new Event(type), { pointerId, pointerType: 'touch', clientX: x, clientY: y }));
      }
      probe.render();
      expect(draw.mock.calls.map(([, from, to]): number[] => [from.x, from.y, to.x, to.y])).toEqual([
        [100, 100, 120, 100], [300, 200, 320, 200], [120, 100, 140, 100], [320, 200, 340, 200],
      ]);
    } finally { draw.mockRestore(); }
  });
});

describe('同一线段的命中顺序', (): void => {
  it.each([false, true])('先水果后炸弹应先得分，数组倒序=%s', (reverse: boolean): void => {
    engine.start('classic'); probe.fruits = [fruit(1, 100), fruit(2, 200, 'bomb')];
    if (reverse) probe.fruits.reverse();
    probe.strokes.set(1, { point: { x: 0, y: 200 }, count: 0, lastHit: 0 });
    probe.cut({ x: 0, y: 200 }, { x: 300, y: 200 }, 1);
    expect(engine.session.result()).toMatchObject({ score: 10, sliced: 1 });
    expect(engine.session.phase).toBe('over');
  });
  it.each([false, true])('先炸弹后水果应立即结束，数组倒序=%s', (reverse: boolean): void => {
    engine.start('classic'); probe.fruits = [fruit(1, 100), fruit(2, 200, 'bomb')];
    if (reverse) probe.fruits.reverse();
    probe.strokes.set(1, { point: { x: 300, y: 200 }, count: 0, lastHit: 0 });
    probe.cut({ x: 300, y: 200 }, { x: 0, y: 200 }, 1);
    expect(engine.session.result()).toMatchObject({ score: 0, sliced: 0 });
    expect(engine.session.phase).toBe('over');
  });
  it('街机从零分先切水果再触雷，分数回到零', (): void => {
    engine.start('arcade'); probe.fruits = [fruit(1, 100), fruit(2, 200, 'bomb')];
    probe.strokes.set(1, { point: { x: 0, y: 200 }, count: 0, lastHit: 0 });
    probe.cut({ x: 0, y: 200 }, { x: 300, y: 200 }, 1); probe.endStroke(1);
    expect(engine.session.result()).toMatchObject({ score: 0, sliced: 1 });
    expect(engine.session.phase).toBe('playing');
  });
});

describe('美术切换不影响对局', (): void => {
  it('成功切换和尺寸变化使用高级背景，保留水果与未结算刀势', async (): Promise<void> => {
    vi.mocked(loadAdvancedArt).mockResolvedValueOnce();
    engine.start('zen'); pendingCombo();
    const fruits = probe.fruits; const score = engine.session.score;
    expect(await engine.setArtStyle('advanced')).toBe(true);
    expect(vi.mocked(paintLandscape).mock.lastCall?.[3]).toBe('advanced');
    expect(probe.fruits).toBe(fruits); expect(engine.session.score).toBe(score);
    probe.resize(); expect(vi.mocked(paintLandscape).mock.lastCall?.[3]).toBe('advanced');
  });
  it('加载失败保留基础画面，下一次允许重试', async (): Promise<void> => {
    vi.mocked(loadAdvancedArt).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce();
    expect(await engine.setArtStyle('advanced')).toBe(false);
    probe.resize(); expect(vi.mocked(paintLandscape).mock.lastCall?.[3]).toBe('basic');
    expect(await engine.setArtStyle('advanced')).toBe(true);
  });
  it('加载期间选回基础版，迟到的高级请求不覆盖新选择', async (): Promise<void> => {
    let complete!: () => void;
    vi.mocked(loadAdvancedArt).mockReturnValueOnce(new Promise<void>((resolve): void => { complete = resolve; }));
    const pending = engine.setArtStyle('advanced');
    expect(await engine.setArtStyle('basic')).toBe(true); complete();
    expect(await pending).toBe(false);
    expect(vi.mocked(paintLandscape).mock.lastCall?.[3]).toBe('basic');
  });
  it('销毁引擎后忽略仍在加载的美术请求', async (): Promise<void> => {
    let complete!: () => void;
    vi.mocked(loadAdvancedArt).mockReturnValueOnce(new Promise<void>((resolve): void => { complete = resolve; }));
    const pending = engine.setArtStyle('advanced'); engine.destroy();
    const calls = vi.mocked(paintLandscape).mock.calls.length; complete();
    expect(await pending).toBe(false); expect(vi.mocked(paintLandscape).mock.calls.length).toBe(calls);
  });
});

describe('音频生命周期', (): void => {
  it('静音与销毁分别关闭当前音频上下文，重复操作不重复关闭', (): void => {
    const close = vi.fn().mockResolvedValue(undefined);
    const create = vi.fn(function () { return { state: 'running', close }; });
    vi.stubGlobal('AudioContext', create);
    engine.audio.enabled = true;
    engine.audio.unlock(); engine.audio.unlock();
    engine.audio.enabled = false;
    engine.audio.unlock();
    expect(create).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    engine.audio.enabled = true;
    engine.audio.unlock();
    engine.destroy(); engine.destroy();
    expect(create).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledTimes(2);
  });
});
