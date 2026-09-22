// 组装中文游戏界面、设置与结算流程，保持 DOM 界面和 Canvas 游戏引擎解耦。
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { GameEngine } from './game/engine';
import { MODES, POWER_UPS, type Mode, type PowerUp } from './game/rules';
import { achievements, type Achievement } from './game/achievements';
import type { Session, GameResult } from './game/session';
import { readSave, updateSave, type ArtStyle, type SaveData } from './storage';
import { icon } from './icons';
import { fruitSprite } from './game/art';
import type { FruitKind } from './game/rules';

const save = readSave();
let selectedMode: Mode = 'classic';
let lastFocus: HTMLElement | null = null;
let modalKind = '';
let viewRevision = 0;
let roundRevision = 0;
let toastTimer = 0;
let resumeTimer = 0;
let pendingSaves = 0;
let requestedArt: ArtStyle = 'basic';
let artRequest = 0;
let artStatus = '切换后立即生效，不影响玩法与战绩。';
let installPrompt: InstallPrompt | null = null;
interface InstallPrompt extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
const portrait = matchMedia('(orientation: portrait)');
const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <main class="dojo" aria-label="果切道场游戏">
    <canvas id="game" aria-label="水果切割区域，按住鼠标左键拖动或手指滑动切水果" tabindex="-1"></canvas>
    <header class="topbar">
      <a class="brand" href="#" aria-label="果切道场首页"><span class="brand-mark">${icon('blade')}</span><span>果切道场<small>FRUIT DOJO</small></span></a>
      <div class="top-actions">
        <span class="local-badge"><i></i><span id="offline-status">单机 · 随时开局</span></span>
        <button class="icon-button" id="sound" aria-label="关闭音效" title="音效">${icon('sound')}</button>
        <button class="icon-button" id="settings" aria-label="游戏设置" title="游戏设置">${icon('settings')}</button>
        <button class="icon-button fullscreen-button" id="fullscreen" aria-label="全屏游戏" title="全屏游戏">${icon('expand')}</button>
      </div>
    </header>
    <section id="menu" class="menu" aria-label="游戏主菜单">
      <div class="title-group">
        <div class="title-line"><h1 aria-label="果切道场"><span>果切</span><span>道场</span></h1></div>
        <p class="tagline">一刀，切开好心情。</p>
      </div>
      <div class="menu-controls">
        <div class="mode-picker" role="radiogroup" aria-label="选择游戏模式">
          ${modeOption('classic', 'watermelon', '三次机会 · 挑战极限')}
          ${modeOption('arcade', 'orange', '60 秒 · 连斩冲分')}
          ${modeOption('zen', 'kiwi', '90 秒 · 只管尽兴')}
        </div>
        <div class="mode-detail"><p class="mode-description" id="mode-description">${MODES.classic.description}</p><div id="mode-features" class="mode-features"></div></div>
        <button class="start-button" id="start">${icon('blade')}<span>开始游戏</span>${icon('arrow')}</button>
        <p class="input-hint"><span class="mouse-shape" aria-hidden="true"></span><span class="desktop-hint">按住鼠标划动</span><span class="touch-hint">手指划过水果</span><span class="hint-dot">·</span>一刀切中 3 枚，触发连斩</p>
      </div>
      <div class="menu-bottom">
        <button class="text-button" id="records">${icon('trophy')}<span>我的战绩</span><span class="record-value" id="best-preview">未留纪录</span></button>
        <div class="bottom-actions"><button class="text-button" id="achievements">${icon('trophy')}成就<span id="achievement-count">0 / 6</span></button><button class="text-button" id="help">${icon('help')}玩法</button><button class="text-button" id="install">${icon('download')}安装游戏</button></div>
      </div>
    </section>
    <section id="hud" class="hud" aria-label="游戏状态" hidden>
      <div class="score-block"><span>本局得分</span><strong id="score">0</strong><small id="high-score">最佳 0</small></div>
      <div class="round-center"><span id="round-mode">经典模式</span><div id="round-limit"></div></div>
      <button id="pause" class="icon-button pause-button" aria-label="暂停游戏">${icon('pause')}</button>
      <div id="game-tip" class="game-tip">划过水果，开始你的刀锋练习</div>
      <span class="pause-hint">ESC / 空格 暂停</span>
      <progress id="time-progress" class="time-progress" aria-label="本局剩余时间" max="60" value="60" hidden></progress>
      <div id="power-status" class="power-status" aria-label="生效中的道具"></div>
    </section>
    <div id="resume-countdown" class="resume-countdown" role="status" hidden><span>准备出刀</span><strong id="resume-number">3</strong><small>水果与计时仍然暂停</small></div>
    <dialog id="dialog" aria-labelledby="dialog-title"><div id="dialog-content"></div></dialog>
    <div id="toast" class="toast" role="status" hidden></div>
  </main>
  <dialog id="orientation-gate" aria-labelledby="orientation-title" aria-describedby="orientation-description">
    <div class="rotate-device" aria-hidden="true">${icon('expand')}</div>
    <h2 id="orientation-title">横过来，开切！</h2>
    <p id="orientation-description">旋转设备至横屏，留出痛快挥刀的空间。</p>
    <button class="primary-action" id="rotate-fullscreen">${icon('expand')}尝试全屏横屏</button>
    <small>若未自动旋转，请关闭设备的方向锁定后横持。</small>
  </dialog>`;
const canvas = element<HTMLCanvasElement>('#game');
const dialog = element<HTMLDialogElement>('#dialog');
export const game = new GameEngine(canvas, save.settings, { update: updateHud, end: showResult, pause: showPause });
app.inert = true;
// 启动时通过事务读取新存档或迁移旧版 localStorage，完成后才开放操作。
void persist((): void => {}).finally((): void => { bindEvents(); app.inert = false; });

/** 安全获取本模块已创建的必需元素。 */
function element<T extends HTMLElement = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector); if (!found) throw new Error(`Missing UI element: ${selector}`); return found;
}

/** 创建带原生单选语义的模式入口，支持键盘方向键切换。 */
function modeOption(mode: Mode, fruit: FruitKind, detail: string): string {
  return `<label class="mode-option" data-mode="${mode}"><input type="radio" name="mode" value="${mode}" ${mode === 'classic' ? 'checked' : ''}><span class="mode-content"><span class="mode-fruit"><canvas data-fruit="${fruit}" width="256" height="256" aria-hidden="true"></canvas><span class="mode-check" aria-hidden="true">${icon('check')}</span></span><span><strong>${MODES[mode].name}</strong><small>${detail}</small><span class="mode-record" id="record-${mode}">等待你的第一刀</span></span></span></label>`;
}

/** 绑定应用级事件，游戏输入由引擎单独处理。 */
function bindEvents(): void {
  paintModeFruit(); syncOrientation();
  portrait.addEventListener('change', syncOrientation);
  element('#orientation-gate').addEventListener('cancel', (event: Event): void => event.preventDefault());
  element('#rotate-fullscreen').addEventListener('click', (): void => { void toggleFullscreen(); });
  element('#start').addEventListener('click', startGame);
  element('#pause').addEventListener('click', (): void => { game.pause(); showPause(); });
  element('#settings').addEventListener('click', showSettings);
  element('#records').addEventListener('click', showRecords);
  element('#achievements').addEventListener('click', (): void => { void showAchievements(); });
  element('#help').addEventListener('click', showHelp);
  element('#install').addEventListener('click', (): void => { void installGame(); });
  element('#sound').addEventListener('click', (): void => {
    const enabled = !save.settings.sound; save.settings.sound = enabled; updateSound(); game.audio.unlock();
    void persist((latest: SaveData): void => { latest.settings.sound = enabled; });
  });
  element('#fullscreen').addEventListener('click', (): void => { void toggleFullscreen(); });
  element('.brand').addEventListener('click', (event: MouseEvent): void => {
    event.preventDefault(); if (game.session.phase === 'playing') { game.pause(); showPause(); }
  });
  document.querySelectorAll<HTMLInputElement>('input[name="mode"]').forEach((input: HTMLInputElement): void => {
    input.addEventListener('change', (): void => {
      selectedMode = input.value as Mode; element('#mode-description').textContent = MODES[selectedMode].description; updateBest();
    });
  });
  dialog.addEventListener('cancel', (event: Event): void => { event.preventDefault(); closeDialog(); });
  dialog.addEventListener('click', (event: MouseEvent): void => {
    if (event.target === dialog && modalKind !== 'result' && modalKind !== 'pause') closeDialog();
  });
  document.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.repeat || (event.code !== 'Space' && event.code !== 'Escape')) return;
    if (resumeTimer) { event.preventDefault(); cancelResume(); showPause(); return; }
    if (game.session.phase === 'playing' && !dialog.open) { event.preventDefault(); game.pause(); showPause(); }
    else if (game.session.phase === 'paused' && modalKind === 'pause' && event.code === 'Space' && event.target === dialog) { event.preventDefault(); closeDialog(); }
  });
  window.addEventListener('beforeinstallprompt', (event: Event): void => { event.preventDefault(); installPrompt = event as InstallPrompt; });
  window.addEventListener('appinstalled', (): void => { installPrompt = null; toast('已安装，随时可以开局。'); });
  window.addEventListener('blur', interruptResume);
  document.addEventListener('visibilitychange', (): void => { if (document.hidden) interruptResume(); });
}

/** 切换主菜单为游戏画布，并将焦点交给游戏区域。 */
function startGame(): void {
  if (portrait.matches) { syncOrientation(); return; }
  cancelResume();
  viewRevision++; roundRevision++;
  if (dialog.open) dialog.close(); modalKind = '';
  element('#menu').hidden = true; element('#hud').hidden = false; app.classList.add('is-playing');
  game.start(selectedMode); canvas.focus({ preventScroll: true });
}

/** 回到菜单并恢复主要操作按钮焦点。 */
function backToMenu(): void {
  cancelResume();
  viewRevision++; roundRevision++;
  dialog.close(); modalKind = ''; game.menu(); element('#menu').hidden = false; element('#hud').hidden = true;
  app.classList.remove('is-playing'); updateBest(); element('#start').focus();
}

/** 仅更新必要的 HUD 文本，避免每帧重建 DOM。 */
function updateHud(session: Session): void {
  element('#score').textContent = String(session.score);
  element('#high-score').textContent = `最佳 ${Math.max(save.records[session.mode].score, session.score)}`;
  element('#round-mode').textContent = MODES[session.mode].name;
  const limit = element('#round-limit');
  if (session.mode === 'classic') {
    limit.classList.remove('time-warning');
    limit.innerHTML = [0, 1, 2].map((index: number): string => `<span class="life ${index < session.misses ? 'lost' : ''}" aria-hidden="true"></span>`).join('');
    limit.setAttribute('aria-label', `剩余 ${3 - session.misses} 次漏果机会`);
  } else {
    limit.textContent = `${Math.ceil(session.remaining)} 秒`; limit.classList.toggle('time-warning', session.remaining <= 10);
    limit.setAttribute('aria-label', `剩余 ${Math.ceil(session.remaining)} 秒`);
  }
  element('#game-tip').hidden = session.elapsed > 3;
  element('#game-tip').textContent = session.mode === 'arcade' ? '切开彩环特殊果，触发缓速、双倍或狂热' : '划过水果，开始你的刀锋练习';
  const progress = element<HTMLProgressElement>('#time-progress');
  progress.hidden = session.mode === 'classic'; progress.max = MODES[session.mode].seconds || 1; progress.value = session.remaining;
  progress.classList.toggle('time-warning', session.remaining <= 10);
  const effects = (Object.keys(POWER_UPS) as PowerUp[]).filter((power): boolean => session.effects[power] > 0);
  element('#power-status').innerHTML = effects.map((power): string => `<div class="power-chip power-${power}"><b>${POWER_UPS[power].mark}</b><span>${POWER_UPS[power].name}</span><strong>${Math.ceil(session.effects[power])}s</strong></div>`).join('');
}

/** 使用原生模态对话框提供焦点约束并保留返回焦点。 */
function openDialog(kind: string, content: string): void {
  cancelResume();
  viewRevision++;
  if (!dialog.open) lastFocus = document.activeElement as HTMLElement | null;
  modalKind = kind; dialog.dataset.kind = kind; element('#dialog-content').innerHTML = content;
  if (!dialog.open) dialog.showModal();
  // 异步战绩或结算完成时，方向引导仍须保持在最上层并接管焦点。
  const gate = element<HTMLDialogElement>('#orientation-gate');
  if (gate.open) { gate.close(); gate.showModal(); }
  dialog.querySelector<HTMLButtonElement>('[data-close]')?.addEventListener('click', closeDialog);
}

/** 关闭浮层时恢复暂停游戏或原控制项焦点。 */
function closeDialog(): void {
  viewRevision++;
  if (modalKind === 'result') { backToMenu(); return; }
  dialog.close(); modalKind = '';
  if (game.session.phase === 'paused') beginResume();
  else lastFocus?.focus();
}

/** 清理恢复倒计时，重开、回菜单或再次暂停均不会留下迟到回调。 */
function cancelResume(): void {
  window.clearTimeout(resumeTimer); resumeTimer = 0;
  element('#resume-countdown').hidden = true;
}

/** 恢复前给出三秒准备时间，游戏状态保持暂停，不消耗时间或道具。 */
function beginResume(): void {
  cancelResume();
  if (portrait.matches || document.hidden) { showPause(); return; }
  const target = element('#resume-countdown'); const number = element('#resume-number');
  target.hidden = false; number.textContent = '3'; canvas.focus({ preventScroll: true });
  const deadline = performance.now() + 3000;
  /** 使用真实时钟更新倒计时，避免定时器调度延迟造成累计误差。 */
  const step = (): void => {
    if (portrait.matches || document.hidden || game.session.phase !== 'paused') { cancelResume(); return; }
    const remaining = Math.ceil((deadline - performance.now()) / 1000);
    if (remaining <= 0) { cancelResume(); game.resume(); return; }
    number.textContent = String(remaining); resumeTimer = window.setTimeout(step, 100);
  };
  resumeTimer = window.setTimeout(step, 100);
}

/** 准备阶段失焦也返回暂停面板，防止用户切换应用后后台自行恢复。 */
function interruptResume(): void { if (resumeTimer) { cancelResume(); showPause(); } }

/** 统一浮层标题与关闭按钮。 */
function dialogHeader(title: string): string {
  return `<div class="dialog-header"><h2 id="dialog-title">${title}</h2><button class="icon-button" data-close aria-label="关闭">${icon('close')}</button></div>`;
}

/** 显示暂停界面，继续、重来与返回均有明确行为。 */
function showPause(): void {
  cancelResume();
  openDialog('pause', `${dialogHeader('歇一歇，刀还在。')}<p class="dialog-description">水果和时间都会等你。</p><div class="pause-score"><strong>${game.session.score}</strong><span>当前得分</span></div><button class="primary-action" id="resume">${icon('play')}继续游戏</button><div class="action-row"><button class="secondary-action" id="restart">${icon('retry')}重新开始</button><button class="secondary-action" id="return">${icon('home')}返回道场</button></div>`);
  element('#resume').addEventListener('click', closeDialog); element('#restart').addEventListener('click', startGame);
  element('#return').addEventListener('click', backToMenu);
}

/** 保存已完成单局并呈现真实成绩，未完成的游戏不写入局数。 */
async function showResult(result: GameResult): Promise<void> {
  const completedRound = roundRevision;
  let isBest = false;
  let unlocked: Achievement[] = [];
  await persist((latest: SaveData): void => {
    const before = new Set(achievements(latest).filter((item): boolean => item.value >= item.target).map((item): string => item.id));
    const record = latest.records[result.mode]; isBest = result.score > record.score;
    record.score = Math.max(record.score, result.score); record.combo = Math.max(record.combo, result.combo); record.rounds++;
    latest.totalFruit += result.sliced;
    unlocked = achievements(latest).filter((item): boolean => item.value >= item.target && !before.has(item.id));
  });
  if (completedRound !== roundRevision) return;
  const record = save.records[result.mode];
  openDialog('result', `${dialogHeader(isBest ? '新纪录，漂亮！' : '今日这一刀。')}<p class="dialog-description">${result.reason}</p><div class="result-score"><strong>${result.score}</strong><span>${MODES[result.mode].name} · 本局得分</span></div><div class="result-stats"><div><strong>${result.sliced}</strong><span>切开水果</span></div><div><strong>${result.combo}</strong><span>最高连斩</span></div><div><strong>${record.score}</strong><span>历史最佳</span></div></div><button class="primary-action" id="again">${icon('retry')}再来一局</button><button class="plain-action" id="return">返回道场</button>`);
  element('#again').addEventListener('click', startGame); element('#return').addEventListener('click', backToMenu);
  const note = document.createElement('p'); note.className = 'result-unlocks';
  note.textContent = unlocked.length ? `成就达成 · ${unlocked.map((item): string => item.name).join(' · ')}` : `本局用时 ${Math.floor(result.elapsed)} 秒 · 每一刀都在进步`;
  element('.result-stats').before(note);
}

/** 展示可持久化的美术版本、音效、粒子与振动设置。 */
function showSettings(): void {
  if (game.session.phase === 'playing') game.pause();
  openDialog('settings', `${dialogHeader('你的道场，你做主')}<p class="dialog-description">按喜欢的方式，享受每一刀。</p>${artOptions()}<div class="settings-list">${settingRow('sound', '游戏音效', '切果与连斩的清脆回响')}${settingRow('particles', '果汁特效', '飞溅粒子；关闭可减轻设备负担')}${settingRow('vibration', '触感反馈', '在支持振动的设备上轻轻回应')}</div><p class="storage-note">设置与战绩仅保存在当前浏览器。</p>`);
  document.querySelectorAll<HTMLInputElement>('input[name="art-style"]').forEach((input: HTMLInputElement): void => {
    input.addEventListener('change', (): void => {
      const style: ArtStyle = input.value === 'advanced' ? 'advanced' : 'basic';
      void persist((latest: SaveData): void => { latest.settings.art = style; });
    });
  });
  for (const key of ['sound', 'particles', 'vibration'] as const) {
    element<HTMLInputElement>(`#setting-${key}`).addEventListener('change', (event: Event): void => {
      const enabled = (event.target as HTMLInputElement).checked; save.settings[key] = enabled; updateSound();
      void persist((latest: SaveData): void => { latest.settings[key] = enabled; });
    });
  }
}

