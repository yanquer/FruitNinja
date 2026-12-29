// 原创程序化游戏美术：预渲染水果、果肉切面与青木场景，降低逐帧开销。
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
    watermelon: ['#e2ef75', '#87bb38', '#25542a'], orange: ['#ffdd79', '#f69922', '#ab4614'],
    kiwi: ['#e7c382', '#b28249', '#5c3725'], apple: ['#ff8963', '#f53732', '#940e2d'],
    plum: ['#e6bcf4', '#9651ad', '#391755'], bomb: ['#7e9392', '#354344', '#111e20'],
  };
  ctx.fillStyle = skin(ctx, ...palettes[kind]); ctx.beginPath();
  if (kind === 'apple') {
    // 两侧果肩和底部凹口在小尺寸下也能区别于橙子。
    ctx.moveTo(0, -60);
    ctx.bezierCurveTo(-62, -98, -101, -40, -71, 30);
    ctx.bezierCurveTo(-49, 89, -31, 84, 0, 74);
    ctx.bezierCurveTo(32, 85, 51, 88, 73, 26);
    ctx.bezierCurveTo(99, -43, 55, -97, 0, -60);
    ctx.closePath();
  } else {
    ctx.ellipse(0, 3, kind === 'watermelon' ? 88 : kind === 'kiwi' ? 72 : 78, kind === 'kiwi' ? 88 : 79, 0, 0, TAU);
  }
  ctx.fill();
  if (kind !== 'bomb') {
    ctx.strokeStyle = '#fff4be80'; ctx.lineWidth = 2.5; ctx.stroke();
  }
  ctx.save(); ctx.clip();
  if (kind === 'watermelon') {
    // 深浅相间的瓜纹向两极收拢，起伏固定，旋转时不会闪烁。
    ctx.fillStyle = '#195729d9';
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      for (const side of [-1, 1]) {
        for (let step = -20; step <= 20; step++) {
          const t = step * side / 20;
          const spread = 1 - 0.74 * t * t;
          const ripple = Math.sin(step * 2.6 + i) * 2 + Math.cos(step * 0.72) * 1.5;
          ctx.lineTo((i * 28 + side * 6 + ripple) * spread, 3 + t * 80);
        }
      }
      ctx.fill();
    }
  }
  if (kind === 'orange' || kind === 'kiwi' || kind === 'apple') {
    for (let i = 0; i < 360; i++) {
      const a = i * 2.39996 + Math.sin(i * 31) * 0.12; const r = Math.sqrt(i / 360) * 87;
      const light = i % 3 === 0;
      ellipse(ctx, Math.cos(a) * r, Math.sin(a) * r, light ? 1.4 : 1, kind === 'kiwi' ? 4 : 1,
        light ? '#fff3ab52' : '#67331433', a + Math.sin(i) * 0.45);
    }
  }
  if (kind === 'plum') {
    ctx.strokeStyle = '#4820598c'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, -72); ctx.bezierCurveTo(49, -44, 50, 37, 12, 79); ctx.stroke();
    ctx.strokeStyle = '#f6a7d780'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(7, -72); ctx.bezierCurveTo(56, -44, 56, 37, 18, 79); ctx.stroke();
  }
  if (kind !== 'bomb') {
    const rim = ctx.createRadialGradient(0, 0, 48, 0, 0, 83);
    rim.addColorStop(0, '#37151e00'); rim.addColorStop(0.68, '#37151e32'); rim.addColorStop(1, '#ffda7855');
    ctx.fillStyle = rim; ctx.fillRect(-100, -100, 200, 200);
    if (kind !== 'kiwi') {
      ellipse(ctx, -44, -35, 8, 19, '#fffee798', 0.66);
      ellipse(ctx, -27, -53, 5, 4, '#fffff4b0');
    }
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
  } else if (kind === 'kiwi') {
    ellipse(ctx, 0, -66, 18, 10, '#714225');
    ellipse(ctx, 0, -68, 11, 6, '#d6b073');
  } else if (kind === 'watermelon') {
    ctx.strokeStyle = '#b0c358'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -73); ctx.bezierCurveTo(3, -103, 39, -93, 23, -81); ctx.stroke();
  } else {
    const stem = kind === 'apple' ? -51 : -68;
    ellipse(ctx, 0, stem, 15, 5, '#501e1d66');
    ctx.strokeStyle = '#8e5a2f'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, stem); ctx.quadraticCurveTo(-2, -78, -12, -92); ctx.stroke();
    leaf(ctx, -4, -73, kind === 'apple' ? 63 : 46, -0.35);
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

