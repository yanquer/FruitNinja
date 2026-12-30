// 管理水果抛物线、指针切割、粒子与刀光；物理状态与界面更新通过回调分离。
import { FRUITS, JUICE, MODES, POWER_UPS, segmentCircleEntry, type FruitKind, type Mode, type Point, type PowerUp } from './rules';
import { fruitSprite, paintLandscape } from './art';
import { Session, type GameResult } from './session';
import { BLADES, drawBladeSegment } from './blades';
import { GameAudio } from './audio';
import type { ArtStyle, Settings } from '../storage';
import { loadAdvancedArt } from './advanced-art';
import { levelWave, type Level } from './levels';
interface Fruit extends Point { delay?: number; id: number; kind: FruitKind; vx: number; vy: number; radius: number; rotation: number; spin: number; power?: PowerUp }
interface Particle extends Point { vx: number; vy: number; life: number; maxLife: number; radius: number; color: string }
interface Half extends Fruit { side: number; life: number }
interface Trail extends Point { life: number; pointer: number; from?: Point }
// 仅抵消秒数反复相减的浮点尾差，避免整整迟一个物理子步。
const clockEpsilon = 1e-10;
const waveLead = 0.5;
const hitRadiusScale = 0.88;
const comboFont = '600 26px "PingFang SC", sans-serif';
interface Label extends Point { text: string; life: number; color: string; miss?: boolean }
interface Stroke { point: Point; count: number; lastHit: number }
type WaveCue = ReturnType<typeof levelWave> & { delay: number; index: number };
export interface EngineCallbacks { update: (session: Session) => void; end: (result: GameResult) => void; pause: () => void }

/** 驱动一个有界的 Canvas 游戏实例，所有事件和帧循环随实例销毁。 */
export class GameEngine {
  readonly session = new Session();
  readonly audio = new GameAudio();
  private readonly ctx: CanvasRenderingContext2D;
  private readonly backdrop = document.createElement('canvas');
  private readonly strokes = new Map<number, Stroke>();
  private readonly abort = new AbortController();
  private readonly observer: ResizeObserver;
  private fruits: Fruit[] = [];
  private particles: Particle[] = [];
  private halves: Half[] = [];
  private trails: Trail[] = [];
  private labels: (Label & { halfWidth: number; font: string })[] = [];
  private width = 0;
  private height = 0;
  private frameId = 0;
  private needsPaint = true;
  private lastTime = 0;
  private spawnIn = 0.3;
  private nextId = 1;
  private clock = 0;
  private updateIn = 0;
  private flash = 0;
  private didEnd = false;
  private nextPowerAt = 5;
  private powerIndex = 0;
  private waveIndex = 0;
  private waveCue: WaveCue | undefined;
  private comboPulse = 0;
  private artStyle: ArtStyle = 'basic';
  private artRequest = 0;
  private reducedMotion: boolean;
  settings: Settings;