/** 使用原生单选组区分两个美术版本，并保留当前选中项。 */
function artOptions(): string {
  const advanced = save.settings.art === 'advanced';
  return `<fieldset class="art-settings"><legend>美术版本</legend><div class="art-options"><label class="art-option"><input type="radio" name="art-style" value="basic" ${advanced ? '' : 'checked'}><span><strong>基础版</strong><small>经典木板 · 轻量绘制</small></span></label><label class="art-option"><input type="radio" name="art-style" value="advanced" ${advanced ? 'checked' : ''}><span><strong>高级版</strong><small>细腻鲜果 · 月下竹林</small></span></label></div><p id="art-status" class="art-status" role="status">${artStatus}</p></fieldset>`;
}

/** 同步美术与加载反馈，快速切换时忽略旧请求，失败后恢复基础版并允许重试。 */
async function syncArt(): Promise<void> {
  const style = save.settings.art;
  if (requestedArt === style) return;
  requestedArt = style; const request = ++artRequest;
  artStatus = style === 'advanced' ? '正在加载高级美术，当前画面可继续使用…' : '已使用基础版美术。';
  updateArtStatus();
  const ready = await game.setArtStyle(style);
  if (request !== artRequest) return;
  if (ready) {
    app.dataset.art = style;
    artStatus = style === 'advanced' ? '已使用高级版美术。' : '已使用基础版美术。';
  } else {
    requestedArt = 'basic'; save.settings.art = 'basic'; await game.setArtStyle('basic');
    app.dataset.art = 'basic'; artStatus = '高级美术加载失败，已保留基础版。可再次选择高级版重试。';
    toast(artStatus);
    void persist((latest: SaveData): void => { latest.settings.art = 'basic'; });
  }
  paintModeFruit(); updateArtStatus();
}