/** 绘制青木道场，仅在尺寸或美术变化时生成纹理，避免逐帧开销。 */
export function paintLandscape(canvas: HTMLCanvasElement, width: number, height: number, style: ArtStyle = 'basic'): void {
  if (style === 'advanced' && paintAdvancedLandscape(canvas, width, height)) return;
  canvas.width = width; canvas.height = height; const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#19382f'; ctx.fillRect(0, 0, width, height);
  const plank = Math.max(105, width / 8);
  for (let index = 0; index < Math.ceil(width / plank); index++) {
    const x = index * plank;
    const tone = ctx.createLinearGradient(x, 0, x + plank, 0);
    tone.addColorStop(0, '#102920'); tone.addColorStop(0.035, '#2c493b');
    tone.addColorStop(0.4, index % 2 ? '#244335' : '#274839'); tone.addColorStop(1, '#1a382c');
    ctx.fillStyle = tone; ctx.fillRect(x, 0, plank, height);
    ctx.save(); ctx.beginPath(); ctx.rect(x + 3, 0, plank - 5, height); ctx.clip();
    // 固定正弦纹路在缩放与刷新后保持一致，不为纹理分配随机噪声图像。
    for (let grain = 0; grain < 46; grain++) {
      const gx = x + grain * plank / 46;
      ctx.strokeStyle = grain % 3 ? '#c7d8b708' : '#061c151c'; ctx.lineWidth = grain % 4 ? 0.8 : 1.8;
      ctx.beginPath();
      for (let y = -20; y <= height + 20; y += 12) {
        const bend = Math.sin(y / 110 + index * 2 + grain * 0.11) * 5 + Math.sin(y / 43 + grain * 0.08) * 1.5;
        if (y === -20) ctx.moveTo(gx + bend, y); else ctx.lineTo(gx + bend, y);
      }
      ctx.stroke();
    }
    for (let ring = 1; ring <= 6; ring++) {
      ctx.strokeStyle = '#0a251a35'; ctx.lineWidth = 1.2; ctx.beginPath();
      ctx.ellipse(x + plank * .57, height * ((index * .37 + .21) % 1), ring * 3, ring * 12, .08, 0, TAU); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#0c251c'; ctx.fillRect(x, 0, 2, height);
    ctx.fillStyle = '#c1d3a020'; ctx.fillRect(x + 2, 0, 1, height);
  }
  const light = ctx.createRadialGradient(width * .55, height * .42, 20, width * .5, height * .45, width * .7);
  light.addColorStop(0, '#b6d59811'); light.addColorStop(.5, '#071d1420'); light.addColorStop(1, '#061b13d4');
  ctx.fillStyle = light; ctx.fillRect(0, 0, width, height);
  // 两侧少量果汁印记承托街机主题，中央切割区保持清楚。
  for (let drop = 0; drop < 22; drop++) {
    const side = drop % 2 ? .96 : .035; const radius = 3 + drop % 5 * 3;
    ellipse(ctx, width * side + Math.sin(drop * 2) * 38, height * ((drop * .137) % 1), radius, radius * .8, drop % 3 ? '#c4d49a0d' : '#ce936c12', drop);
  }
}
