// 组装可键盘操作的刀刃收藏与独立试刀区，试刀特效仅在本次动作期间绘制。
import { BLADES, bladeProgress, drawBladeSegment, type Blade, type BladeId } from './game/blades';
import { segmentHitsCircle, type Point } from './game/rules';
import { fruitSprite } from './game/art';
import type { ArtStyle, SaveData } from './storage';

/** 在固定尺寸画布绘制真实刀光，详细预览同时展示被切开的原创水果。 */
export function paintBladePreview(canvas: HTMLCanvasElement, blade: Blade, art: ArtStyle, detailed: boolean = false): void {
  const ctx = canvas.getContext('2d'); if (!ctx) return;
  const width = canvas.width; const height = canvas.height;
  ctx.clearRect(0, 0, width, height); ctx.lineCap = 'butt';
  if (detailed) {
    const fruit = fruitSprite('watermelon', true, art); const size = height * 0.85;
    const rotation = Math.atan2(width * 0.8, height * 0.6);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(width * 0.5 + side * 15 * Math.cos(rotation), height * 0.55 + side * 15 * Math.sin(rotation));
      ctx.rotate(rotation + side * 0.08);
      ctx.beginPath(); ctx.rect(side < 0 ? -size : 0, -size, size, size * 2); ctx.clip();
      ctx.drawImage(fruit, -size / 2, -size / 2, size, size); ctx.restore();
    }
  }
  for (let index = 1; index <= 32; index++) {
    const t = index / 32; const before = (index - 1) / 32;
    drawBladeSegment(ctx, { x: width * (0.1 + before * 0.8), y: height * (0.85 - before * 0.6) },
      { x: width * (0.1 + t * 0.8), y: height * (0.85 - t * 0.6) }, blade, 0.15 + t * 0.85, detailed ? 2 : 1);
  }
}

/** 创建收藏单选组与装备操作，允许预览未解锁刀刃并明确呈现获取条件。 */
export function mountArmory(root: HTMLElement, save: SaveData, equip: (blade: BladeId) => Promise<boolean>, initial: BladeId = save.settings.blade): void {
  let selected = BLADES.find((blade): boolean => blade.id === initial) ?? BLADES[0];
  root.innerHTML = `<div class="armory-layout">
    <div class="blade-list" role="radiogroup" aria-label="预览刀刃">
      ${BLADES.map((blade): string => `
        <label class="blade-option" style="--metal:${blade.color}">
          <input type="radio" name="blade" value="${blade.id}" ${blade.id === selected.id ? 'checked' : ''}>
          <span><strong>${blade.name}</strong><small data-blade-status="${blade.id}"></small></span>
          ${sword(blade)}
        </label>`).join('')}
    </div>
    <div class="blade-showcase">
      <div class="blade-caption"><h3 id="blade-title"></h3><p id="blade-description"></p></div>
      <button id="trial" aria-label="点按试刀" aria-describedby="trial-tip">
        <canvas id="blade-preview" width="560" height="260" aria-hidden="true"></canvas>
        <span id="trial-tip" role="status"></span>
      </button>
      <div class="blade-goal"><span id="blade-condition"></span><span id="blade-progress-value"></span><progress id="blade-progress"></progress></div>
      <button class="primary-action" id="equip-blade"></button>
      <p id="equip-status" class="storage-note" role="status"></p>
    </div></div>`;
  const resetTrial = bindTrial(root, (): Blade => selected, save.settings);
  const button = root.querySelector<HTMLButtonElement>('#equip-blade')!;
  const status = root.querySelector<HTMLElement>('#equip-status')!;
  const radios = root.querySelectorAll<HTMLInputElement>('input[name="blade"]');
  /** 只更新预览和操作状态，保留原生单选焦点以及键盘方向键行为。 */
  const refresh = (): void => {
    const progress = bladeProgress(selected, save); const equipped = selected.id === save.settings.blade;
    root.style.setProperty('--metal', selected.color);
    const title = root.querySelector<HTMLElement>('#blade-title')!;
    title.textContent = selected.name;
    title.dataset.state = equipped ? '已装备' : progress.unlocked ? '试用' : '锁定试用';
    root.querySelector('#blade-description')!.textContent = selected.description;
    root.querySelector('#blade-condition')!.textContent = progress.description;
    root.querySelector('#blade-progress-value')!.textContent = `${progress.value} / ${progress.target}`;
    const bar = root.querySelector<HTMLProgressElement>('#blade-progress')!;
    bar.max = progress.target; bar.value = progress.value; bar.setAttribute('aria-label', `${selected.name}解锁进度`);
    button.disabled = equipped || !progress.unlocked;
    button.textContent = equipped ? '已装备' : progress.unlocked ? `装备${selected.name}` : '完成目标后解锁';
    status.textContent = '试刀不计分 · 仅装备时保存外观';
    resetTrial();
    for (const blade of BLADES) {
      root.querySelector(`[data-blade-status="${blade.id}"]`)!.textContent = blade.id === save.settings.blade ? '✓ 已装备' : bladeProgress(blade, save).unlocked ? blade === selected ? '试用中' : '可装备' : '待解锁';
    }
  };
  radios.forEach((radio: HTMLInputElement): void => radio.addEventListener('change', (): void => {
    selected = BLADES.find((blade): boolean => blade.id === radio.value)!; refresh();
  }));
  button.addEventListener('click', async (): Promise<void> => {
    if (!bladeProgress(selected, save).unlocked || button.disabled) return;
    const choice = selected; button.disabled = true; button.textContent = '正在装备…';
    radios.forEach((radio: HTMLInputElement): void => { radio.disabled = true; });
    const saved = await equip(choice.id);
    if (!root.isConnected) return;
    radios.forEach((radio: HTMLInputElement): void => { radio.disabled = false; });
    refresh(); status.textContent = save.settings.blade !== choice.id ? '解锁进度有变化，未装备。' : saved ? `已装备${choice.name}，下一刀就能感受。` : `本次已装备${choice.name}，存储暂不可用，重新打开可能恢复旧选择。`;
    root.querySelector<HTMLInputElement>('input:checked')?.focus();
  });
  refresh();
}