/** 更新仍然打开的设置反馈，不重建浮层或打断键盘焦点。 */
function updateArtStatus(): void {
  const status = document.querySelector<HTMLParagraphElement>('#art-status');
  if (status) status.textContent = artStatus;
  document.querySelectorAll<HTMLInputElement>('input[name="art-style"]').forEach((input: HTMLInputElement): void => {
    input.checked = input.value === requestedArt;
  });
}

/** 使用原生复选框呈现设置开关，确保键盘可达。 */
function settingRow(key: 'sound' | 'particles' | 'vibration', title: string, description: string): string {
  return `<label class="setting-row"><span><strong>${title}</strong><small>${description}</small></span><input type="checkbox" id="setting-${key}" ${save.settings[key] ? 'checked' : ''}><span class="switch" aria-hidden="true"></span></label>`;
}

/** 展示三种模式的真实本地纪录和空状态。 */
async function showRecords(): Promise<void> {
  const request = ++viewRevision;
  await persist((): void => {});
  if (request !== viewRevision) return;
  const played = Object.values(save.records).some((record): boolean => record.rounds > 0);
  openDialog('records', `${dialogHeader('每一刀，都算数')}<p class="dialog-description">${played ? `你已切开 ${save.totalFruit} 枚水果。继续创造自己的纪录。` : '还没有战绩。第一份纪录，等你出鞘。'}</p><table class="record-table"><thead><tr><th>模式</th><th>最高分</th><th>最高连斩</th><th>局数</th></tr></thead><tbody>${(Object.keys(MODES) as Mode[]).map((mode: Mode): string => `<tr><th>${MODES[mode].name}</th><td>${save.records[mode].score}</td><td>${save.records[mode].combo}</td><td>${save.records[mode].rounds}</td></tr>`).join('')}</tbody></table><p class="storage-note">战绩仅保存在这台设备的当前浏览器中。</p>`);
}

