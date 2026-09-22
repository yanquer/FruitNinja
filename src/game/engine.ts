// 管理水果抛物线、指针切割、粒子与刀光；物理状态与界面更新通过回调分离。
import { FRUITS, JUICE, MODES, POWER_UPS, segmentCircleEntry, type FruitKind, type Mode, type Point, type PowerUp } from './rules';
import { fruitSprite, paintLandscape } from './art';
import { Session, type GameResult } from './session';
import { GameAudio } from './audio';
import type { ArtStyle, Settings } from '../storage';
import { loadAdvancedArt } from './advanced-art';
interface Fruit extends Point { id: number; kind: FruitKind; vx: number; vy: number; radius: number; rotation: number; spin: number; power?: PowerUp }
interface Particle extends Point { vx: number; vy: number; life: number; maxLife: number; radius: number; color: string }
interface Half extends Fruit { side: number; life: number }
interface Trail extends Point { life: number; pointer: number }
interface Label extends Point { text: string; life: number; color: string }
interface Stroke { point: Point; count: number; lastHit: number }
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
  private labels: Label[] = [];
  private width = 0;
  private height = 0;
  private frameId = 0;
  private lastTime = 0;
  private spawnIn = 0.3;
  private nextId = 1;
  private clock = 0;
  private updateIn = 0;
  private flash = 0;
  private didEnd = false;
  private nextPowerAt = 5;
  private powerIndex = 0;
  private artStyle: ArtStyle = 'basic';
  private artRequest = 0;
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  settings: Settings;

  /** 初始化单一画布和生命周期事件，避免重复监听与高分屏过量分配。 */
  constructor(private canvas: HTMLCanvasElement, settings: Settings, private callbacks: EngineCallbacks) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas 2D is not supported');
    this.ctx = context; this.settings = settings; this.audio.enabled = settings.sound;
    this.observer = new ResizeObserver((): void => this.resize()); this.observer.observe(canvas);
    const options = { signal: this.abort.signal };
    canvas.addEventListener('pointerdown', (event: PointerEvent): void => this.pointerDown(event), options);
    canvas.addEventListener('pointermove', (event: PointerEvent): void => this.pointerMove(event), options);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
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
    this.settleStrokes(); this.trails = [];
  }

  /** 开始新局并清空所有上一局残留效果。 */
  start(mode: Mode): void {
    this.session.start(mode); this.fruits = []; this.halves = []; this.particles = []; this.labels = []; this.trails = [];
    this.strokes.clear(); this.spawnIn = 0.7; this.didEnd = false; this.flash = 0; this.lastTime = 0;
    this.nextPowerAt = 5; this.powerIndex = Math.floor(Math.random() * 3);
    this.audio.enabled = this.settings.sound; this.audio.unlock(); this.audio.tick(); this.callbacks.update(this.session);
  }
  /** 暂停前完成当前连斩，防止抬手事件丢失。 */
  pause(): void { this.settleStrokes(); this.session.pause(); }
  /** 恢复时重置帧基准，避免将暂停时长算入物理。 */
  resume(): void { this.session.resume(); this.lastTime = 0; this.audio.unlock(); }
  /** 回到标题场景，不为放弃的游戏保存结算。 */
  menu(): void { this.session.phase = 'menu'; this.strokes.clear(); this.fruits = []; this.trails = []; this.labels = []; }
  /** 释放本实例的画布观察、输入事件与动画循环。 */
  destroy(): void { this.artRequest++; cancelAnimationFrame(this.frameId); this.abort.abort(); this.observer.disconnect(); }

  /** 完整加载后原子切换美术；忽略过期请求，不触碰对局或碰撞状态。 */
  async setArtStyle(style: ArtStyle): Promise<boolean> {
    const request = ++this.artRequest;
    try { if (style === 'advanced') await loadAdvancedArt(); }
    catch { return false; }
    if (request !== this.artRequest) return false;
    this.artStyle = style;
    paintLandscape(this.backdrop, Math.round(this.width), Math.round(this.height), style);
    return true;
  }

  /** 将指针事件映射到 CSS 像素坐标，兼容页面缩放与安全区。 */
  private point(event: PointerEvent): Point {
    const rect = this.canvas.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  /** 按下时建立每根手指独立的刀势，只响应鼠标左键。 */
  private pointerDown(event: PointerEvent): void {
    if (this.session.phase !== 'playing' || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault(); this.audio.unlock(); this.canvas.setPointerCapture(event.pointerId);
    const point = this.point(event); this.strokes.set(event.pointerId, { point, count: 0, lastHit: this.clock });
    this.cut(point, point, event.pointerId);
  }
  /** 移动时检测整段轨迹并保留有界刀光历史。 */
  private pointerMove(event: PointerEvent): void {
    const stroke = this.strokes.get(event.pointerId);
    if (!stroke || this.session.phase !== 'playing') return;
    const point = this.point(event); this.cut(stroke.point, point, event.pointerId);
    this.trails.push({ ...point, life: 0.16, pointer: event.pointerId });
    if (this.trails.length > 100) this.trails.splice(0, this.trails.length - 100);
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
      this.labels.push({ ...stroke.point, text: `${stroke.count} 连斩  +${bonus}`, life: 1, color: '#e4ef9a' }); this.audio.combo();
    }
    stroke.count = 0;
  }

  /** 检测命中，立即删除水果，杜绝同一水果重复得分。 */
  private cut(from: Point, to: Point, pointer: number): void {
    const stroke = this.strokes.get(pointer)!;
    if (this.clock - stroke.lastHit > 0.22) this.awardCombo(stroke);
    const hits = this.fruits.map((fruit: Fruit): { fruit: Fruit; entry: number } => ({
      fruit, entry: segmentCircleEntry(from, to, fruit, fruit.radius * 0.88) ?? Infinity,
    })).filter((hit): boolean => Number.isFinite(hit.entry)).sort((a, b): number => a.entry - b.entry);
    for (const { fruit } of hits) {
      this.fruits.splice(this.fruits.indexOf(fruit), 1);
      if (fruit.kind === 'bomb') {
        if (this.session.mode === 'classic') this.settleStrokes();
        else this.awardCombo(stroke);
        this.session.bomb(); this.audio.bomb(); this.flash = 0.28;
        this.labels.push({ x: fruit.x, y: fruit.y, text: this.session.mode === 'arcade' ? '炸弹！−10' : '小心炸弹！', life: 1, color: '#ffb79c' });
        this.burst(fruit); this.vibrate(80);
        if (this.session.phase === 'over') break;
      } else {
        if (fruit.power) {
          // 双倍生效前兑现此前刀势，避免将已切普通果追溯为双倍奖励。
          if (fruit.power === 'double' && this.session.multiplier === 1) {
            for (const active of this.strokes.values()) this.awardCombo(active);
          }
          this.session.activate(fruit.power);
          this.labels.push({ x: fruit.x, y: fruit.y - 65, text: `${POWER_UPS[fruit.power].name}开启！`, life: 1.4, color: POWER_UPS[fruit.power].color });
          this.audio.combo();
        }
        this.session.slice(); stroke.count++; stroke.lastHit = this.clock; this.audio.slice(stroke.count); this.vibrate(8);
        this.burst(fruit);
        for (const side of [-1, 1]) this.halves.push({ ...fruit, side, vx: fruit.vx + side * 110, vy: fruit.vy - 45, spin: side * 1.7, life: 1.1 });
        this.labels.push({ x: fruit.x, y: fruit.y - fruit.radius, text: `+${10 * this.session.multiplier}`, life: 0.65, color: '#fff3cb' });
      }
    }
    if (this.halves.length > 40) this.halves.splice(0, this.halves.length - 40);
    if (this.labels.length > 18) this.labels.splice(0, this.labels.length - 18);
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
    const frenzy = this.session.effects.frenzy > 0;
    const count = Math.min(20 - this.fruits.length, (frenzy ? 5 : 3) + Math.floor(Math.random() * 3));
    const radius = Math.max(26, Math.min(45, this.width * 0.048));
    const center = this.width * (0.3 + Math.random() * 0.4); const gravity = this.height * 1.2;
    const hasBomb = !frenzy && MODES[this.session.mode].bombs && this.session.elapsed > 3 && Math.random() < 0.45;
    const power: PowerUp | undefined = this.session.mode === 'arcade' && this.session.elapsed >= this.nextPowerAt
      ? (['freeze', 'double', 'frenzy'] as const)[this.powerIndex++ % 3] : undefined;
    if (power) this.nextPowerAt = this.session.elapsed + 8;
    for (let i = 0; i < count; i++) {
      const x = Math.max(radius + 5, Math.min(this.width - radius - 5, center + (i - count / 2) * radius * 2));
      this.fruits.push({ id: this.nextId++, x, y: this.height + radius * 1.6,
        kind: hasBomb && i === count - 1 && i !== 0 ? 'bomb' : FRUITS[Math.floor(Math.random() * FRUITS.length)],
        power: i === 0 ? power : undefined,
        vx: (this.width / 2 - x) * 0.2 + (Math.random() - 0.5) * this.width * 0.13,
        vy: -Math.sqrt(2 * gravity * this.height * (0.68 + Math.random() * 0.16)),
        radius, rotation: (Math.random() - 0.5) * 1.2, spin: (Math.random() - 0.5) * 2.3 });
    }
    this.spawnIn = frenzy ? 0.48 : Math.max(0.85, 1.7 - this.session.elapsed * 0.006) + Math.random() * 0.35;
  }

  /** 推动物理与生命周期，暂停时不消耗时间、不产生漏果。 */
  private update(delta: number): void {
    this.clock += delta; this.flash = Math.max(0, this.flash - delta);
    this.trails = this.trails.filter((trail: Trail): boolean => (trail.life -= delta) > 0);
    if (this.session.phase !== 'playing') return;
    for (const stroke of this.strokes.values()) if (stroke.count && this.clock - stroke.lastHit > 0.22) this.awardCombo(stroke);
    if (this.session.effects.double > 0 && delta >= this.session.effects.double) {
      for (const stroke of this.strokes.values()) this.awardCombo(stroke);
    }
    if (MODES[this.session.mode].seconds && delta >= this.session.remaining) this.settleStrokes();
    this.session.tick(delta);
    if (this.session.phase !== 'playing') return;
    // 真实时间用于倒计时与连斩窗口，物理单步仍限幅以免卡顿后水果瞬移。
    delta = Math.min(delta, 0.032);
    this.spawnIn -= delta; if (this.spawnIn <= 0 && this.fruits.length < 20) this.spawn();
    if (this.session.effects.freeze > 0) delta *= 0.55;
    const gravity = this.height * 1.2;
    for (const fruit of this.fruits) {
      fruit.x += fruit.vx * delta; fruit.y += fruit.vy * delta; fruit.vy += gravity * delta; fruit.rotation += fruit.spin * delta;
      if (fruit.y > this.height + fruit.radius * 3 && fruit.vy > 0) {
        fruit.id = -1;
        if (fruit.kind !== 'bomb') {
          if (this.session.mode === 'classic' && this.session.misses === 2) this.settleStrokes();
          this.session.miss();
          if (this.session.mode === 'classic') this.labels.push({ x: Math.max(50, Math.min(this.width - 50, fruit.x)), y: this.height - 65, text: '漏果', life: 0.8, color: '#ffad98' });
        }
      }
    }
    this.fruits = this.fruits.filter((fruit: Fruit): boolean => fruit.id !== -1);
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
    if (side) { ctx.beginPath(); ctx.rect(side < 0 ? -size : 0, -size, size, size * 2); ctx.clip(); }
    ctx.drawImage(fruitSprite(fruit.kind, cut, this.artStyle), -size / 2, -size / 2, size, size); ctx.restore();
    if (fruit.power && !cut) this.drawPower(fruit);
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
      ['watermelon', 0.01, 0.73, 90, -0.45, true], ['orange', 0.98, 0.3, 62, 0.3, false],
      ['plum', 0.37, 0.91, 42, -0.6, false], ['apple', 0.39, 0.11, 43, -0.25, false],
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
    for (const fruit of this.fruits) this.drawFruit(fruit);
    for (const particle of this.particles) {
      ctx.globalAlpha = particle.life / particle.maxLife; ctx.fillStyle = particle.color; ctx.beginPath();
      ctx.ellipse(particle.x, particle.y, particle.radius, particle.radius * 0.7, particle.vx * 0.01, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const label of this.labels) {
      ctx.globalAlpha = Math.min(1, label.life * 3); ctx.fillStyle = label.color;
      ctx.font = `600 ${label.text.includes('连斩') ? 26 : 20}px "PingFang SC", sans-serif`; ctx.textAlign = 'center'; ctx.fillText(label.text, label.x, Math.max(110, label.y));
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 1; i < this.trails.length; i++) {
      const current = this.trails[i]; const previous = this.trails[i - 1];
      if (current.pointer !== previous.pointer || Math.hypot(current.x - previous.x, current.y - previous.y) > this.width * 0.7) continue;
      ctx.globalAlpha = current.life / 0.16; ctx.strokeStyle = '#b4e9b480'; ctx.lineWidth = 12 * ctx.globalAlpha;
      ctx.beginPath(); ctx.moveTo(previous.x, previous.y); ctx.lineTo(current.x, current.y); ctx.stroke();
      ctx.strokeStyle = '#fffdeb'; ctx.lineWidth = 3 * ctx.globalAlpha; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (this.flash && !this.reducedMotion) { ctx.fillStyle = `rgba(230,105,69,${this.flash * 0.8})`; ctx.fillRect(0, 0, this.width, this.height); }
  }

  /** 保留帧间真实时间用于规则计时，页面不可见时停止重绘。 */
  private frame(time: number): void {
    const delta = this.lastTime ? Math.max(0, (time - this.lastTime) / 1000) : 0;
    this.lastTime = time;
    if (!document.hidden) {
      this.update(delta); this.render(); this.updateIn -= delta;
      if (this.updateIn <= 0 && this.session.phase === 'playing') { this.callbacks.update(this.session); this.updateIn = 0.08; }
      if (this.session.phase === 'over' && !this.didEnd) {
        this.didEnd = true; this.strokes.clear(); this.callbacks.update(this.session); this.callbacks.end(this.session.result());
      }
    }
    this.frameId = requestAnimationFrame((next: number): void => this.frame(next));
  }
}
