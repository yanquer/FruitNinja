// 原创程序化游戏美术：预渲染水果、果肉切面与竹林场景，降低逐帧开销。
import type { FruitKind } from './rules';
import type { ArtStyle } from '../storage';
import { advancedSprite, paintAdvancedLandscape } from './advanced-art';
type Context = CanvasRenderingContext2D;
const sprites = new Map<string, HTMLCanvasElement>();
const TAU = Math.PI * 2;

/** 绘制椭圆，集中处理 Canvas 路径。 */
function ellipse(ctx: Context, x: number, y: number, rx: number, ry: number, color: string, rotation = 0): void {
  ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rotation, 0, TAU); ctx.fill();
}

/** 创建水果表皮的高光到暗部渐变。 */
function skin(ctx: Context, light: string, base: string, dark: string): CanvasGradient {
  const gradient = ctx.createRadialGradient(-28, -35, 3, 5, 12, 110);
  gradient.addColorStop(0, light); gradient.addColorStop(0.45, base); gradient.addColorStop(1, dark);
  return gradient;
}

/** 在果柄附近画一枚弯曲绿叶。 */
function leaf(ctx: Context, x: number, y: number, size: number, angle: number): void {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = '#68a856'; ctx.beginPath(); ctx.moveTo(0, 0);
  ctx.bezierCurveTo(size * 0.1, -size * 0.7, size * 0.8, -size * 0.55, size, 0);
  ctx.bezierCurveTo(size * 0.6, size * 0.25, size * 0.15, size * 0.25, 0, 0); ctx.fill();
  ctx.strokeStyle = '#b2c97d'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(size * 0.85, -2); ctx.stroke(); ctx.restore();
}

/** 为不同水果绘制完整外皮与结构细节。 */
function wholeFruit(ctx: Context, kind: FruitKind): void {
  const palettes: Record<FruitKind, [string, string, string]> = {
    watermelon: ['#bad85c', '#417b36', '#123a24'], orange: ['#ffdd79', '#f69922', '#ab4614'],
    kiwi: ['#d1b47d', '#896747', '#4c3426'], apple: ['#ffa386', '#e6483d', '#8c202d'],
    plum: ['#cca5e1', '#8259a8', '#402349'], bomb: ['#7e9392', '#354344', '#111e20'],
  };
  ctx.fillStyle = skin(ctx, ...palettes[kind]); ctx.beginPath();
  ctx.ellipse(0, 3, kind === 'watermelon' ? 88 : 78, kind === 'kiwi' ? 87 : 79, 0, 0, TAU); ctx.fill();
  ctx.save(); ctx.clip();
  if (kind === 'watermelon') {
    ctx.strokeStyle = '#244f27'; ctx.lineWidth = 11;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath(); ctx.moveTo(i * 17, -83); ctx.bezierCurveTo(i * 33 - 12, -20, i * 32 + 8, 30, i * 16, 89); ctx.stroke();
    }
  }
  if (kind === 'orange' || kind === 'kiwi') {
    for (let i = 0; i < 290; i++) {
      const a = i * 2.39996; const r = Math.sqrt(i / 290) * 84;
      ellipse(ctx, Math.cos(a) * r, Math.sin(a) * r, 1.15, kind === 'kiwi' ? 3 : 0.85, '#70401625', a);
    }
  }
  if (kind === 'apple') {
    ctx.strokeStyle = '#ffb16825'; ctx.lineWidth = 2;
    for (let i = -5; i < 5; i++) { ctx.beginPath(); ctx.ellipse(i * 8, 0, 25, 77, 0, -1.4, 1.4); ctx.stroke(); }
  }
  const shine = ctx.createRadialGradient(-29, -38, 1, -29, -38, 50);
  shine.addColorStop(0, '#fff5d742'); shine.addColorStop(1, '#fff5d700');
  ctx.fillStyle = shine; ctx.fillRect(-100, -100, 200, 200); ctx.restore();
  if (kind === 'bomb') {
    ctx.strokeStyle = '#b39e73'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(0, -72); ctx.quadraticCurveTo(-10, -99, 18, -99); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const angle = i * TAU / 6; ctx.strokeStyle = '#ffc56f'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(18 + Math.cos(angle) * 7, -99 + Math.sin(angle) * 7);
      ctx.lineTo(18 + Math.cos(angle) * 16, -99 + Math.sin(angle) * 16); ctx.stroke();
    }
    ctx.strokeStyle = '#b0bdb080'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 2, 57, -2.9, -1.9); ctx.stroke();
    ctx.strokeStyle = '#efb291'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-16, -13); ctx.lineTo(16, 19); ctx.moveTo(16, -13); ctx.lineTo(-16, 19); ctx.stroke();
  } else {
    ctx.strokeStyle = '#756044'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -72); ctx.quadraticCurveTo(-2, -86, 6, -95); ctx.stroke();
    if (kind !== 'kiwi') leaf(ctx, 3, -83, 42, -0.2);
  }
}