/** 读取最新战绩并展示成就进度，异步结果不得覆盖用户后来打开的界面。 */
async function showAchievements(): Promise<void> {
  const request = ++viewRevision;
  await persist((): void => {});
  if (request !== viewRevision) return;
  const items = achievements(save); const completed = items.filter((item): boolean => item.value >= item.target).length;
  openDialog('achievements', `${dialogHeader('每一刀，皆是修行')}<p class="dialog-description">已达成 ${completed} / ${items.length} 项成就 · 完成对局后记录进度</p><div class="achievement-list">${items.map(achievementRow).join('')}</div>`);
}

/** 输出具有原生进度语义的成就行，解锁状态不只依赖颜色。 */
function achievementRow(item: Achievement): string {
  const complete = item.value >= item.target; const value = Math.min(item.value, item.target);
  return `<div class="achievement-row ${complete ? 'is-complete' : ''}"><span class="achievement-icon">${icon(complete ? 'check' : 'trophy')}</span><div><strong>${item.name}</strong><small>${item.description}</small><progress max="${item.target}" value="${value}" aria-label="${item.name}进度"></progress></div><span>${complete ? '已达成' : `${value} / ${item.target}`}</span></div>`;
}

/** 说明真实计分与各模式的结束条件。 */
function showHelp(): void {
  openDialog('help', `${dialogHeader('出鞘前，记住三件事')}<div class="help-list"><div>${icon('blade')}<p><strong>划过鲜果，十分到手</strong><span>电脑按住鼠标左键划动；手机和平板直接滑动，也支持多指操作。</span></p></div><div>${icon('trophy')}<p><strong>一刀三果，连斩加分</strong><span>短时间内连续切中至少 3 枚，每枚额外加 5 分。水果切开后不能重复得分。</span></p></div><div>${icon('leaf')}<p><strong>选择你的节奏</strong><span>经典：漏果三次或碰炸弹结束。街机：60 秒，炸弹扣 10 分。禅意：90 秒，无炸弹，不罚漏果。</span></p></div></div><p class="storage-note">游戏中可按 Esc 或空格暂停。切换应用时自动暂停。</p>`);
  const powers = document.createElement('div'); powers.className = 'power-guide';
  powers.innerHTML = `<h3>街机特殊果 · 切开即生效</h3>${(Object.keys(POWER_UPS) as PowerUp[]).map((power): string => `<p class="power-${power}"><b>${POWER_UPS[power].name}</b><span>${POWER_UPS[power].description}</span></p>`).join('')}<small>道具可同时生效，同类再次命中刷新时长。缓速不延长本局计时；狂热不会移除已经飞出的炸弹。</small>`;
  element('.help-list').after(powers);
}

