// 原创程序化游戏美术：预渲染水果、果肉切面与木质场景，降低逐帧开销。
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

/** 绘制经典木质道场，仅在尺寸或美术变化时生成纹理，避免逐帧开销。 */
export function paintLandscape(canvas: HTMLCanvasElement, width: number, height: number, style: ArtStyle = 'basic'): void {
  if (style === 'advanced' && paintAdvancedLandscape(canvas, width, height)) return;
  canvas.width = width; canvas.height = height; const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#402719'; ctx.fillRect(0, 0, width, height);
  const plank = Math.max(85, width / 11);
  for (let index = 0; index < Math.ceil(width / plank); index++) {
    const x = index * plank;
    const tone = ctx.createLinearGradient(x, 0, x + plank, 0);
    tone.addColorStop(0, '#29180f'); tone.addColorStop(0.035, '#64422a');
    tone.addColorStop(0.4, index % 2 ? '#57361f' : '#624128'); tone.addColorStop(1, '#3c2416');
    ctx.fillStyle = tone; ctx.fillRect(x, 0, plank, height);
    ctx.save(); ctx.beginPath(); ctx.rect(x + 3, 0, plank - 5, height); ctx.clip();
    // 固定正弦纹路在缩放与刷新后保持一致，不为纹理分配随机噪声图像。
    for (let grain = 0; grain < 46; grain++) {
      const gx = x + grain * plank / 46;
      ctx.strokeStyle = grain % 3 ? '#e1a86a0c' : '#1a0a0830'; ctx.lineWidth = grain % 4 ? 0.8 : 1.8;
      ctx.beginPath();
      for (let y = -20; y <= height + 20; y += 12) {
        const bend = Math.sin(y / 110 + index * 2 + grain * 0.11) * 5 + Math.sin(y / 43 + grain * 0.08) * 1.5;
        if (y === -20) ctx.moveTo(gx + bend, y); else ctx.lineTo(gx + bend, y);
      }
      ctx.stroke();
    }
    for (let ring = 1; ring <= 6; ring++) {
      ctx.strokeStyle = '#21110b35'; ctx.lineWidth = 1.2; ctx.beginPath();
      ctx.ellipse(x + plank * .57, height * ((index * .37 + .21) % 1), ring * 3, ring * 12, .08, 0, TAU); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#190e09'; ctx.fillRect(x, 0, 2, height);
    ctx.fillStyle = '#c3914e20'; ctx.fillRect(x + 2, 0, 1, height);
  }
  const light = ctx.createRadialGradient(width * .55, height * .42, 20, width * .5, height * .45, width * .7);
  light.addColorStop(0, '#ad733011'); light.addColorStop(.5, '#170a0720'); light.addColorStop(1, '#120805c4');
  ctx.fillStyle = light; ctx.fillRect(0, 0, width, height);
  // 两侧少量果汁印记承托街机主题，中央切割区保持清楚。
  for (let drop = 0; drop < 22; drop++) {
    const side = drop % 2 ? .96 : .035; const radius = 3 + drop % 5 * 3;
    ellipse(ctx, width * side + Math.sin(drop * 2) * 38, height * ((drop * .137) % 1), radius, radius * .8, drop % 3 ? '#d9662620' : '#b7272428', drop);
  }
}