/** 绘制可用于分离动画的水果切面，保持外皮与果肉一致。 */
function cutFruit(ctx: Context, kind: FruitKind): void {
  if (kind === 'bomb') { wholeFruit(ctx, kind); return; }
  const rind = kind === 'watermelon' ? '#367647' : kind === 'kiwi' ? '#8a6241' : kind === 'orange' ? '#e7801e' : '#d44443';
  ellipse(ctx, 0, 0, 84, 81, rind);
  ellipse(ctx, 0, 0, 78, 75, kind === 'watermelon' ? '#d9e5a6' : '#ffe2a4');
  const flesh = kind === 'watermelon' ? ['#ff8a7b', '#ef455a', '#c53250'] : kind === 'kiwi' ? ['#e5ec8e', '#9ec64b', '#5c9c39'] : kind === 'orange' ? ['#ffdf7b', '#ffb238', '#ef801b'] : kind === 'plum' ? ['#ffd399', '#eaaa7a', '#b66b64'] : ['#fff0b9', '#f6d69b', '#e8b376'];
  ctx.fillStyle = skin(ctx, flesh[0], flesh[1], flesh[2]); ctx.beginPath(); ctx.ellipse(0, 0, 72, 69, 0, 0, TAU); ctx.fill();
  if (kind === 'orange') {
    for (let i = 0; i < 10; i++) {
      const a = i * TAU / 10; ctx.strokeStyle = '#fff1b7b0'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 71, Math.sin(a) * 68); ctx.stroke();
      for (let j = 0; j < 11; j++) {
        const r = 22 + j * 4; ellipse(ctx, Math.cos(a + 0.3) * r, Math.sin(a + 0.3) * r, 3, 1.1, '#ffdf8175', a);
      }
    }
    ellipse(ctx, 0, 0, 8, 8, '#fff0bf');
  } else if (kind === 'watermelon' || kind === 'kiwi') {
    const count = kind === 'kiwi' ? 28 : 15;
    for (let i = 0; i < count; i++) {
      const a = i * TAU / count; const r = kind === 'kiwi' ? 30 + i % 2 * 7 : 41 + i % 3 * 6;
      ellipse(ctx, Math.cos(a) * r, Math.sin(a) * r, kind === 'kiwi' ? 1.8 : 2.8, kind === 'kiwi' ? 3.4 : 5, '#3c3432', a - Math.PI / 2);
      if (kind === 'kiwi') {
        ctx.strokeStyle = '#e2ee8666'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 16, Math.sin(a) * 16);
        ctx.lineTo(Math.cos(a) * 64, Math.sin(a) * 62); ctx.stroke();
      }
    }
    if (kind === 'kiwi') ellipse(ctx, 0, 0, 17, 23, '#e9edaf');
  } else {
    ellipse(ctx, 0, 0, 12, 22, kind === 'plum' ? '#78422b' : '#f6e6b4');
    if (kind === 'apple') { ellipse(ctx, -7, 0, 3, 7, '#563b2a', -0.3); ellipse(ctx, 7, 0, 3, 7, '#563b2a', 0.3); }
  }
}