/** 优先调用浏览器安装提示，否则给出平台对应操作说明。 */
async function installGame(): Promise<void> {
  if (installPrompt) {
    await installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; return;
  }
  openDialog('install', `${dialogHeader('把道场，装进口袋')}<p class="dialog-description">安装后可从桌面或主屏幕直接打开。</p><div class="install-instructions"><p><strong>iPhone / iPad</strong><span>在 Safari 打开游戏，点“分享” → “添加到主屏幕”。</span></p><p><strong>Android / Windows / Mac</strong><span>使用 Chrome 或 Edge，打开浏览器菜单，选择“安装”或“将网页安装为应用”。Mac Safari 可选择“文件” → “添加到程序坞”。</span></p></div><p class="storage-note">首次加载完成并提示“离线就绪”后可断网游玩。安装需要 HTTPS 或本机 localhost 环境。</p>`);
}

/** 竖屏时阻止开局并冻结已有对局，横屏后由玩家主动继续。 */
function syncOrientation(): void {
  const gate = element<HTMLDialogElement>('#orientation-gate');
  if (portrait.matches) {
    interruptResume();
    if (game.session.phase === 'playing') { game.pause(); showPause(); }
    if (!gate.open) gate.showModal();
  } else if (gate.open) gate.close();
}

/** 复用游戏水果缓存绘制模式入口，避免额外素材下载与重复美术实现。 */
function paintModeFruit(): void {
  document.querySelectorAll<HTMLCanvasElement>('[data-fruit]').forEach((target: HTMLCanvasElement): void => {
    const ctx = target.getContext('2d')!; ctx.clearRect(0, 0, 256, 256);
    ctx.drawImage(fruitSprite(target.dataset.fruit as FruitKind, true, requestedArt), 0, 0, 256, 256);
  });
}

