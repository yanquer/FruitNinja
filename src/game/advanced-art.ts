// 加载并缓存高级版栅格美术；整套成功后启用，避免半加载画面与重复解码。
import type { FruitKind } from './rules';

const sprites = new Map<string, HTMLCanvasElement>();
let landscape: HTMLImageElement | undefined;
let loading: Promise<void> | undefined;

/** 限时获取本地图片并解码，始终释放临时 URL 和网络计时器。 */
async function loadImage(file: string): Promise<HTMLImageElement> {
  const controller = new AbortController();
  let timeout = 0;
  const deadline = new Promise<never>((_resolve, reject): void => {
    timeout = window.setTimeout((): void => { controller.abort(); reject(new Error(`Art asset timed out: ${file}`)); }, 15000);
  });
  let url: string | undefined;
  try {
    const response = await Promise.race([fetch(`${import.meta.env.BASE_URL}assets/advanced/${file}`, { signal: controller.signal }), deadline]);
    if (!response.ok) throw new Error(`Art asset request failed: ${file} (${response.status})`);
    const blob = await Promise.race([response.blob(), deadline]);
    url = URL.createObjectURL(blob);
    const image = new Image(); image.src = url; await Promise.race([image.decode(), deadline]);
    return image;
  } finally { clearTimeout(timeout); if (url) URL.revokeObjectURL(url); }
}

/** 复用同一次加载，按固定图集裁切水果，失败后允许重新尝试。 */
export function loadAdvancedArt(): Promise<void> {
  if (landscape) return Promise.resolve();
  if (loading) return loading;
  loading = Promise.all([loadImage('landscape.webp'), loadImage('fruits.webp')]).then(([background, atlas]): void => {
    const kinds: FruitKind[] = ['watermelon', 'orange', 'kiwi', 'apple', 'plum', 'bomb'];
    if (atlas.width !== 768 || atlas.height !== 1024) throw new Error('Unexpected fruit atlas dimensions');
    for (let index = 0; index < 12; index++) {
      const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
      canvas.getContext('2d')!.drawImage(atlas, index % 3 * 256, Math.floor(index / 3) * 256, 256, 256, 0, 0, 256, 256);
      sprites.set(`${kinds[index % 6]}-${index >= 6}`, canvas);
    }
    landscape = background;
  }).catch((error: unknown): never => {
    sprites.clear(); loading = undefined;
    console.warn('[art] Advanced art could not be loaded; keeping basic art.', error);
    throw error;
  });
  return loading;
}

/** 返回预先裁切的高级水果，未就绪时由调用方使用基础素材。 */
export function advancedSprite(kind: FruitKind, cut: boolean): HTMLCanvasElement | undefined {
  return sprites.get(`${kind}-${cut}`);
}

/** 按覆盖方式绘制高级背景，保留比例并压暗以保证文字与水果清晰。 */
export function paintAdvancedLandscape(canvas: HTMLCanvasElement, width: number, height: number): boolean {
  if (!landscape) return false;
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const scale = Math.max(width / landscape.width, height / landscape.height);
  const drawnWidth = landscape.width * scale; const drawnHeight = landscape.height * scale;
  ctx.drawImage(landscape, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight);
  ctx.fillStyle = '#041b2038'; ctx.fillRect(0, 0, width, height);
  // 月亮与前景竹叶经过顶部控件时，用边缘暗部维持小字和图标的对比。
  const shade = ctx.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, '#031616b8'); shade.addColorStop(0.22, '#03161600');
  shade.addColorStop(0.78, '#03161600'); shade.addColorStop(1, '#0316168c');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, width, height);
  return true;
}