  /** 初始化单一画布和生命周期事件，避免重复监听与高分屏过量分配。 */
  constructor(private canvas: HTMLCanvasElement, settings: Settings, private callbacks: EngineCallbacks) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas 2D is not supported');
    this.ctx = context; this.settings = settings; this.audio.enabled = settings.sound;
    this.observer = new ResizeObserver((): void => this.resize()); this.observer.observe(canvas);
    const options = { signal: this.abort.signal };
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion = motion.matches;
    motion.addEventListener('change', (): void => {
      this.reducedMotion = motion.matches;
      this.needsPaint = true;
    }, options);
    canvas.addEventListener('pointerdown', (event: PointerEvent): void => this.pointerDown(event), options);
    canvas.addEventListener('pointermove', (event: PointerEvent): void => this.pointerMove(event), options);
    canvas.addEventListener('pointerup', (event: PointerEvent): void => this.pointerUp(event), options);
    for (const name of ['pointercancel', 'lostpointercapture']) {
      canvas.addEventListener(name, (event: Event): void => this.endStroke((event as PointerEvent).pointerId), options);
    }
    document.addEventListener('visibilitychange', (): void => {
      if (document.hidden && this.session.phase === 'playing') { this.pause(); this.callbacks.pause(); }
      this.lastTime = 0;
    }, options);
    window.addEventListener('blur', (): void => {
      if (this.session.phase === 'playing') { this.pause(); this.callbacks.pause(); }
    }, options);
    this.resize(); this.frameId = requestAnimationFrame((time: number): void => this.frame(time));
  }

  /** 更新画布像素密度，并按比例迁移旋转屏幕时仍在飞行的水果。 */
  private resize(): void {
    const box = this.canvas.getBoundingClientRect(); const oldWidth = this.width || box.width; const oldHeight = this.height || box.height;
    if (!box.width || !box.height) return;
    this.width = box.width; this.height = box.height;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * dpr); this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintLandscape(this.backdrop, Math.round(this.width), Math.round(this.height), this.artStyle);
    for (const fruit of [...this.fruits, ...this.halves]) {
      fruit.x *= this.width / oldWidth; fruit.y *= this.height / oldHeight;
      fruit.vx *= this.width / oldWidth; fruit.vy *= this.height / oldHeight;
    }
    this.settleStrokes(); this.trails = []; this.needsPaint = true;
  }

  /** 开始新局并清空所有上一局残留效果。 */
  start(mode: Mode, level?: Level): void {
    this.needsPaint = true;
    this.session.start(mode, level); this.fruits = []; this.halves = []; this.particles = []; this.labels = []; this.trails = [];
    this.strokes.clear(); this.spawnIn = 0.7; this.didEnd = false; this.flash = 0; this.lastTime = 0;
    this.nextPowerAt = 5; this.powerIndex = Math.floor(Math.random() * 3);
    this.waveIndex = 0; this.waveCue = undefined; this.comboPulse = 0;
    this.audio.enabled = this.settings.sound; this.audio.unlock(); this.audio.tick(); this.callbacks.update(this.session);
  }
  /** 暂停前完成当前连斩，防止抬手事件丢失。 */
  pause(): void { this.needsPaint = true; this.settleStrokes(); this.session.pause(); }
  /** 恢复时重置帧基准，避免将暂停时长算入物理。 */
  resume(): void { this.session.resume(); this.lastTime = 0; this.audio.unlock(); }
  /** 回到标题场景，不为放弃的游戏保存结算。 */
  menu(): void { this.needsPaint = true; this.session.phase = 'menu'; this.strokes.clear(); this.fruits = []; this.trails = []; this.labels = []; this.waveCue = undefined; }
  /** 提供波次状态给 HUD，暂停时保留同一个预告。 */
  get waveStatus(): string { return this.waveCue ? '下一波即将抛出' : `第 ${Math.max(1, this.waveIndex)} 波`; }
  /** 释放本实例的画布观察、输入事件与动画循环。 */
  destroy(): void { this.artRequest++; cancelAnimationFrame(this.frameId); this.abort.abort(); this.observer.disconnect(); this.audio.enabled = false; }

  /** 完整加载后原子切换美术；忽略过期请求，不触碰对局或碰撞状态。 */
  async setArtStyle(style: ArtStyle): Promise<boolean> {
    const request = ++this.artRequest;
    try { if (style === 'advanced') await loadAdvancedArt(); }
    catch { return false; }
    if (request !== this.artRequest) return false;
    this.artStyle = style; this.needsPaint = true;
    paintLandscape(this.backdrop, Math.round(this.width), Math.round(this.height), style);
    return true;
  }

  /** 将指针事件映射到 CSS 像素坐标，兼容页面缩放与安全区。 */
  private point(event: PointerEvent): Point {
    const rect = this.canvas.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  /** 按下和移动共用刀光预算，多指交错时也只保留最近的轨迹点。 */
  private addTrail(point: Point, pointer: number, from?: Point): void {
    this.trails.push({ ...point, life: 0.16, pointer, from });
    if (this.trails.length > 100) this.trails.shift();
  }
  /** 在入口限制浮字总数，覆盖收刀结算与漏果等碰撞之外的反馈。 */
  private addLabel(label: Label): void {
    const font = label.text.includes('连斩') ? comboFont : '600 20px "PingFang SC", sans-serif';
    this.ctx.font = font;
    const halfWidth = this.ctx.measureText(label.text).width / 2;
    const inset = halfWidth + 12;
    const x = Math.max(inset, Math.min(this.width - inset, label.x));
    const top = this.session.level && this.height > 760 ? 220 : 110;
    const bottom = this.height - 38;
    const start = Math.max(top, Math.min(bottom, label.y));
    if (this.labels.length >= 18) this.labels.shift();
    // 只在生成时测量。相邻行留出最大字号和间隙，随后等速上浮，避免逐帧跳位。
    let y = start;
    const line = 30;
    for (let offset = 0; start - offset >= top || start + offset <= bottom; offset += line) {
      const free = [start - offset, start + offset].find(row => row >= top && row <= bottom &&
        this.labels.every(other => Math.abs(other.x - x) > other.halfWidth + halfWidth + 2 || Math.abs(other.y - row) >= line));
      if (free !== undefined) { y = free; break; }
    }
    this.labels.push({ ...label, x, y, halfWidth, font });
  }
  /** 按下时建立每根手指独立的刀势，只响应鼠标左键。 */
  private pointerDown(event: PointerEvent): void {
    if (this.session.phase !== 'playing' || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault(); this.audio.unlock(); this.canvas.setPointerCapture(event.pointerId);
    const point = this.point(event); this.strokes.set(event.pointerId, { point, count: 0, lastHit: this.clock });
    this.trails = this.trails.filter((trail: Trail): boolean => trail.pointer !== event.pointerId);
    this.addTrail(point, event.pointerId);
    this.cut(point, point, event.pointerId, event.timeStamp);
  }
  /** 移动时检测整段轨迹并保留有界刀光历史。 */
  private pointerMove(event: PointerEvent): void {
    // 组合按键时，左键按下和松开可能仅触发 pointermove。
    if (event.pointerType === 'mouse' && event.button === 0 && (event.buttons & ~1)) {
      if (event.buttons & 1) this.pointerDown(event);
      else this.pointerUp(event);
      return;
    }
    if (!this.strokes.has(event.pointerId)) return;
    // 高频输入可能被合并为一次移动，按原始轨迹判定，避免用直线切过转角。
    const samples = event.getCoalescedEvents?.();
    if (samples?.length) {
      for (const sample of samples) this.extendStroke(sample);
    } else this.extendStroke(event);
  }
  /** 正常抬手可能携带最后一段位移，取消和丢失捕获时不使用事件坐标。 */
  private pointerUp(event: PointerEvent): void {
    this.extendStroke(event);
    this.endStroke(event.pointerId);
  }
  /** 只处理有位移的刀段，避免原地收刀切到刚飞入的水果或炸弹。 */
  private extendStroke(event: PointerEvent): void {
    const stroke = this.strokes.get(event.pointerId);
    if (!stroke || this.session.phase !== 'playing') return;
    const point = this.point(event);
    if (point.x === stroke.point.x && point.y === stroke.point.y) return;
    this.cut(stroke.point, point, event.pointerId, event.timeStamp);
    this.addTrail(point, event.pointerId, stroke.point);
    stroke.point = point;
  }
  /** 抬手或取消时结算一次连斩并释放刀势。 */
  private endStroke(pointer: number): void {
    const stroke = this.strokes.get(pointer); if (!stroke) return;
    this.awardCombo(stroke); this.strokes.delete(pointer);
  }
  /** 在暂停、尺寸变化或结束前统一兑现所有手指已经取得的连斩。 */
  private settleStrokes(): void {
    for (const id of this.strokes.keys()) this.endStroke(id);
  }
  /** 一刀内短间隔命中三枚以上水果时显示奖励。 */
  private awardCombo(stroke: Stroke): void {
    const bonus = this.session.combo(stroke.count);
    if (bonus) {
      this.addLabel({ x: stroke.point.x, y: Math.min(this.height - 68, stroke.point.y - 52),
        text: `${stroke.count} 连斩  +${bonus}`, life: 1, color: '#e4ef9a' });
      this.audio.combo();
      this.comboPulse = 0.22;
    }
    stroke.count = 0;
  }

  /** 检测命中，立即删除水果，杜绝同一水果重复得分。 */
  private cut(from: Point, to: Point, pointer: number, timeStamp = this.lastTime): void {
    // 指针与动画帧共享时间原点，合并事件中的每次采样也有独立时刻。
    const hitTime = this.clock + (this.lastTime ? Math.max(0, timeStamp - this.lastTime) / 1000 : 0);
    const stroke = this.strokes.get(pointer)!;
    if (stroke.count && hitTime - stroke.lastHit > 0.22 + clockEpsilon) this.awardCombo(stroke);
    const hits = this.fruits.map((fruit: Fruit): { fruit: Fruit; entry: number } => ({
      fruit, entry: fruit.delay ? Infinity : segmentCircleEntry(from, to, fruit, fruit.radius * hitRadiusScale) ?? Infinity,
    })).filter((hit): boolean => Number.isFinite(hit.entry)).sort((a, b): number => a.entry - b.entry);
    for (const { fruit } of hits) {
      this.fruits.splice(this.fruits.indexOf(fruit), 1);
      if (fruit.kind === 'bomb') {
        if (this.session.mode === 'classic' || (this.session.level && this.session.bombHits === 2)) this.settleStrokes();
        else this.awardCombo(stroke);
        this.session.bomb(); this.audio.bomb(); this.flash = 0.28;
        this.addLabel({ x: fruit.x, y: fruit.y, text: this.session.level ? `触雷 ${this.session.bombHits}/3  −10` : this.session.mode === 'arcade' ? '炸弹！−10' : '小心炸弹！', life: 1, color: '#ffb79c' });
        this.burst(fruit); this.vibrate(80);
        if (this.session.phase === 'over') { this.notifyEnd(); break; }
      } else {
        if (fruit.power) {
          // 双倍生效前兑现此前刀势，避免将已切普通果追溯为双倍奖励。
          if (fruit.power === 'double' && this.session.multiplier === 1) {
            for (const active of this.strokes.values()) this.awardCombo(active);
          }
          this.session.activate(fruit.power);
          this.addLabel({ x: fruit.x, y: fruit.y - 65, text: `${POWER_UPS[fruit.power].name}开启！`, life: 1.4, color: POWER_UPS[fruit.power].color });
          this.audio.combo();
        }
        this.session.slice(); stroke.count++; stroke.lastHit = hitTime; this.audio.slice(stroke.count); this.vibrate(8);
        this.burst(fruit);
        // 切面以局部纵轴分半。沿刀锋法线分离，原地点切保留左右分离。
        const dx = to.x - from.x; const dy = to.y - from.y;
        const rotation = dx || dy ? Math.atan2(dx, -dy) : 0;
        const vx = Math.cos(rotation) * 110; const vy = Math.sin(rotation) * 110;
        for (const side of [-1, 1]) this.halves.push({
          ...fruit, side, rotation, vx: fruit.vx + side * vx, vy: fruit.vy - 45 + side * vy, spin: side * 1.7, life: 1.1,
        });
        this.addLabel({ x: fruit.x, y: fruit.y - fruit.radius, text: `+${10 * this.session.multiplier}`, life: 0.65, color: '#fff3cb' });
      }
    }
    if (this.halves.length > 40) this.halves.splice(0, this.halves.length - 40);
  }

  /** 在支持的平台上提供可关闭的轻触反馈。 */
  private vibrate(duration: number): void { if (this.settings.vibration && navigator.vibrate) navigator.vibrate(duration); }
  /** 将果汁粒子数量严格限制在 240，减少移动设备内存压力。 */
  private burst(fruit: Fruit): void {
    const count = !this.settings.particles ? 0 : this.reducedMotion ? 5 : 18;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2; const speed = 55 + Math.random() * 230; const life = 0.4 + Math.random() * 0.5;
      this.particles.push({ x: fruit.x, y: fruit.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life, maxLife: life, radius: 2 + Math.random() * 5, color: JUICE[fruit.kind] });
    }
    if (this.particles.length > 240) this.particles.splice(0, this.particles.length - 240);
  }

  /** 分波抛出水果，按屏幕高度推导速度，保持横竖屏可玩。 */
  private spawn(): void {
    if (this.session.level) { this.prepareWave(this.session.level); return; }
    const frenzy = this.session.effects.frenzy > 0;
    const pattern = this.waveIndex++ % 4;
    const count = Math.min(20 - this.fruits.length, (frenzy ? 5 : 3) + Math.floor(Math.random() * 3));
    const radius = Math.max(26, Math.min(45, this.width * 0.048));
    // 整组平移到画布内，避免狂热时多枚水果被钳到同一个边缘坐标。
    const spacing = Math.min(radius * 2, (this.width - 2 * (radius + 5)) / Math.max(1, count - 1));
    const inset = radius + 5 + spacing * (count - 1) / 2;
    const center = Math.min(this.width - inset, Math.max(inset, this.width * (0.3 + Math.random() * 0.4)));
    const gravity = this.height * 1.2;
    const hasBomb = !frenzy && MODES[this.session.mode].bombs && this.session.elapsed > 3 && Math.random() < 0.45;
    const power: PowerUp | undefined = this.session.mode === 'arcade' && this.session.elapsed >= this.nextPowerAt
      ? (['freeze', 'double', 'frenzy'] as const)[this.powerIndex++ % 3] : undefined;
    if (power) this.nextPowerAt = this.session.elapsed + 8;
    const zen = this.session.mode === 'zen';
    const fruitCount = hasBomb && count > 1 ? count - 1 : count;
    const stagger = zen ? 0.22 : frenzy ? 0.24 : 0.42;
    for (let i = 0; i < count; i++) {
      // 在齐发、斜排、双簇和反向斜排间轮换。炸弹不延迟，狂热仍可及时阻止新炸弹。
      const bomb = i === fruitCount;
      const t = i / Math.max(1, fruitCount - 1);
      let phase = 0;
      if (!bomb && fruitCount > 1) {
        if (pattern === 1) phase = t;
        if (pattern === 2) phase = t < 0.5 ? 0 : 1;
        if (pattern === 3) phase = 1 - t;
      }
      const x = center + (i - (count - 1) / 2) * spacing;
      const spread = pattern === 2 && !bomb ? (t - 0.5) * radius : 0;
      this.fruits.push({ id: this.nextId++, x, y: this.height + radius * 1.6,
        delay: phase * stagger, kind: bomb ? 'bomb' : FRUITS[Math.floor(Math.random() * FRUITS.length)],
        power: i === 0 ? power : undefined,
        vx: pattern === 0 ? (this.width / 2 - x) * 0.2 + (Math.random() - 0.5) * this.width * 0.13
          : (this.width / 2 - center) * 0.2 + spread + (Math.random() - 0.5) * radius * 0.48,
        vy: -Math.sqrt(2 * gravity * this.height * (0.68 + Math.random() * 0.16 - phase * (zen ? 0.14 : 0.24))),
        radius, rotation: (Math.random() - 0.5) * 1.2, spin: (Math.random() - 0.5) * 2.3 });
    }
    this.spawnIn = frenzy ? 0.48 : Math.max(0.85, 1.7 - this.session.elapsed * 0.006) + Math.random() * 0.35;
  }

  /** 抛果前预告阵型与炸弹侧，每四波留出一次明确的收刀间隙。 */
  private prepareWave(level: Level): void {
    const index = this.waveIndex++;
    const wave = levelWave(level, index);
    // 狂热期间未预警的炸弹不能在出场前临时加入。预告后开启狂热仍由出场检查拦截。
    const overrun = Math.min(0, this.spawnIn);
    this.waveCue = { ...wave, bomb: wave.bomb && this.session.effects.frenzy <= 0, index, delay: waveLead + overrun };
    this.spawnIn = overrun + (this.session.effects.frenzy > 0 ? 1.05 : level.interval) + (index % 4 === 3 ? 0.8 : 0);
  }

  /** 预告与实际出场共用同一组横坐标，窗口变化后按当前宽度计算。 */
  private waveFruitX(cue: WaveCue, index: number, radius: number): number {
    // 雷靠近时，另一侧展开。只扫中央可保安全，但会放过外沿的水果。
    const shift = this.nearBomb(cue) ? (cue.index % 2 ? -0.16 : 0.16) : 0;
    if (cue.formation === 'split') {
      const lane = [0.28, 0.4, 0.6, 0.72][index];
      return this.width * (lane + (lane < 0.5 ? Math.min(0, shift) : Math.max(0, shift)));
    }
    const center = cue.formation === 'pair' ? (cue.flights[0].delay ? 0.6 : 0.4) : 0.5 + shift;
    return this.width * center + (index - (cue.count - 1) / 2) * radius * 2.05;
  }

  /** 近侧道与双簇果心相隔两个半径，另留半径一半的收刀余量。 */
  private get nearLane(): number {
    return Math.min(this.width * 0.2, this.width * 0.28 - 2.5 * this.waveRadius);
  }

  /** 第四关先学避弹，后两章每三次雷阵安排一次远侧道、两次近侧道。 */
  private nearBomb(cue: WaveCue): boolean {
    return cue.bomb && this.session.level?.chapter !== 0 && cue.index % 9 !== 2;
  }

  /** 预告和实物共用同一雷道。 */
  private waveBombX(cue: WaveCue): number {
    const right = cue.index % 2 === 1;
    const inset = this.nearBomb(cue) ? this.nearLane : this.width * 0.12;
    return right ? this.width - inset : inset;
  }

  private get waveRadius(): number { return Math.max(20, Math.min(40, this.width * 0.034)); }

  /** 以固定的空间编排抛出果阵，炸弹单独走外侧通道，避免随机重叠。 */
  private releaseWave(cue: WaveCue): void {
    const radius = this.waveRadius;
    const gravity = this.height * 1.2;
    for (let index = 0; index < cue.count && this.fruits.length < 19; index++) {
      const offset = index - (cue.count - 1) / 2;
      const x = this.waveFruitX(cue, index, radius);
      const { delay, rise, drift } = cue.flights[index];
      const launch = Math.sqrt(2 * gravity * this.height * rise);
      // 以落回底边的飞行时间计算横向余量，避免缓速时上一波撞入下一波的雷道。
      const flight = 2 * launch / gravity;
      const away = this.nearBomb(cue) && (cue.index % 2 ? drift < 0 : drift > 0);
      const edge = away ? radius : this.nearLane + 2.5 * radius;
      const room = (drift < 0 ? x : this.width - x) - edge;
      const vx = this.session.level?.chapter === 0 ? drift * this.width
        : Math.sign(drift) * Math.min(Math.abs(drift * this.width), Math.max(0, room) / flight);
      this.fruits.push({ id: this.nextId++, kind: FRUITS[(cue.index + index) % FRUITS.length], x, y: this.height + radius * 1.6,
        delay, vx, vy: -launch,
        radius, rotation: offset * 0.18, spin: offset * 0.5, power: index === cue.powerSlot ? cue.power : undefined });
    }
    if (cue.bomb && this.session.effects.frenzy <= 0 && this.fruits.length < 20) {
      this.fruits.push({ id: this.nextId++, kind: 'bomb', x: this.waveBombX(cue), y: this.height + radius * 1.6,
        vx: 0, vy: -Math.sqrt(2 * gravity * this.height * 0.63), radius, rotation: 0, spin: 0.6 });
    }
  }

  /** 推动物理与生命周期，暂停时不消耗时间、不产生漏果。 */
  private update(delta: number): void {
    this.clock += delta; this.flash = Math.max(0, this.flash - delta); this.comboPulse = Math.max(0, this.comboPulse - delta);
    this.trails = this.trails.filter((trail: Trail): boolean => (trail.life -= delta) > 0);
    if (this.session.phase !== 'playing') return;
    for (const stroke of this.strokes.values()) if (stroke.count && this.clock - stroke.lastHit > 0.22 + clockEpsilon) this.awardCombo(stroke);
    if (this.session.effects.double > 0 && delta >= this.session.effects.double) {
      for (const stroke of this.strokes.values()) this.awardCombo(stroke);
    }
    // 与 Session.tick 使用相同的加法，避免浮点减法令末帧跳过连斩结算。
    if (this.session.duration && this.session.elapsed + delta >= this.session.duration) this.settleStrokes();
    this.session.tick(delta);
    if (this.session.phase !== 'playing') return;
    // 有界子步保持低帧率下的抛物线与波次节奏，长卡顿最多追赶 120 毫秒。
    let remaining = Math.min(delta, 0.12);
    while (remaining > 0 && this.session.phase === 'playing') {
      const step = Math.min(remaining, 1 / 120);
      remaining -= step; this.updatePhysics(step, remaining);
    }
  }

  /** 用固定上限子步推进物理与效果，缓速只作用于场景运动。 */
  private updatePhysics(delta: number, frameRemaining: number): void {
    if (this.waveCue) {
      this.waveCue.delay -= delta;
      if (this.waveCue.delay <= clockEpsilon) { this.releaseWave(this.waveCue); this.waveCue = undefined; }
    }
    this.spawnIn -= delta;
    if (this.spawnIn <= clockEpsilon) {
      // 规则时钟已推进到帧末，按子步内的实际预告时刻判断能否在收刀前抛出。
      if (this.session.level && this.session.remaining + frameRemaining - this.spawnIn <= waveLead + clockEpsilon) {
        this.spawnIn = Infinity;
      } else if (this.fruits.length < 20) this.spawn();
      else this.spawnIn = 0; // 满场等待不计入下一波的计时余量。
    }
    const speed = this.session.effects.freeze > 0 ? 0.55 : 1;
    const gravity = this.height * 1.2;
    for (const fruit of this.fruits) {
      // 未起飞的槽位占用原场上预算；暂停冻结，起飞子步只推进剩余时间。
      const flightTime = delta - (fruit.delay ?? 0);
      if (fruit.delay) fruit.delay = Math.max(0, -flightTime);
      if (flightTime <= 0) continue;
      const step = flightTime * speed;
      fruit.x += fruit.vx * step; fruit.y += fruit.vy * step; fruit.vy += gravity * step; fruit.rotation += fruit.spin * step;
      if (fruit.y > this.height + fruit.radius * 3 && fruit.vy > 0) {
        fruit.id = -1;
        if (fruit.kind !== 'bomb') {
          if (!this.session.level && this.session.mode === 'classic' && this.session.misses === 2) this.settleStrokes();
          this.session.miss();
          if (this.session.mode === 'classic' && !this.session.level) {
            this.labels = this.labels.filter(label => !label.miss);
            this.addLabel({ x: Math.max(62, Math.min(this.width - 62, fruit.x)), y: this.height - 38,
              text: `漏果 ${this.session.misses}/3`, miss: true, life: 0.8, color: '#ffad98' });
            if (this.session.phase === 'over') break;
          }
        }
      }
    }
    this.fruits = this.fruits.filter((fruit: Fruit): boolean => fruit.id !== -1);
    delta *= speed;
    for (const half of this.halves) {
      half.x += half.vx * delta; half.y += half.vy * delta; half.vy += gravity * delta; half.rotation += half.spin * delta; half.life -= delta;
    }
    this.halves = this.halves.filter((half: Half): boolean => half.life > 0);
    for (const particle of this.particles) {
      particle.x += particle.vx * delta; particle.y += particle.vy * delta; particle.vy += gravity * 0.5 * delta; particle.life -= delta;
    }
    this.particles = this.particles.filter((particle: Particle): boolean => particle.life > 0);
    for (const label of this.labels) { label.life -= delta; label.y -= delta * 28; }
    this.labels = this.labels.filter((label: Label): boolean => label.life > 0);
  }

  /** 绘制单枚水果或半块果肉，复用离屏缓存避免重算纹理。 */
  private drawFruit(fruit: Fruit, cut = false, side = 0, opacity = 1): void {
    const ctx = this.ctx; const size = fruit.radius * 2.8;
    ctx.save(); ctx.translate(fruit.x, fruit.y); ctx.rotate(fruit.rotation); ctx.globalAlpha = opacity;
    if (!cut && !this.reducedMotion) {
      const stretch = Math.min(0.08, Math.abs(fruit.vy) / Math.max(1, this.height) * 0.05);
      ctx.scale(1 / (1 + stretch), 1 + stretch);
    }
    if (side) { ctx.beginPath(); ctx.rect(side < 0 ? -size : 0, -size, size, size * 2); ctx.clip(); }
    ctx.drawImage(fruitSprite(fruit.kind, cut, this.artStyle), -size / 2, -size / 2, size, size); ctx.restore();
    // 果心进入炸弹判定区时，彩环和奖励文字会把炸弹误标为可切目标。
    if (fruit.power && !cut && !this.fruits.some(other => other.kind === 'bomb' &&
        Math.hypot(other.x - fruit.x, other.y - fruit.y) <= other.radius * hitRadiusScale)) this.drawPower(fruit);
  }

  /** 特殊果使用独立色环和文字标记，两套美术与色觉差异下均能辨认。 */
  private drawPower(fruit: Fruit): void {
    const ctx = this.ctx; const power = POWER_UPS[fruit.power!];
    ctx.save(); ctx.translate(fruit.x, fruit.y); ctx.strokeStyle = power.color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, fruit.radius * 1.08, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = power.color; ctx.fillRect(-24, fruit.radius * 0.6, 48, 26);
    ctx.fillStyle = '#24190f'; ctx.textAlign = 'center'; ctx.font = 'bold 16px sans-serif';
    ctx.fillText(power.name, 0, fruit.radius * 0.6 + 19); ctx.restore();
  }

  /** 绘制标题界面的原创水果构图，减少动态偏好下保持静止。 */
  private drawMenu(): void {
    const time = this.reducedMotion ? 0 : this.clock;
    const positions: [FruitKind, number, number, number, number, boolean][] = [
      ['watermelon', 0.01, 0.88, 90, -0.45, true], ['orange', 0.98, 0.3, 62, 0.3, false],
      ['plum', 0.37, 0.91, 42, -0.6, false], ['apple', 0.26, 0.14, 43, -0.25, false],
    ];
    for (let i = 0; i < positions.length; i++) {
      const [kind, x, y, radius, rotation, cut] = positions[i];
      this.drawFruit({ id: i, kind, x: x * this.width, y: y * this.height + Math.sin(time * 0.7 + i * 1.5) * 7,
        radius: radius * Math.min(1.2, this.height / 800), rotation: rotation + Math.sin(time * 0.4 + i) * 0.06, vx: 0, vy: 0, spin: 0 }, cut);
    }
  }

  /** 统一绘制前景水果、果汁、浮字和每根手指的独立刀光。 */
  private render(): void {
    const ctx = this.ctx; ctx.drawImage(this.backdrop, 0, 0, this.width, this.height);
    if (this.session.phase === 'menu') { this.drawMenu(); return; }
    for (const half of this.halves) this.drawFruit(half, true, half.side, Math.min(1, half.life * 2));
    // 前后波可能相交，危险物置顶但不改变碰撞使用的原数组顺序。
    for (const fruit of this.fruits) if (!fruit.delay && fruit.kind !== 'bomb') this.drawFruit(fruit);
    for (const particle of this.particles) {
      ctx.globalAlpha = particle.life / particle.maxLife; ctx.fillStyle = particle.color; ctx.beginPath();
      ctx.ellipse(particle.x, particle.y, particle.radius, particle.radius * 0.7, particle.vx * 0.01, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 预告不能被前一波遮住，仍在场的炸弹始终优先。
    if (this.waveCue) this.drawWaveCue(this.waveCue);
    for (const fruit of this.fruits) if (fruit.kind === 'bomb') this.drawFruit(fruit);
    if (this.comboPulse && !this.reducedMotion) {
      ctx.strokeStyle = `rgba(214,235,163,${this.comboPulse * 1.3})`; ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, this.width - 4, this.height - 4);
    }
    ctx.strokeStyle = '#102622dc'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.textAlign = 'center';
    for (const label of this.labels) {
      ctx.globalAlpha = Math.min(1, label.life * 3); ctx.fillStyle = label.color;
      ctx.font = label.font; ctx.strokeText(label.text, label.x, label.y); ctx.fillText(label.text, label.x, label.y);
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const blade = BLADES.find((item): boolean => item.id === this.settings.blade) ?? BLADES[0];
    // 与碰撞共用该段起点。即使按住等待时旧刀光已淡出，新刀段也能完整显示。
    for (const current of this.trails) {
      if (current.from) drawBladeSegment(ctx, current.from, current, blade, current.life / 0.16);
    }
    ctx.globalAlpha = 1;
    if (this.flash && !this.reducedMotion) { ctx.fillStyle = `rgba(230,105,69,${this.flash * 0.8})`; ctx.fillRect(0, 0, this.width, this.height); }
  }

  /** 用底部短线与明确文字预告出场位置，避开中央切割空间。 */
  private drawWaveCue(cue: WaveCue): void {
    const ctx = this.ctx;
    ctx.save(); ctx.textAlign = 'center'; ctx.font = '600 12px sans-serif';
    ctx.strokeStyle = '#102622'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    const radius = this.waveRadius;
    const group = cue.formation === 'split' ? 2 : cue.count;
    ctx.fillStyle = '#cce4ab';
    for (let index = 0; index < cue.count; index++) {
      const x = this.waveFruitX(cue, index, radius);
      if (index % group === 0) {
        const last = this.waveFruitX(cue, index + group - 1, radius);
        const first = cue.flights[index];
        let text = '鲜果 ↑';
        if (cue.formation === 'split') text = first.delay ? '后出 ↑' : '先出 ↑';
        if (cue.formation === 'fan') text = first.rise < cue.flights[2].rise ? '中间高' : '两侧高';
        if (cue.formation === 'line' && first.rise !== cue.flights[group - 1].rise) text = first.delay ? '斜排 ↗' : '斜排 ↘';
        ctx.strokeText(text, (x + last) / 2, this.height - 38);
        ctx.fillText(text, (x + last) / 2, this.height - 38);
      }
      if (cue.power && index === cue.powerSlot) {
        const power = POWER_UPS[cue.power];
        ctx.save(); ctx.fillStyle = power.color;
        ctx.fillRect(x - 16, this.height - 33, 32, 17);
        ctx.fillStyle = '#102622'; ctx.fillText(power.name, x, this.height - 20);
        ctx.restore();
      } else ctx.fillRect(x - radius * 0.45, this.height - 28, radius * 0.9, 3);
    }
    if (cue.bomb && this.session.effects.frenzy <= 0) {
      const x = this.waveBombX(cue);
      ctx.strokeText('炸弹 ↑', x, this.height - 38);
      ctx.fillStyle = '#ffa487'; ctx.fillText('炸弹 ↑', x, this.height - 38);
      ctx.fillRect(x - 24, this.height - 28, 48, 3);
    }
    ctx.restore();
  }

  /** 输入可能在两帧之间结束对局，立即交付快照，避免隐藏页面或重开时丢失。 */
  private notifyEnd(): void {
    if (this.session.phase !== 'over' || this.didEnd) return;
    this.didEnd = true;
    this.strokes.clear();
    this.callbacks.update(this.session);
    this.callbacks.end(this.session.result());
  }

  /** 保留帧间真实时间用于规则计时，页面不可见时停止重绘。 */
  private frame(time: number): void {
    const delta = this.lastTime ? Math.max(0, (time - this.lastTime) / 1000) : 0;
    this.lastTime = time;
    if (!document.hidden) {
      // 静止场景保留画布，刀光等效果消退的最后一帧仍需重绘。
      const fading = this.trails.length > 0 || this.flash > 0 || this.comboPulse > 0;
      this.update(delta);
      if (this.needsPaint || fading || this.session.phase === 'playing' ||
          (this.session.phase === 'menu' && !this.reducedMotion) || (this.session.phase === 'over' && !this.didEnd)) {
        this.render(); this.needsPaint = false;
      }
      this.updateIn -= delta;
      if (this.updateIn <= 0 && this.session.phase === 'playing') { this.callbacks.update(this.session); this.updateIn = 0.08; }
      this.notifyEnd();
    }
    this.frameId = requestAnimationFrame((next: number): void => this.frame(next));
  }
}