/** 请求全屏并在支持的平台锁定横向；不支持锁定时保留手动旋转入口。 */
async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement && !portrait.matches) { await document.exitFullscreen(); return; }
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    const orientation = screen.orientation as ScreenOrientation & { lock?: (value: string) => Promise<void> };
    if (orientation?.lock) {
      try { await orientation.lock('landscape'); }
      catch (error: unknown) { console.info('[orientation] Landscape lock unavailable; rotate the device manually.', error); }
    } else if (!document.fullscreenElement) toast('请横持设备；此浏览器可通过添加到主屏幕获得更完整的游戏空间。');
  } catch (error: unknown) { console.warn('[fullscreen] Fullscreen request failed.', error); toast('无法进入全屏，请横持设备或使用浏览器的全屏功能。'); }
}

/** 同步音效按钮、可访问状态与游戏音频配置。 */
function updateSound(): void {
  const button = element<HTMLButtonElement>('#sound'); game.audio.enabled = save.settings.sound;
  button.innerHTML = icon(save.settings.sound ? 'sound' : 'muted'); button.setAttribute('aria-label', save.settings.sound ? '关闭音效' : '开启音效');
  button.setAttribute('aria-pressed', String(save.settings.sound));
}

/** 更新选中模式的菜单最佳纪录。 */
function updateBest(): void {
  const record = save.records[selectedMode]; element('#best-preview').textContent = record.rounds ? `${record.score} 分` : '未留纪录';
  for (const mode of Object.keys(MODES) as Mode[]) {
    const entry = save.records[mode]; element(`#record-${mode}`).textContent = entry.rounds ? `最佳 ${entry.score} 分` : '等待你的第一刀';
  }
  const completed = achievements(save).filter((item): boolean => item.value >= item.target).length;
  element('#achievement-count').textContent = `${completed} / 6`;
  element('#mode-features').innerHTML = selectedMode === 'arcade'
    ? (Object.keys(POWER_UPS) as PowerUp[]).map((power): string => `<span class="power-${power}"><b>${POWER_UPS[power].mark}</b>${POWER_UPS[power].name}特殊果</span>`).join('')
    : selectedMode === 'classic' ? '<span>3 次漏果机会</span><span>避开炸弹</span><span>挑战最高分</span>'
      : '<span>没有炸弹</span><span>不罚漏果</span><span>放松 90 秒</span>';
}