/** 按类型与切面缓存画布，每种素材仅创建一次。 */
export function fruitSprite(kind: FruitKind, cut = false, style: ArtStyle = 'basic'): HTMLCanvasElement {
  const advanced = style === 'advanced' ? advancedSprite(kind, cut) : undefined;
  if (advanced) return advanced;
  const key = `${kind}-${cut}`; const cached = sprites.get(key); if (cached) return cached;
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d')!; ctx.translate(128, 132); ctx.scale(1.13, 1.13);
  if (cut) cutFruit(ctx, kind); else wholeFruit(ctx, kind);
  sprites.set(key, canvas); return canvas;
}

/** 用原生画布绘制分层竹林，仅在尺寸变化时重绘背景。 */
export function paintLandscape(canvas: HTMLCanvasElement, width: number, height: number, style: ArtStyle = 'basic'): void {
  if (style === 'advanced' && paintAdvancedLandscape(canvas, width, height)) return;
  canvas.width = width; canvas.height = height; const ctx = canvas.getContext('2d')!;
  const wash = ctx.createLinearGradient(0, 0, 0, height);
  wash.addColorStop(0, '#153b38'); wash.addColorStop(0.6, '#1b4540'); wash.addColorStop(1, '#0a2424');
  ctx.fillStyle = wash; ctx.fillRect(0, 0, width, height);
  const moonX = width * 0.78; const moonY = height * 0.2; const moonR = Math.min(width, height) * 0.075;
  const mist = ctx.createRadialGradient(moonX, moonY, 0, moonX, moonY, moonR * 5);
  mist.addColorStop(0, '#c5dbad20'); mist.addColorStop(1, '#c5dbad00'); ctx.fillStyle = mist; ctx.fillRect(0, 0, width, height);
  ellipse(ctx, moonX, moonY, moonR, moonR, '#d8dfbcb0');
  for (let layer = 0; layer < 3; layer++) {
    ctx.fillStyle = ['#35615b38', '#274f4966', '#12332f90'][layer]; ctx.beginPath(); ctx.moveTo(0, height);
    for (let x = 0; x <= width + 30; x += 30) {
      const y = height * (0.48 + layer * 0.13) + Math.sin(x / (width * 0.14) + layer * 3) * height * 0.08 + Math.sin(x / (width * 0.047) + layer) * height * 0.018;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height); ctx.closePath(); ctx.fill();
  }
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < 5; i++) {
      const x = side === 0 ? width * (i * 0.029 - 0.04) : width * (1.04 - i * 0.025);
      bamboo(ctx, x, height, height * (0.9 + (i % 3) * 0.1), (side ? -1 : 1) * (0.05 + i * 0.015), i, Math.min(1, width / 1100));
    }
  }
  const vignette = ctx.createRadialGradient(width / 2, height * 0.4, height * 0.15, width / 2, height * 0.45, Math.max(width, height) * 0.65);
  vignette.addColorStop(0, '#04181500'); vignette.addColorStop(1, '#031d1bb8'); ctx.fillStyle = vignette; ctx.fillRect(0, 0, width, height);
}

/** 绘制带竹节与叶簇的单根竹子，远近使用不同透明度。 */
function bamboo(ctx: Context, x: number, y: number, height: number, angle: number, depth: number, scale: number): void {
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, 1); ctx.rotate(angle); const segment = height / 7;
  ctx.strokeStyle = depth % 2 ? '#0c2c29b0' : '#4b6d5555'; ctx.lineWidth = 11 - depth;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -height); ctx.stroke();
  for (let i = 1; i < 8; i++) {
    const by = -i * segment; ctx.strokeStyle = '#82966b30'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-7, by); ctx.lineTo(7, by); ctx.stroke();
    const sign = i % 2 ? 1 : -1;
    ctx.strokeStyle = '#173b2d'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, by); ctx.quadraticCurveTo(sign * 30, by - 10, sign * 85, by - 47); ctx.stroke();
    for (let j = 0; j < 5; j++) {
      const lx = sign * (20 + j * 14); const ly = by - 6 - j * 8;
      ctx.fillStyle = depth > 2 ? '#28523c90' : '#0c2925'; ctx.beginPath(); ctx.moveTo(lx, ly);
      ctx.quadraticCurveTo(lx + sign * 30, ly - 35, lx + sign * 48, ly - 41);
      ctx.quadraticCurveTo(lx + sign * 24, ly - 5, lx, ly); ctx.fill();
    }
  }
  ctx.restore();
}