/** 四把刀共用透明图集，错层裁切保留刀穗并避开相邻刀镡。 */
function sword(blade: Blade): string {
  return `<i aria-hidden="true" class="weapon weapon-${blade.id}"></i>`;
}

/** 以瓜心为原点绘制试刀专用素材。高级版保留原整瓜，切面共用带皮的两半。 */
function paintMelon(ctx: CanvasRenderingContext2D, art: ArtStyle, atlas: HTMLImageElement | undefined,
  angle: number | undefined, spread: number): void {
  ctx.save();
  ctx.shadowColor = '#03121dcc'; ctx.shadowOffsetY = 8; ctx.shadowBlur = 14;
  if (angle === undefined) {
    if (atlas && art === 'basic') ctx.drawImage(atlas, 0, 0, 836, 941, -109, -128, 218, 245);
    else ctx.drawImage(fruitSprite('watermelon', false, art), -127, -127, 254, 254);
    ctx.restore(); return;
  }
  ctx.rotate(angle);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * spread * 9, side * (48 + spread * 12));
    ctx.rotate(side * spread * .07);
    if (atlas) {
      // 图集右侧两个瓜瓣的红瓤朝向切口，保持刀路中间的负空间。
      const y = side < 0 ? 0 : 470;
      ctx.drawImage(atlas, 836, y, 836, 470, -102, -57, 204, 114);
    } else {
      // 图集未就绪时用现有瓜皮和压扁的切面合成立体半瓜，仍可正常试刀。
      ctx.save(); ctx.scale(1, .92); ctx.translate(0, -side * 28);
      ctx.beginPath(); ctx.rect(-128, 0, 256, side * 128); ctx.clip();
      ctx.drawImage(fruitSprite('watermelon', false, art), -120, -120, 240, 240);
      ctx.restore(); ctx.shadowColor = 'transparent';
      ctx.drawImage(fruitSprite('watermelon', true, art), -121, -side * 26 - 30, 242, 60);
    }
    ctx.restore();
  }
  ctx.restore();
}

/** 让汁液从刀口两端飞出，沿重力下坠；短亮边使水珠在暗色远山上可辨。 */
function paintJuice(ctx: CanvasRenderingContext2D, angle: number, t: number): void {
  ctx.save(); ctx.globalAlpha = Math.min(1, (1 - t) * 2);
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1;
    const direction = angle + Math.sin(i * 4.1) * .63;
    const distance = side * (60 + (50 + i % 5 * 22) * t);
    const r = 2.6 + i % 4;
    ctx.save();
    ctx.translate(Math.cos(direction) * distance, Math.sin(direction) * distance + 90 * t * t - 40 * t);
    ctx.rotate(direction); ctx.scale(1.8 - t * .8, 1);
    const fill = ctx.createRadialGradient(-r * .35, -r * .4, 0, 0, 0, r);
    fill.addColorStop(0, '#fff6ee'); fill.addColorStop(.32, '#ff9587'); fill.addColorStop(1, '#c6243c');
    ctx.fillStyle = fill; ctx.strokeStyle = '#ffdfcc'; ctx.lineWidth = .9;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}