/** 存储失败时提示当前会话仍可继续游玩。 */
async function persist(change: (latest: SaveData) => void): Promise<void> {
  pendingSaves++; app.setAttribute('aria-busy', 'true');
  try {
    if (!await updateSave(save, change)) toast('当前浏览器无法保存记录，本次仍可正常游玩。');
    updateSound(); updateBest(); void syncArt();
  } finally { pendingSaves--; app.setAttribute('aria-busy', String(pendingSaves > 0)); }
}

/** 显示短暂且可被读屏读取的反馈。 */
function toast(message: string): void {
  window.clearTimeout(toastTimer); const target = element('#toast'); target.textContent = message; target.hidden = false;
  toastTimer = window.setTimeout((): void => { target.hidden = true; }, 4000);
}

registerSW({
  /** 保留当前对局，避免自动更新刷新页面导致未结算成绩丢失。 */
  onNeedReload(): void { toast('新版本已就绪，重新打开游戏后生效。'); },
  onOfflineReady(): void { element('#offline-status').textContent = '离线就绪 · 放心畅玩'; },
  onRegisterError(error: unknown): void { console.warn('[offline] Offline registration failed.', error); },
});
if (import.meta.hot) import.meta.hot.dispose((): void => { cancelResume(); game.destroy(); portrait.removeEventListener('change', syncOrientation); window.removeEventListener('blur', interruptResume); });
