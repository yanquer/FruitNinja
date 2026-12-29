// 组装可键盘操作的刀刃收藏与静态效果预览，避免新增动画循环或外部素材依赖。
import { BLADES, bladeProgress, drawBladeSegment, type Blade, type BladeId } from './game/blades';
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
export function mountArmory(root: HTMLElement, save: SaveData, equip: (blade: BladeId) => Promise<boolean>): void {
  let selected = BLADES.find((blade): boolean => blade.id === save.settings.blade) ?? BLADES[0];
  root.innerHTML = `<div class="armory-layout"><div class="blade-showcase"><canvas id="blade-preview" width="560" height="260" aria-hidden="true"></canvas><div class="blade-caption"><h3 id="blade-title"></h3><p id="blade-description"></p></div><div class="blade-goal"><span id="blade-condition"></span><span id="blade-progress-value"></span><progress id="blade-progress"></progress></div><button class="primary-action" id="equip-blade"></button><p id="equip-status" class="storage-note" role="status"></p></div><div class="blade-list" role="radiogroup" aria-label="预览刀刃">${BLADES.map((blade): string => {
    const progress = bladeProgress(blade, save);
    return `<label class="blade-option"><input type="radio" name="blade" value="${blade.id}" ${blade.id === selected.id ? 'checked' : ''}><canvas width="160" height="64" data-blade="${blade.id}" aria-hidden="true"></canvas><span><strong>${blade.name}</strong><small data-blade-status="${blade.id}">${blade.id === save.settings.blade ? '已装备' : progress.unlocked ? '可装备' : '待解锁'}</small></span></label>`;
  }).join('')}</div></div>`;
  const button = root.querySelector<HTMLButtonElement>('#equip-blade')!;
  const status = root.querySelector<HTMLElement>('#equip-status')!;
  const radios = root.querySelectorAll<HTMLInputElement>('input[name="blade"]');
  /** 只更新预览和操作状态，保留原生单选焦点以及键盘方向键行为。 */
  const refresh = (): void => {
    const progress = bladeProgress(selected, save); const equipped = selected.id === save.settings.blade;
    root.querySelector('#blade-title')!.textContent = selected.name;
    root.querySelector('#blade-description')!.textContent = selected.description;
    root.querySelector('#blade-condition')!.textContent = progress.description;
    root.querySelector('#blade-progress-value')!.textContent = `${progress.value} / ${progress.target}`;
    const bar = root.querySelector<HTMLProgressElement>('#blade-progress')!;
    bar.max = progress.target; bar.value = progress.value; bar.setAttribute('aria-label', `${selected.name}解锁进度`);
    button.disabled = equipped || !progress.unlocked;
    button.textContent = equipped ? '已装备' : progress.unlocked ? `装备${selected.name}` : '完成目标后解锁';
    status.textContent = '刀刃只改变刀光外观，所有模式均可使用。';
    paintBladePreview(root.querySelector<HTMLCanvasElement>('#blade-preview')!, selected, save.settings.art, true);
    for (const blade of BLADES) {
      root.querySelector(`[data-blade-status="${blade.id}"]`)!.textContent = blade.id === save.settings.blade ? '已装备' : bladeProgress(blade, save).unlocked ? '可装备' : '待解锁';
    }
  };
  for (const blade of BLADES) paintBladePreview(root.querySelector<HTMLCanvasElement>(`[data-blade="${blade.id}"]`)!, blade, save.settings.art);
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
    refresh(); status.textContent = saved ? `已装备${choice.name}，下一刀就能感受。` : `本次已装备${choice.name}，存储暂不可用，重新打开可能恢复旧选择。`;
    root.querySelector<HTMLInputElement>('input:checked')?.focus();
  });
  refresh();
}
