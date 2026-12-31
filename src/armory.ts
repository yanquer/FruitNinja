// 组装可键盘操作的刀刃收藏与独立试刀区，避免新增动画循环或外部素材依赖。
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
  const resetTrial = bindTrial(root, (): Blade => selected, save.settings.art);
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

/** 独立的刀身、缠柄、刀镡和穗饰，颜色来自对局刀光。 */
function sword(blade: Blade): string {
  const engraving = {
    bamboo: 'M177 27q7-6 14-4q-6 5-14 4M191 23q8 0 12 4q-7 1-12-4',
    frost: 'M187 21a5 5 0 1 0 8 4a5 5 0 0 1-8-4',
    sunset: 'M167 30q12-2 17-6l-1 3q12-1 22-6q-7 7-38 9',
    blossom: 'M190 25q-7-6 0-6q5 1 2 5q7-5 7 1q0 4-6 2q4 7-2 6q-4 0-1-6q-7 5-7-1q0-4 7-1',
  };
  return `<svg viewBox="0 0 320 64" aria-hidden="true">
    <defs>
      <linearGradient id="steel-${blade.id}" x2="0" y2="1">
        <stop stop-color="#132029"/><stop offset=".35" stop-color="${blade.color}"/>
        <stop offset=".68" stop-color="${blade.core}"/><stop offset="1" stop-color="${blade.color}"/>
      </linearGradient>
    </defs>
    <path d="M5 24 Q93 33 228 15 L229 29 Q52 48 5 24Z" stroke="${blade.core}" fill="url(#steel-${blade.id})"/>
    <path d="M28 29 Q104 35 225 20" stroke="#15313c" opacity=".55" fill="none"/>
    <path d="${engraving[blade.id]}" fill="#452914" stroke="${blade.core}" stroke-width=".7"/>
    <g transform="rotate(-6 228 22)" stroke="#f5ca86">
      <rect x="228" y="15" width="81" height="14" rx="5" fill="#271a18"/>
      <path stroke="${blade.color}" stroke-width="5" stroke-dasharray="5 5" d="M238 22h63"/>
      <path stroke="#0d1213" stroke-width="3" d="M240 16l8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12" fill="none"/>
      <rect x="222" y="9" width="8" height="26" rx="4" fill="#ae702c" stroke-width="2"/>
      <path d="M217 15v14M233 15v14M304 15v14M307 24q9 7 0 13v7"/>
      <circle cx="307" cy="42" r="3" fill="${blade.color}"/>
      <path d="M307 45l-5 14h9z" fill="${blade.color}"/>
    </g>
  </svg>`;
}

/** 仅绘制收藏页画布，手势结束保留结果，下一次按下重新试刀。 */
function bindTrial(root: HTMLElement, blade: () => Blade, art: ArtStyle): () => void {
  const button = root.querySelector<HTMLButtonElement>('#trial')!;
  const tip = root.querySelector<HTMLElement>('#trial-tip')!;
  const canvas = root.querySelector<HTMLCanvasElement>('#blade-preview')!;
  const ctx = canvas.getContext('2d')!;
  const center = { x: canvas.width / 2, y: canvas.height / 2 };
  // 试刀与局内 drawFruit 同比例，贴图包含透明留白。
  const halfSize = 120;
  const radius = halfSize * 2 / 2.8;
  let pointer: number | undefined;
  let start: Point | undefined;
  let previous: Point | undefined;
  let cutAngle: number | undefined;
  let dragged = false;
  // 切开时重绘此前的真实折线，避免曲线被首尾直线替代。
  let trail = new Path2D();

  /** 按刀口法线分开两侧果肉，水果始终位于画布中心。 */
  const paint = (): void => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const fruit = fruitSprite('watermelon', cutAngle !== undefined, art);
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(center.x, center.y);
      if (cutAngle !== undefined) { ctx.rotate(cutAngle); ctx.translate(side * 25, 0); }
      ctx.beginPath(); ctx.rect(0, -halfSize, side * halfSize, halfSize * 2); ctx.clip();
      ctx.drawImage(fruit, -halfSize, -halfSize, halfSize * 2, halfSize * 2); ctx.restore();
    }
  };
  /** 清除换刀或取消手势时未完成的输入。 */
  const reset = (): void => {
    pointer = undefined; cutAngle = undefined; dragged = false; paint();
    tip.textContent = '划过西瓜 · 点按演示';
  };
  /** 按实际显示尺寸转换坐标，避开等比留白。 */
  const point = (event: PointerEvent): Point => {
    const box = canvas.getBoundingClientRect();
    return { x: (event.clientX - box.left) * canvas.width / box.width,
      y: (event.clientY - box.top) * canvas.height / box.height };
  };
  /** 按每一段实际刀路检查，划空不播放切开效果。 */
  const move = (event: PointerEvent): void => {
    if (pointer !== event.pointerId || !previous || !start) return;
    const next = point(event);
    if (!dragged && Math.hypot(next.x - start.x, next.y - start.y) < 6) return;
    dragged = true;
    if (cutAngle === undefined && segmentHitsCircle(previous, next, center, radius * .88)) {
      cutAngle = Math.atan2(next.y - previous.y, next.x - previous.x) + Math.PI / 2;
      paint(); ctx.strokeStyle = blade().color; ctx.lineWidth = 5; ctx.stroke(trail);
      tip.textContent = `${blade().name} · 切中，再试一刀`;
    }
    drawBladeSegment(ctx, previous, next, blade(), 1, 2);
    trail.lineTo(next.x, next.y); previous = next;
  };
  button.addEventListener('pointerdown', (event: PointerEvent): void => {
    if (!event.isPrimary || event.button !== 0) return;
    reset(); pointer = event.pointerId; start = previous = point(event);
    trail = new Path2D(); trail.moveTo(start.x, start.y);
    button.setPointerCapture(pointer);
  });
  button.addEventListener('pointermove', move);
  button.addEventListener('pointerup', (event: PointerEvent): void => {
    if (pointer !== event.pointerId) return;
    move(event); pointer = undefined;
    if (dragged && cutAngle === undefined) tip.textContent = '划空 · 试着穿过瓜心';
  });
  button.addEventListener('lostpointercapture', (event: PointerEvent): void => {
    if (pointer === event.pointerId) reset();
  });
  button.addEventListener('click', (event: MouseEvent): void => {
    if (event.detail && dragged) return;
    cutAngle = Math.atan2(448, 168); paint();
    const choice = blade();
    for (let i = 0; i < 28; i++) {
      drawBladeSegment(ctx, { x: 56 + i * 16, y: 214 - i * 6 },
        { x: 72 + i * 16, y: 208 - i * 6 }, choice, .2 + .8 * i / 27, 2);
    }
    tip.textContent = `${blade().name} · 点按演示，再试一刀`;
  });
  return reset;
}