/** 试刀区独立记录刀光。切面停留供比较，换刀或再次按下立即取消上一刀。 */
function bindTrial(root: HTMLElement, blade: () => Blade, settings: SaveData['settings']): () => void {
  const button = root.querySelector<HTMLButtonElement>('#trial')!;
  const tip = root.querySelector<HTMLElement>('#trial-tip')!;
  const canvas = root.querySelector<HTMLCanvasElement>('#blade-preview')!;
  const ctx = canvas.getContext('2d')!;
  const center = { x: canvas.width / 2, y: canvas.height / 2 };
  const radius = 240 / 2.8;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const ink = document.createElement('canvas');
  ink.width = canvas.width; ink.height = canvas.height;
  const trail = ink.getContext('2d')!;
  let pointer: number | undefined;
  let previous: Point | undefined;
  let angle: number | undefined;
  let dragged = false;
  let frame = 0;
  let hitAt = 0;
  let released: number | undefined;
  let atlas: HTMLImageElement | undefined;

  /** 只在命中与收刀后的短时段内刷新，关闭弹窗后不再请求下一帧。 */
  const paint = (): void => {
    cancelAnimationFrame(frame);
    if (!root.isConnected || !root.closest('dialog[open]')) return;
    const now = performance.now();
    const t = motion.matches || angle === undefined ? 1 : Math.min(1, (now - hitAt) / 580);
    const fade = motion.matches || released === undefined ? 0 : Math.min(1, (now - released) / 420);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save(); ctx.translate(center.x, center.y);
    paintMelon(ctx, settings.art, atlas, angle, 1 - Math.pow(1 - Math.min(t * 2, 1), 3));
    if (angle !== undefined && settings.particles && t < 1) paintJuice(ctx, angle, t);
    ctx.restore();
    ctx.save(); ctx.globalAlpha = 1 - fade; ctx.shadowBlur = 9; ctx.shadowColor = blade().color;
    ctx.drawImage(ink, 0, 0); ctx.restore();
    if (t < 1 || (!motion.matches && released !== undefined && fade < 1)) frame = requestAnimationFrame(paint);
  };
  const image = new Image();
  image.onload = (): void => { atlas = image; paint(); };
  image.onerror = (): void => { console.warn('[armory] Melon unavailable; using local fruit sprites.'); };
  image.src = `${import.meta.env.BASE_URL}assets/dojo/melon.webp`;

  /** 取消旧手势时一并清空离屏刀迹。 */
  const reset = (): void => {
    pointer = undefined; angle = undefined; dragged = false; released = undefined;
    trail.clearRect(0, 0, ink.width, ink.height); paint();
    tip.textContent = '划过西瓜\n点按演示';
  };
  /** 显示尺寸与原始画布的坐标映射。 */
  const point = (event: PointerEvent): Point => {
    const box = canvas.getBoundingClientRect();
    return { x: (event.clientX - box.left) * canvas.width / box.width,
      y: (event.clientY - box.top) * canvas.height / box.height };
  };
  /** 只按原有线段与圆的相交结果触发一次切开。 */
  const move = (event: PointerEvent): void => {
    if (pointer !== event.pointerId || !previous) return;
    const next = point(event);
    const dx = next.x - previous.x; const dy = next.y - previous.y;
    if (!dragged && Math.hypot(dx, dy) < 6) return;
    dragged = true;
    if (angle === undefined && segmentHitsCircle(previous, next, center, radius * .88)) {
      angle = dx < 0 ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx);
      hitAt = performance.now(); tip.textContent = `${blade().name}切中\n再试一刀`;
    }
    drawBladeSegment(trail, previous, next, blade(), 1, 2);
    previous = next; paint();
  };
  button.addEventListener('pointerdown', (event: PointerEvent): void => {
    if (!event.isPrimary || event.button !== 0) return;
    reset(); pointer = event.pointerId; previous = point(event);
    button.setPointerCapture(pointer);
  });
  button.addEventListener('pointermove', move);
  button.addEventListener('pointerup', (event: PointerEvent): void => {
    if (pointer !== event.pointerId) return;
    move(event); pointer = undefined;
    if (dragged && angle === undefined) tip.textContent = '划空\n穿过瓜心';
    if (dragged) { released = performance.now(); paint(); }
  });
  button.addEventListener('lostpointercapture', (event: PointerEvent): void => {
    if (pointer === event.pointerId) reset();
  });
  button.addEventListener('click', (event: MouseEvent): void => {
    if (event.detail && dragged) return;
    reset(); angle = Math.atan2(-168, 448); hitAt = released = performance.now();
    const choice = blade();
    for (let i = 0; i < 28; i++) {
      drawBladeSegment(trail, { x: 56 + i * 16, y: 214 - i * 6 },
        { x: 72 + i * 16, y: 208 - i * 6 }, choice, .2 + .8 * i / 27, 2);
    }
    tip.textContent = `${choice.name}演示\n再试一刀`; paint();
  });
  return reset;
}
