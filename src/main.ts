// 组装中文游戏界面、设置与结算流程，保持 DOM 界面和 Canvas 游戏引擎解耦。
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { GameEngine } from './game/engine';
import { MODES, POWER_UPS, type Mode, type PowerUp } from './game/rules';
import { achievements, type Achievement } from './game/achievements';
import { BLADES, bladeProgress, drawBladeSegment, type BladeId } from './game/blades';
import { mountArmory, paintBladePreview } from './armory';
import type { Session, GameResult } from './game/session';
import { defaultSave, previewSave, hasPendingLegacy, updateSave, type ArtStyle, type SaveData } from './storage';
import { icon } from './icons';
import { fruitSprite } from './game/art';
import type { FruitKind } from './game/rules';
import { CHAPTERS, LEVELS, findLevel, levelGoal, levelUnlocked, recommendedLevel, type Level } from './game/levels';

// 章节地标与地名共用同一个按钮，整块区域均可选取。
function landmark(index: number): string {
  const paths = [
    'M9 35V6m8 29L20 2M4 22h10m0-9h10M9 12Q2 11 1 4Q9 6 9 12M19 19Q25 7 36 11Q30 17 19 19M19 20Q32 19 34 29Q24 26 19 20',
    'M1 21L12 6L20 15L28 4L39 21M3 25Q11 21 19 25T36 25M7 31Q13 28 21 31T33 31',
    'M24 3A14 14 0 1 0 35 24A15 15 0 0 1 24 3ZM6 33H36',
  ];
  return `<svg aria-hidden="true" viewBox="0 0 40 40"><path d="${paths[index]}" stroke="currentColor" stroke-width="2" fill="none"/></svg>`;
}

const save = defaultSave();
let selectedMode: Mode = 'classic';
let selectedLevel: Level = LEVELS[0];
let selectedChapter = 0;
let activeLevel: Level | undefined;
let menuView: 'journey' | 'free' = 'journey';
let readyTimer = 0;
let lastFocus: HTMLElement | null = null;
let modalKind = '';
let returnFromTrial: (() => void) | undefined;
let viewRevision = 0;
let roundRevision = 0;
let roundBest = 0;
let recordAnnounced = false;
let lastObjectives = '';
// 只标记最近一局的新印章，不额外写入存档。
let newSeals: string[] = [];
let toastTimer = 0;
let resumeTimer = 0;
let pendingSaves = 0;
let storageWarning = '';
let requestedArt: ArtStyle = 'basic';
let artRequest = 0;
let artStatus = '切换后立即生效，不影响玩法与战绩。';
let installPrompt: InstallPrompt | null = null;
let installing = false;
interface InstallPrompt extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
const portrait = matchMedia('(orientation: portrait)');
const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <main class="dojo" aria-label="果切道场游戏">
    <canvas id="game" aria-label="水果切割区域，按住鼠标左键拖动或手指滑动切水果" tabindex="-1"></canvas>
    <header class="topbar">
      <a class="brand" href="#" aria-label="果切道场首页"><span class="brand-mark">${icon('blade')}</span><span>果切道场<small>FRUIT DOJO</small></span></a>
      <nav class="play-navigation" aria-label="游玩方式"><button id="nav-journey" aria-pressed="true">修行之路</button><button id="nav-free" aria-pressed="false">自由切果</button></nav>
      <div class="top-actions">
        <span class="local-badge"><i></i><span id="offline-status">单机 · 随时开局</span></span>
        <button class="icon-button" id="sound" aria-label="关闭音效" title="音效">${icon('sound')}</button>
        <button class="icon-button" id="settings" aria-label="游戏设置" title="游戏设置">${icon('settings')}</button>
        <button class="icon-button fullscreen-button" id="fullscreen" aria-label="全屏游戏" title="全屏游戏">${icon('expand')}</button>
      </div>
    </header>
    <section id="menu" class="menu" aria-label="游戏主菜单">
      <div class="title-group">
        <p class="title-eyebrow">一招一式，皆是修行</p>
        <div class="title-line"><h1 aria-label="果切道场"><span>果切</span><span>道场<i class="title-seal" aria-hidden="true">修行</i></span></h1></div>
        <p class="tagline">让每一刀，都有新的风景。</p>
        <div class="journey-summary"><span>修行进度</span><strong id="journey-progress">0 / 12</strong><span class="summary-stars" id="journey-stars">0 / 36 星</span></div>
        <button class="equipment-button" id="armory" aria-label="刀刃收藏"><canvas id="equipped-trail" width="160" height="64" aria-hidden="true"></canvas><span><small>刀刃收藏</small><strong id="equipped-name">竹影</strong></span>${icon('arrow')}</button>
      </div>
      <section id="journey-panel" class="journey-panel" aria-label="修行关卡">
        <div class="chapter-navigation" aria-label="选择修行章节">
          <svg aria-hidden="true" class="ridge" viewBox="0 0 560 60" preserveAspectRatio="none">
            <path fill="currentColor" opacity=".23" d="M20 50L125 27 145 34 177 7 201 26 217 21 250 38 363 21 380 30 414 6 432 23 457 17 539 50Z"/>
            <path fill="none" stroke="#efd092" stroke-width="2" stroke-dasharray="4 4" d="M60 25Q120 12 156 36T277 28T414 33T510 22"/>
          </svg>
          ${CHAPTERS.map((chapter, index): string => `<button data-chapter="${index}" aria-pressed="${index === 0}">${landmark(index)}<span>${chapter.short}</span><small>${index === 0 ? '初试刀锋' : index === 1 ? '借势连斩' : '融会贯通'}</small></button>`).join('')}</div>
        <div class="chapter-heading"><div><p id="chapter-subtitle">${CHAPTERS[0].subtitle}</p><h2 id="chapter-title">${CHAPTERS[0].name}</h2></div><span id="chapter-progress">0 / 4 通关</span></div>
        <div id="level-map" class="level-map" role="group" aria-label="本章关卡"></div>
        <div id="level-detail" class="level-detail"></div>
      </section>
      <div id="free-panel" class="menu-controls" hidden>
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
      <div class="score-block"><span id="score-label">本局得分</span><strong id="score">0</strong><small id="high-score">最佳 0</small><div class="record-chase"><span id="record-target"></span><progress id="record-progress" value="0" aria-label="追赶历史纪录的进度"></progress></div></div>
      <div id="level-hud" class="level-hud" hidden><span id="level-hud-name"></span><div id="level-objectives"></div><small id="wave-status"></small></div>
      <span id="record-announcement" class="visually-hidden" role="status"></span>
      <div class="round-center"><span id="round-mode">经典模式</span><div id="round-limit"></div></div>
      <button id="pause" class="icon-button pause-button" aria-label="暂停游戏">${icon('pause')}</button>
      <div id="game-tip" class="game-tip">划过水果，开始你的刀锋练习</div>
      <span class="pause-hint">ESC / 空格 暂停</span>
      <progress id="time-progress" class="time-progress" aria-label="本局剩余时间" max="60" value="60" hidden></progress>
      <div id="power-status" class="power-status" aria-label="生效中的道具"></div>
    </section>
    <div id="level-ready" class="level-ready" role="status" hidden>
      <button type="button" id="ready-skip" class="text-button" hidden>立即出刀${icon('play')}</button>
      <div id="first-cut">
        <canvas id="cut-example" width="560" height="260" aria-hidden="true"></canvas>
        <span class="desktop-hint">按住鼠标左键，划过水果</span><span class="touch-hint">用手指划过水果</span>
      </div>
      <div class="ready-brief">
        <small id="ready-chapter"></small><h2 id="ready-name"></h2><p id="ready-goal"></p>
        <strong id="ready-number">3</strong><span id="ready-tip"></span>
      </div>
    </div>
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
const startup = document.createElement('div');
startup.id = 'startup'; startup.setAttribute('role', 'status');
startup.innerHTML = '<strong>果切道场</strong>正在读取本机存档…';
app.before(startup);
// 浏览器可能在存档读取期间发出一次性安装事件，先接收再等待用户点击。
window.addEventListener('beforeinstallprompt', (event: Event): void => { event.preventDefault(); installPrompt = event as InstallPrompt; });
window.addEventListener('appinstalled', (): void => { installPrompt = null; toast('已安装，随时可以开局。'); });
// 启动时通过事务读取新存档或迁移旧版 localStorage，完成后才开放操作。
void persist((): void => {}).finally((): void => {
  selectedLevel = recommendedLevel(save.journey); selectedChapter = selectedLevel.chapter;
  renderJourney(); bindEvents(); app.inert = false; startup.remove();
});

/** 安全获取本模块已创建的必需元素。 */
function element<T extends HTMLElement = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector); if (!found) throw new Error(`Missing UI element: ${selector}`); return found;
}

/** 创建带原生单选语义的模式入口，支持键盘方向键切换。 */
function modeOption(mode: Mode, fruit: FruitKind, detail: string): string {
  return `<label class="mode-option" data-mode="${mode}"><input type="radio" name="mode" value="${mode}" ${mode === 'classic' ? 'checked' : ''}><span class="mode-content"><span class="mode-fruit"><canvas data-fruit="${fruit}" width="256" height="256" aria-hidden="true"></canvas><span class="mode-check" aria-hidden="true">${icon('check')}</span></span><span><strong>${MODES[mode].name}</strong><small>${detail}</small><span class="mode-record" id="record-${mode}">等待你的第一刀</span></span></span></label>`;
}

/** 在修行与自由模式之间切换，保留双方的关卡及模式选择。 */
function switchMenu(view: 'journey' | 'free'): void {
  if (view !== menuView) viewRevision++;
  menuView = view;
  element('#journey-panel').hidden = view !== 'journey'; element('#free-panel').hidden = view !== 'free';
  element('#nav-journey').setAttribute('aria-pressed', String(view === 'journey'));
  element('#nav-free').setAttribute('aria-pressed', String(view === 'free'));
  game.audio.unlock(); game.audio.tick();
  if (view === 'journey') renderJourney();
  else updateBestPreview();
}

/** 绘制所选章节的四个关卡和真实星级，锁定关卡仍可查看具体目标。 */
function renderJourney(): void {
  const focused = document.activeElement as HTMLElement | null;
  const focusedLevel = focused?.dataset.level;
  const focusedAction = focused?.closest('#level-detail') ? focused.id : undefined;
  const chapter = CHAPTERS[selectedChapter];
  element('#menu').dataset.land = String(selectedChapter);
  element('#chapter-title').textContent = chapter.name; element('#chapter-subtitle').textContent = chapter.subtitle;
  const levels = LEVELS.filter((level: Level): boolean => level.chapter === selectedChapter);
  element('#chapter-progress').textContent = `${levels.filter((level: Level): boolean => (save.journey[level.id]?.stars ?? 0) > 0).length} / 4 通关`;
  document.querySelectorAll<HTMLButtonElement>('button[data-chapter]').forEach((button: HTMLButtonElement): void => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.chapter) === selectedChapter));
  });
  element('#journey-panel').style.setProperty('--chapter-accent', chapter.color);
  element('#level-map').innerHTML = levels.map((level: Level, index: number): string => {
    const unlocked = levelUnlocked(level, save.journey); const stars = save.journey[level.id]?.stars ?? 0;
    return `
      <button class="level-node ${unlocked ? 'is-open' : 'is-locked'}" data-level="${level.id}"
        aria-pressed="${selectedLevel.id === level.id}"
        aria-label="第 ${selectedChapter * 4 + index + 1} 关 ${level.name}，${unlocked ? `${stars} 星` : '待解锁'}">
        ${index < levels.length - 1 ? `<svg aria-hidden="true" class="route-link${stars ? ' cleared' : ''}" viewBox="0 0 100 10" preserveAspectRatio="none">
          <path d="M0 0 C45 0 55 10 100 10" vector-effect="non-scaling-stroke"/>
        </svg>` : ''}
        <span class="node-orbit"><span class="node-number">${unlocked ? String(selectedChapter * 4 + index + 1).padStart(2, '0') : icon('lock')}</span></span>
        <strong>${level.name}</strong>
        <span class="node-stars" aria-hidden="true">${[1, 2, 3].map((star: number): string => `<i class="${star <= stars ? 'earned' : ''}">${icon('star')}</i>`).join('')}</span>
      </button>`;
  }).join('');
  document.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((button: HTMLButtonElement): void => {
    button.addEventListener('click', (): void => {
      viewRevision++;
      selectedLevel = findLevel(button.dataset.level)!;
      document.querySelectorAll('[data-level]').forEach((node: Element): void => node.setAttribute('aria-pressed', String((node as HTMLElement).dataset.level === selectedLevel.id)));
      renderLevelDetail(); game.audio.unlock(); game.audio.tick();
    });
  });
  renderLevelDetail();
  // 存档同步可能在键盘操作途中替换路线节点，仅恢复本次重建前仍在组内的焦点。
  if (focusedLevel) document.querySelector<HTMLButtonElement>(`[data-level="${focusedLevel}"]`)?.focus({ preventScroll: true });
  else if (focusedAction) document.getElementById(focusedAction)?.focus({ preventScroll: true });
}

/** 在开局前完整展示本关目标、风险、星级和历史最佳。 */
function renderLevelDetail(): void {
  const level = selectedLevel; const unlocked = levelUnlocked(level, save.journey); const record = save.journey[level.id];
  updateBestPreview();
  const previous = LEVELS[LEVELS.indexOf(level) - 1];
  element('#level-detail').innerHTML = `
    <div class="level-brief">
      <div class="level-kicker">
        <span>第 ${String(LEVELS.indexOf(level) + 1).padStart(2, '0')} 关</span>
        <span>${icon('clock')}${level.seconds} 秒${level.bombs ? ' · 触雷 3 次结束' : ' · 无炸弹'}</span>
      </div>
      <h3>${level.name}<small>${level.lesson}</small></h3>
      <p class="level-goal">${levelGoal(level)}</p>
      <p class="level-hint">${unlocked ? level.hint : `通过「${previous.name}」后开放。本关目标和规则可提前查看。`}</p>
      <div class="star-requirements">
        <span>一星 · 完成目标</span><span>二星 · ${level.stars[0]} 分</span><span>三星 · ${level.stars[1]} 分且无触雷</span>
      </div>
    </div>
    <div class="level-launch">
      <span>${record?.attempts ? `本关最佳 ${record.score} 分 · ${record.stars} 星` : '从这一刀，开始新的修行'}</span>
      <button id="start-level" class="start-button" ${unlocked ? '' : 'disabled'}>
        ${icon(unlocked ? 'blade' : 'lock')}<span>${unlocked ? record?.stars ? '再战此关' : '开始修行' : `先过「${previous.name}」`}</span>${icon('arrow')}
      </button>
      <button id="level-info" class="level-info icon-button" aria-label="关卡详情">${icon('help')}</button>
    </div>`;
  element('#level-info').addEventListener('click', (): void => {
    openDialog('level-info', `
      ${dialogHeader(level.name)}
      <p class="dialog-description">${level.seconds} 秒 · ${level.bombs ? '触雷 3 次结束' : '无炸弹'} · 漏果不结束${unlocked ? '' : ` · 需先通过「${previous.name}」`}</p>
      <p class="level-goal">${levelGoal(level)}</p>
      ${level.powers.length ? `<p class="level-powers">彩环特殊果 · ${level.powers.map(power => POWER_UPS[power].name).join('、')}</p>` : ''}
      <p class="dialog-description">${level.hint}</p>
      <div class="star-requirements">
        <span>一星 · 完成目标</span><span>二星 · ${level.stars[0]} 分</span><span>三星 · ${level.stars[1]} 分且无触雷</span>
      </div>`);
  });
  element('#start-level').addEventListener('click', (): void => {
    if (!levelUnlocked(selectedLevel, save.journey)) return;
    activeLevel = selectedLevel; startGame();
  });
}

/** 保留未变化的文字节点，避免每次 HUD 采样都触发重新排版。 */
function hudText(target: HTMLElement, value: string): void {
  if (target.textContent !== value) target.textContent = value;
}

/** 基础目标达成后才提示追星，最终星级仍以计时结束时的结算为准。 */
function scoreLabel(session: Session): string {
  const level = session.level;
  if (!level || session.sliced < level.fruit || session.bestCombo < level.combo || session.bombHits >= 3) return '本局得分';
  if (session.score < level.stars[0]) return `二星差 ${level.stars[0] - session.score} 分`;
  if (session.bombHits) return '触雷 · 最高二星';
  if (session.score < level.stars[1]) return `三星差 ${level.stars[1] - session.score} 分`;
  return level.bombs ? '守住三星' : '三星达标';
}

/** 显示关卡目标的即时进度和触雷次数，完成后仍保留可读的目标。 */
function updateLevelHud(session: Session): void {
  const level = session.level;
  element('#level-hud').toggleAttribute('hidden', !level);
  app.classList.toggle('is-journey', Boolean(level));
  if (!level) return;
  hudText(element('#level-hud-name'), `${CHAPTERS[level.chapter].short} · ${level.name}`);
  const objectives = `<span class="${session.sliced >= level.fruit ? 'goal-met' : ''}">水果 <b>${Math.min(session.sliced, level.fruit)} / ${level.fruit}</b>${session.sliced >= level.fruit ? icon('check') : ''}</span>${level.combo ? `<span class="${session.bestCombo >= level.combo ? 'goal-met' : ''}">连斩 <b>${Math.min(session.bestCombo, level.combo)} / ${level.combo}</b>${session.bestCombo >= level.combo ? icon('check') : ''}</span>` : ''}${level.bombs ? `<span class="bomb-counter">触雷 <b>${session.bombHits} / 3</b></span>` : ''}`;
  // SVG 自闭合标签序列化后会改变形式，直接比较上次写入的模板。
  if (lastObjectives !== objectives) {
    element('#level-objectives').innerHTML = objectives;
    lastObjectives = objectives;
  }
  hudText(element('#wave-status'), game.waveStatus);
}

/** 清理开局准备，所有导航和中断路径均可安全调用。 */
function cancelLevelReady(): void {
  window.clearTimeout(readyTimer); readyTimer = 0; element('#level-ready').hidden = true;
}

/** 关卡开场先展示目标并冻结计时，三秒后才接受切割输入。 */
function beginLevelReady(level: Level): void {
  game.pause();
  element('#ready-skip').hidden = !save.journey[level.id]?.attempts;
  const first = level === LEVELS[0];
  element('#first-cut').hidden = !first;
  if (first) {
    const blade = BLADES.find(item => item.id === save.settings.blade) ?? BLADES[0];
    paintBladePreview(element<HTMLCanvasElement>('#cut-example'), blade, save.settings.art, true);
  }
  element('#ready-tip').textContent = first ? '准备出刀' : level.hint;
  element('#ready-chapter').textContent = CHAPTERS[level.chapter].name;
  element('#ready-name').textContent = level.name; element('#ready-goal').textContent = levelGoal(level);
  element('#ready-number').textContent = '3'; element('#level-ready').hidden = false;
  const deadline = performance.now() + 3000;
  /** 使用真实时钟倒数，应用失焦时由中断处理返回暂停界面。 */
  const step = (): void => {
    const remaining = Math.ceil((deadline - performance.now()) / 1000);
    if (remaining <= 0) { finishLevelReady(); return; }
    element('#ready-number').textContent = String(remaining); readyTimer = window.setTimeout(step, 100);
  };
  readyTimer = window.setTimeout(step, 100);
}

/** 自动倒数和主动跳过共用同一出口，暂停或切后台后不接受迟到点击。 */
function finishLevelReady(): void {
  if (!readyTimer || game.session.phase !== 'paused') return;
  if (portrait.matches || document.hidden) { interruptResume(); return; }
  cancelLevelReady();
  canvas.focus({ preventScroll: true });
  game.resume(); game.audio.tick();
}

/** 以实际未达目标解释结果，并给出可执行的下一刀建议。 */
function levelFeedback(level: Level, result: GameResult): string {
  if ((result.bombHits ?? 0) >= 3) return '先看底部炸弹预警，用短刀处理附近水果，留出收刀空间。';
  if (result.sliced < level.fruit) return `还差 ${level.fruit - result.sliced} 枚水果。${level.hint}`;
  if (result.combo < level.combo) return `最高 ${result.combo} 连斩，目标 ${level.combo} 连斩。看准果阵高低，顺着相邻水果一刀划过。`;
  if (result.stars === 3) return level.bombs ? '目标、分数与避弹都已达成。这一刀，干净漂亮。' : '目标达成，分数也够三星。这一刀，干净漂亮。';
  if (result.score < level.stars[0]) return `本关已通过。再得 ${level.stars[0] - result.score} 分可获二星。`;
  if (result.score >= level.stars[1]) return '分数已达三星线，本局因触雷获得二星。重试时留意预警，提前收刀。';
  return `本局二星。再得 ${level.stars[1] - result.score} 分${level.bombs ? '并全程避弹' : ''}可获三星。`;
}

/** 结算展示本局星级与保存状态，通关后可直接进入下一关。 */
function showLevelResult(result: GameResult, unlocked: Achievement[], newBlades: string[], saved: boolean): void {
  const level = findLevel(result.levelId)!; const stars = result.stars ?? 0;
  const next = LEVELS[LEVELS.indexOf(level) + 1];
  const nextAvailable = stars > 0 && next && levelUnlocked(next, save.journey);
  const graduated = stars > 0 && !next && LEVELS.every((item: Level): boolean => (save.journey[item.id]?.stars ?? 0) > 0);
  const title = stars ? graduated ? '十二关，出师。' : '这一程，过关。' : '再试一次，找准节奏。';
  const rewards = [
    unlocked.length ? `<span>${icon('trophy')}成就达成 · ${unlocked.map((item): string => item.name).join('、')}</span>` : '',
    newBlades.length ? `<button class="trial-reward">${icon('blade')}新刀刃解锁 · ${newBlades.join('、')} · 试刀 ${icon('arrow')}</button>` : '',
  ].join('');
  const fullStars = graduated && LEVELS.every((item): boolean => save.journey[item.id]?.stars === 3);
  const reward = rewards || (fullStars ? '全部关卡已通过，36 颗星已集齐！'
    : graduated ? '全部关卡已通过，可以重玩收集更多星星。' : '每一次出刀，都算练习。');
  openDialog('level-result', `
    ${dialogHeader(title)}
    <p class="dialog-description">${level.name} · ${result.reason}${saved ? '' : ' · 保存失败，进度暂存于当前会话'}</p>
    <div class="level-result-body">
      <div class="level-result-score">
        <div class="result-stars" aria-label="本局 ${stars} 星">
          ${[1, 2, 3].map((star: number): string => `<span class="${star <= stars ? 'earned' : ''}">${icon('star')}</span>`).join('')}
        </div>
        <strong>${result.score}<small>分</small></strong>
        <span>本关最佳 ${save.journey[level.id].score} 分 · ${save.journey[level.id].stars} 星</span>
      </div>
      <div class="level-result-review">
        <p>${levelFeedback(level, result)}</p>
        <div class="objective-result">
          <span>切开水果</span><strong>${result.sliced} / ${level.fruit}</strong>
          <span>最高连斩</span><strong>${result.combo}${level.combo ? ` / ${level.combo}` : ''}</strong>
          ${level.bombs ? `<span>触雷次数</span><strong>${result.bombHits} / 3</strong>` : `<span>漏掉水果</span><strong>${result.misses} 枚</strong>`}
        </div>
      </div>
    </div>
    <p class="result-unlocks">${reward}</p>
    <div class="level-result-actions">
      <button class="secondary-action" id="return">${icon('route')}修行路线</button>
      ${nextAvailable ? `<button class="secondary-action" id="retry-level">${icon('retry')}再试此关</button>` : ''}
      <button class="primary-action" id="level-next">${icon(nextAvailable ? 'arrow' : 'retry')}${nextAvailable ? '下一关' : '再试此关'}</button>
    </div>`);
  element('#return').addEventListener('click', backToMenu);
  const trialButton = dialog.querySelector<HTMLButtonElement>('.trial-reward');
  if (trialButton) trialButton.addEventListener('click', (): void => { void showArmory(trialButton, newBlades[0]); });
  document.querySelector('#retry-level')?.addEventListener('click', (): void => {
    selectedLevel = level; selectedChapter = level.chapter; activeLevel = level; startGame();
  });
  element('#level-next').addEventListener('click', (): void => {
    selectedLevel = nextAvailable ? next : level; selectedChapter = selectedLevel.chapter; activeLevel = selectedLevel; startGame();
  });
}

/** 绑定应用级事件，游戏输入由引擎单独处理。 */
function bindEvents(): void {
  paintModeFruit(); syncOrientation();
  portrait.addEventListener('change', syncOrientation);
  element('#orientation-gate').addEventListener('cancel', (event: Event): void => event.preventDefault());
  element('#rotate-fullscreen').addEventListener('click', (): void => { void toggleFullscreen(); });
  element('#start').addEventListener('click', (): void => { activeLevel = undefined; startGame(); });
  element('#nav-journey').addEventListener('click', (): void => switchMenu('journey'));
  element('#nav-free').addEventListener('click', (): void => switchMenu('free'));
  document.querySelectorAll<HTMLButtonElement>('button[data-chapter]').forEach((button: HTMLButtonElement): void => {
    button.addEventListener('click', (): void => { viewRevision++; selectedChapter = Number(button.dataset.chapter); selectedLevel = LEVELS.find((level: Level): boolean => level.chapter === selectedChapter && levelUnlocked(level, save.journey) && !save.journey[level.id]?.stars) ?? LEVELS[selectedChapter * 4]; renderJourney(); });
  });
  element('#ready-skip').addEventListener('click', finishLevelReady);
  element('#pause').addEventListener('click', (): void => { game.pause(); showPause(); });
  element('#settings').addEventListener('click', showSettings);
  element('#records').addEventListener('click', showRecords);
  element('#achievements').addEventListener('click', (): void => { void showAchievements(); });
  element('#armory').addEventListener('click', (): void => { void showArmory(); });
  element('#help').addEventListener('click', showHelp);
  const native = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone;
  element('#install').hidden = Boolean(native?.isNativePlatform?.() || standalone);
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
      viewRevision++;
      selectedMode = input.value as Mode; element('#mode-description').textContent = MODES[selectedMode].description; updateBest();
    });
  });
  dialog.addEventListener('cancel', (event: Event): void => { event.preventDefault(); closeDialog(); });
  dialog.addEventListener('click', (event: MouseEvent): void => {
    if (event.target === dialog && modalKind !== 'result' && modalKind !== 'level-result' && modalKind !== 'pause') closeDialog();
  });
  document.addEventListener('dojo-back', (event: Event): void => {
    if (portrait.matches) return;
    if (dialog.open) closeDialog();
    else if (readyTimer || resumeTimer) interruptResume();
    else if (game.session.phase === 'playing') { game.pause(); showPause(); }
    else if (game.session.phase !== 'over') return;
    event.preventDefault();
  });
  document.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.repeat || (event.code !== 'Space' && event.code !== 'Escape')) return;
    if (event.code === 'Space' && event.target === element('#ready-skip')) return;
    if (readyTimer || resumeTimer) { event.preventDefault(); showPause(); return; }
    if (game.session.phase === 'playing' && !dialog.open) { event.preventDefault(); game.pause(); showPause(); }
    else if (game.session.phase === 'paused' && modalKind === 'pause' && event.code === 'Space' && event.target === dialog) { event.preventDefault(); closeDialog(); }
  });
  window.addEventListener('blur', interruptResume);
  document.addEventListener('visibilitychange', (): void => { if (document.hidden) interruptResume(); });
}

/** 切换主菜单为游戏画布，并将焦点交给游戏区域。 */
function startGame(): void {
  if (portrait.matches) { syncOrientation(); return; }
  cancelResume(); cancelLevelReady();
  viewRevision++; roundRevision++;
  if (dialog.open) dialog.close(); modalKind = '';
  element('#menu').hidden = true; element('#hud').hidden = false; app.classList.add('is-playing');
  roundBest = save.records[selectedMode].score; recordAnnounced = false; element('#record-announcement').textContent = '';
  game.start(activeLevel ? 'arcade' : selectedMode, activeLevel); canvas.focus({ preventScroll: true });
  if (activeLevel) beginLevelReady(activeLevel);
}

/** 回到菜单并恢复主要操作按钮焦点。 */
function backToMenu(): void {
  cancelResume(); cancelLevelReady();
  viewRevision++; roundRevision++;
  dialog.close(); modalKind = ''; game.menu(); element('#menu').hidden = false; element('#hud').hidden = true;
  app.classList.remove('is-playing'); updateBest(); renderJourney();
  element(menuView === 'journey' ? '#start-level' : '#start').focus();
}

/** 仅更新必要的 HUD 文本，避免每帧重建 DOM。 */
function updateHud(session: Session): void {
  hudText(element('#score-label'), scoreLabel(session));
  hudText(element('#score'), String(session.score));
  hudText(element('#high-score'), `历史最佳 ${roundBest}`);
  element('#high-score').toggleAttribute('hidden', Boolean(session.level));
  element('.record-chase').toggleAttribute('hidden', Boolean(session.level));
  updateLevelHud(session);
  const beaten = session.score > roundBest;
  hudText(element('#record-target'), beaten ? '新纪录，继续出刀！' : roundBest ? `再得 ${roundBest - session.score + 1} 分，突破纪录` : '写下你的第一份纪录');
  element('.record-chase').classList.toggle('is-record', beaten);
  const recordProgress = element<HTMLProgressElement>('#record-progress');
  if (recordProgress.max !== roundBest + 1) recordProgress.max = roundBest + 1;
  const value = Math.min(session.score, roundBest + 1);
  if (recordProgress.value !== value) recordProgress.value = value;
  recordProgress.toggleAttribute('hidden', !roundBest);
  if (beaten && !session.level && !recordAnnounced) { element('#record-announcement').textContent = '已突破历史纪录！'; recordAnnounced = true; }
  hudText(element('#round-mode'), session.level ? '修行之路' : MODES[session.mode].name);
  const limit = element('#round-limit');
  let remainingLabel: string;
  if (!session.level && session.mode === 'classic') {
    limit.classList.remove('time-warning');
    const lives = [0, 1, 2].map((index: number): string => `<span class="life ${index < session.misses ? 'lost' : ''}" aria-hidden="true"></span>`).join('');
    if (limit.innerHTML !== lives) limit.innerHTML = lives;
    remainingLabel = `剩余 ${3 - session.misses} 次漏果机会`;
  } else {
    hudText(limit, `${Math.ceil(session.remaining)} 秒`); limit.classList.toggle('time-warning', session.remaining <= 10);
    remainingLabel = `剩余 ${Math.ceil(session.remaining)} 秒`;
  }
  if (limit.getAttribute('aria-label') !== remainingLabel) limit.setAttribute('aria-label', remainingLabel);
  element('#game-tip').toggleAttribute('hidden', Boolean(session.level) || session.misses > 0 || session.elapsed > 3);
  hudText(element('#game-tip'), session.mode === 'arcade' ? '切开彩环特殊果，触发缓速、双倍或狂热' : '划过水果，开始你的刀锋练习');
  const progress = element<HTMLProgressElement>('#time-progress');
  progress.toggleAttribute('hidden', !session.duration);
  if (progress.max !== (session.duration || 1)) progress.max = session.duration || 1;
  if (progress.value !== session.remaining) progress.value = session.remaining;
  progress.classList.toggle('time-warning', session.remaining <= 10);
  const effects = (Object.keys(POWER_UPS) as PowerUp[]).filter((power): boolean => session.effects[power] > 0);
  const powerMarkup = effects.map((power): string => `<div class="power-chip power-${power}"><b>${POWER_UPS[power].mark}</b><span>${POWER_UPS[power].name}</span><strong>${Math.ceil(session.effects[power])}s</strong></div>`).join('');
  if (element('#power-status').innerHTML !== powerMarkup) element('#power-status').innerHTML = powerMarkup;
}

/** 使用原生模态对话框提供焦点约束并保留返回焦点。 */
function openDialog(kind: string, content: string): void {
  cancelResume(); cancelLevelReady();
  viewRevision++;
  if (!dialog.open) lastFocus = document.activeElement as HTMLElement | null;
  modalKind = kind; dialog.dataset.kind = kind; element('#dialog-content').innerHTML = content;
  syncStorageWarning();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  // 异步战绩或结算完成时，方向引导仍须保持在最上层并接管焦点。
  const gate = element<HTMLDialogElement>('#orientation-gate');
  if (gate.open) { gate.close(); gate.showModal(); }
  dialog.querySelector<HTMLButtonElement>('[data-close]')?.addEventListener('click', closeDialog);
}

/** 关闭浮层时恢复暂停游戏或原控制项焦点。 */
function closeDialog(): void {
  viewRevision++;
  if (modalKind === 'armory' && returnFromTrial) {
    const restore = returnFromTrial; returnFromTrial = undefined; restore(); return;
  }
  if (modalKind === 'result' || modalKind === 'level-result') { backToMenu(); return; }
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
function interruptResume(): void { if (resumeTimer || readyTimer) { cancelResume(); cancelLevelReady(); showPause(); } }

/** 统一浮层标题与关闭按钮。 */
function dialogHeader(title: string): string {
  return `<div class="dialog-header"><div><h2 id="dialog-title">${title}</h2><small class="storage-warning" role="status" hidden></small></div><button class="icon-button" data-close aria-label="关闭">${icon('close')}</button></div>`;
}

/** 原生弹窗会遮住菜单提示，依赖存档的页面在标题下持续标明数据状态。 */
function syncStorageWarning(): void {
  if (!['records', 'settings', 'achievements', 'armory'].includes(modalKind)) return;
  const warning = element('#dialog .storage-warning');
  warning.textContent = storageWarning;
  warning.hidden = !storageWarning;
  // 弹窗已持续显示同一警告，关闭时不再让短提示遮住菜单。
  const notice = element('#toast');
  if (notice.dataset.storage && storageWarning) notice.hidden = true;
}

/** 显示暂停界面，继续、重来与返回均有明确行为。 */
function showPause(): void {
  cancelResume(); cancelLevelReady();
  openDialog('pause', `${dialogHeader('歇一歇，刀还在。')}<p class="dialog-description">${game.session.level ? `${game.session.level.name} · ${levelGoal(game.session.level)}` : '水果和时间都会等你。'}</p><div class="pause-score"><strong>${game.session.score}</strong><span>当前得分</span></div><button class="primary-action" id="resume">${icon('play')}继续游戏</button><div class="action-row"><button class="secondary-action" id="restart">${icon('retry')}重新开始</button><button class="secondary-action" id="return">${icon('home')}返回道场</button></div>`);
  element('#resume').addEventListener('click', closeDialog); element('#restart').addEventListener('click', startGame);
  element('#return').addEventListener('click', backToMenu);
}

/** 保存已完成单局并呈现真实成绩，未完成的游戏不写入局数。 */
async function showResult(result: GameResult): Promise<void> {
  const completedRound = roundRevision;
  let isBest = false;
  let previousBest = 0;
  let newBlades: string[] = [];
  let unlocked: Achievement[] = [];
  const saved = await persist((latest: SaveData): void => {
    const before = new Set(achievements(latest).filter((item): boolean => item.value >= item.target).map((item): string => item.id));
    const owned = BLADES.filter((blade): boolean => bladeProgress(blade, latest).unlocked).map((blade): string => blade.id);
    if (result.levelId) {
      const record = latest.journey[result.levelId] ?? { stars: 0, score: 0, combo: 0, attempts: 0 };
      previousBest = record.score; isBest = result.score > record.score;
      latest.journey[result.levelId] = { stars: Math.max(record.stars, result.stars ?? 0), score: Math.max(record.score, result.score), combo: Math.max(record.combo, result.combo), attempts: record.attempts + 1 };
    } else {
      const record = latest.records[result.mode]; previousBest = record.score; isBest = result.score > record.score;
      record.score = Math.max(record.score, result.score); record.combo = Math.max(record.combo, result.combo); record.rounds++;
    }
    latest.totalFruit += result.sliced;
    unlocked = achievements(latest).filter((item): boolean => item.value >= item.target && !before.has(item.id));
    newBlades = BLADES.filter((blade): boolean => !owned.includes(blade.id) && bladeProgress(blade, latest).unlocked).map((blade): string => blade.name);
  });
  if (completedRound !== roundRevision) return;
  newSeals = unlocked.map((item): string => item.id);
  if (result.levelId) { showLevelResult(result, unlocked, newBlades, saved); return; }
  const record = save.records[result.mode];
  openDialog('result', `${dialogHeader(isBest ? '新纪录，漂亮！' : '今日这一刀。')}<p class="dialog-description">${result.reason}${saved ? '' : ' · 保存失败，战绩暂存于当前会话'}</p><div class="result-score"><strong>${result.score}</strong><span>${MODES[result.mode].name} · 本局得分</span></div><div class="result-stats"><div><strong>${result.sliced}</strong><span>切开水果</span></div><div><strong>${result.combo}</strong><span>最高连斩</span></div><div><strong>${record.score}</strong><span>历史最佳</span></div></div><button class="primary-action" id="again">${icon('retry')}再来一局</button><button class="plain-action" id="return">返回道场</button>`);
  element('#again').addEventListener('click', startGame); element('#return').addEventListener('click', backToMenu);
  const note = document.createElement('p'); note.className = 'result-unlocks';
  note.textContent = unlocked.length ? `成就达成 · ${unlocked.map((item): string => item.name).join(' · ')}` : `本局用时 ${Math.floor(result.elapsed)} 秒 · 每一刀都在进步`;
  element('.result-stats').before(note);
  const comparison = document.createElement('p'); comparison.className = 'result-comparison';
  comparison.textContent = isBest ? previousBest ? `比原纪录提高 ${result.score - previousBest} 分` : '你的第一份得分纪录' : previousBest ? result.score === previousBest ? '追平历史最佳，再向前一步' : `距离历史最佳还差 ${previousBest - result.score} 分` : '下一局，试着切中第一枚水果';
  element('.result-score').append(comparison);
  if (newBlades.length) {
    const reward = document.createElement('button'); reward.className = 'blade-reward';
    reward.innerHTML = `${icon('blade')}<span>新刀刃解锁 · ${newBlades.join('、')}<small>前往收藏，试试新刀光</small></span>${icon('arrow')}`;
    reward.addEventListener('click', (): void => { void showArmory(reward, newBlades[0]); });
    element('#again').before(reward);
  }
}

/** 打开刀刃收藏并复用原子存档，旧标签页也能读取最新成就解锁。 */
async function showArmory(source?: HTMLElement, previewName?: string): Promise<void> {
  const request = ++viewRevision;
  let preview = save;
  try { preview = await previewSave(save); }
  catch (error) { console.warn('[armory] Unable to refresh unlocks', error); }
  if (request !== viewRevision) return;
  // 从奖励试刀时保留原结算节点及事件，返回时不重复结算或重新读写记录。
  if (source) {
    const kind = modalKind; const scroll = dialog.scrollTop;
    const content = element('#dialog-content');
    const children = Array.from(content.childNodes);
    returnFromTrial = (): void => {
      modalKind = kind; dialog.dataset.kind = kind; content.replaceChildren(...children);
      syncStorageWarning(); dialog.scrollTop = scroll; source.focus({ preventScroll: true });
    };
  }
  openDialog('armory', `${dialogHeader('刀刃收藏')}<div id="armory-content"></div>`);
  if (preview === save && !storageWarning) {
    const warning = element('#dialog .storage-warning');
    warning.hidden = false; warning.textContent = '读取失败，当前显示本次会话进度。';
  }
  // Safari 触屏点击按钮不会自动聚焦，明确保存收藏入口作为返回位置。
  if (!source) lastFocus = element('#armory');
  const choice = BLADES.find(blade => blade.name === previewName);
  mountArmory(element('#armory-content'), preview, async (blade: BladeId): Promise<boolean> => {
    const saved = await persist((latest: SaveData): void => {
      const choice = BLADES.find((item): boolean => item.id === blade)!;
      if (bladeProgress(choice, latest).unlocked) latest.settings.blade = blade;
    });
    Object.assign(preview, save);
    return saved;
  }, choice?.id);
  if (source) dialog.querySelector<HTMLInputElement>('input[name="blade"]:checked')?.focus();
}

/** 展示可持久化的美术版本、音效、粒子与振动设置。 */
function showSettings(): void {
  if (game.session.phase === 'playing') game.pause();
  openDialog('settings', `${dialogHeader('你的道场，你做主')}<p class="dialog-description">按喜欢的方式，享受每一刀。</p>${artOptions()}<div class="settings-list">${settingRow('sound', '游戏音效', '切果与连斩的清脆回响')}${settingRow('particles', '果汁特效', '飞溅粒子；关闭可减轻设备负担')}${settingRow('vibration', '触感反馈', '在支持振动的设备上轻轻回应')}</div><p class="storage-note">设置与战绩不跨设备同步。</p>`);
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
  const journey = LEVELS.filter((level: Level): boolean => (save.journey[level.id]?.attempts ?? 0) > 0);
  const played = journey.length > 0 || Object.values(save.records).some((record): boolean => record.rounds > 0);
  const description = played ? `你已切开 ${save.totalFruit} 枚水果。继续创造自己的纪录。`
    : storageWarning ? '暂时无法确认历史战绩，存储恢复后请重新查看。' : '还没有战绩。第一份纪录，等你出鞘。';
  const journeyRows = journey.map((level: Level): string => {
    const record = save.journey[level.id];
    return `<tr><th>${level.name}<small>${CHAPTERS[level.chapter].name}</small></th><td>${record.stars} 星</td><td>${record.score}</td><td>${record.attempts}</td></tr>`;
  }).join('');
  openDialog('records', `
    ${dialogHeader('每一刀，都算数')}
    <p class="dialog-description">${description}</p>
    <div class="record-ledger"><table class="record-table">
      <caption>自由切果</caption>
      <thead><tr><th>模式 · ${Object.keys(MODES).length} 种</th><th>最高分</th><th>最高连斩</th><th>局数</th></tr></thead>
      <tbody>${(Object.keys(MODES) as Mode[]).map((mode: Mode): string => {
        const record = save.records[mode];
        const unknown = storageWarning && !record.rounds && !record.score && !record.combo;
        const values = unknown ? ['—', '—', '—'] : [record.score, record.combo, record.rounds];
        return `<tr><th>${MODES[mode].name}</th>${values.map(value => `<td>${value}</td>`).join('')}</tr>`;
      }).join('')}</tbody>
    </table>
    ${journey.length ? `<table class="record-table journey-record-table"><caption>修行关卡</caption><thead><tr><th>关卡 · ${journey.length} 关</th><th>最高星级</th><th>最高分</th><th>挑战次数</th></tr></thead><tbody>${journeyRows}</tbody></table>` : ''}
    </div><p class="storage-note">战绩不跨设备同步，请勿清除浏览器数据。</p>`);
}

/** 读取最新战绩并展示成就进度，异步结果不得覆盖用户后来打开的界面。 */
async function showAchievements(): Promise<void> {
  const request = ++viewRevision;
  await persist((): void => {});
  if (request !== viewRevision) return;
  const items = achievements(save); const completed = items.filter((item): boolean => item.value >= item.target).length;
  openDialog('achievements', `${dialogHeader('修行印谱')}<p class="dialog-description">${storageWarning ? '当前可确认' : '已达成'} ${completed} / ${items.length} 项成就 · 结算后记录进度，集印解锁对应刀刃</p><div class="achievement-list">${items.map(achievementRow).join('')}</div>`);
  dialog.querySelectorAll<HTMLButtonElement>('.seal-trial').forEach(button => {
    button.addEventListener('click', (): void => { void showArmory(button, button.dataset.blade); });
  });
}

/** 输出具有原生进度语义的成就行，解锁状态不只依赖颜色。 */
function achievementRow(item: Achievement): string {
  const complete = item.value >= item.target; const value = Math.min(item.value, item.target);
  const unknown = storageWarning && !value;
  const blade = BLADES.find(blade => blade.achievement === item.id);
  const trial = blade ? `<button class="seal-trial" data-blade="${blade.name}" style="--metal:${blade.color}">${icon('blade')}${blade.name} · 试刀</button>` : '';
  const badge = complete && newSeals.includes(item.id) ? '<b class="new-seal">新印</b>' : '';
  const gauge = complete || unknown ? '' : `<progress max="${item.target}" value="${value}" aria-label="${item.name}进度"></progress>`;
  return `<div class="achievement-row ${complete ? 'is-complete' : ''}">
    <span class="achievement-icon" aria-hidden="true"><b>${item.name}</b></span>
    <div><div class="seal-name"><strong>${item.name}${badge}</strong>${trial}</div>
      <small>${item.description}</small>${gauge}</div>
    ${complete ? '<span class="visually-hidden">已达成</span>' : `<span>${unknown ? '待确认' : `${value} / ${item.target}`}</span>`}
  </div>`;
}

/** 说明真实计分与各模式的结束条件。 */
function showHelp(): void {
  const powers = (Object.keys(POWER_UPS) as PowerUp[]).map((key): string => {
    const power = POWER_UPS[key];
    return `<p class="power-${key}"><span class="power-sample" style="--ring:${power.color}" aria-hidden="true"><canvas width="128" height="128"></canvas><b>${power.name}</b></span>
      <canvas class="power-effect" data-effect="${key}" width="216" height="116" aria-hidden="true"></canvas>
      <span><strong>${power.name} · ${power.mark}</strong>${power.description}</span></p>`;
  }).join('');
  const journey = menuView === 'journey';
  const journeyRules = '<h3>修行之路 · 三章十二关</h3><p>完成水果与连斩目标并坚持到计时结束，获一星并开放下一关。二星需达到二星分数线，三星还需达到三星分数线且全程避弹。漏果不结束，触雷扣 10 分，第三次触雷结束。</p>';
  const freeRules = '<h3>自由切果</h3><p>经典：漏果三次或碰炸弹结束。<br>街机：60 秒，触雷扣 10 分。<br>禅意：90 秒，无炸弹，漏果不扣分。</p>';
  openDialog('help', `${dialogHeader('道场手札')}
    <div class="field-guide">
      <section class="help-list">
        <h3>出刀与连斩</h3>
        <figure class="cut-lesson"><canvas width="500" height="142" aria-hidden="true"></canvas>
          <figcaption>普通三连斩<strong>45 分</strong>30 + 15</figcaption></figure>
        <p>按住鼠标左键或用手指划过，支持多指。每枚 10 分，只计一次。一刀连切至少 3 枚，每枚再加 5 分。</p>
        ${journey ? journeyRules : freeRules}
      </section>
      <section class="power-guide">
        <h3>彩环特殊果 · 街机与部分修行关卡</h3>
        ${powers}
        <p>切开彩环果即生效。不同道具可并存，同类刷新时长。缓速不延长计时，狂热不会移除已经飞出的炸弹。</p>
      </section>
      <section class="other-rules">${journey ? freeRules : journeyRules}</section>
    </div>
    <p class="storage-note">局内点暂停或按 Esc、空格暂停。切换应用时自动暂停。</p>`);
  drawLessons();
  // 三种效果用同一种水果示例，避免把果种误认成道具类型。
  const fruit = fruitSprite('apple', false, save.settings.art);
  dialog.querySelectorAll<HTMLCanvasElement>('.power-sample canvas').forEach(sample => {
    sample.getContext('2d')?.drawImage(fruit, 0, 0, sample.width, sample.height);
  });
}

/** 复用当前水果和已装备的刀光。图解保持静止，文字单独提供规则与读屏信息。 */
function drawLessons(): void {
  const ctx = element<HTMLCanvasElement>('.cut-lesson canvas').getContext('2d');
  const blade = BLADES.find(item => item.id === save.settings.blade) ?? BLADES[0];
  if (ctx) {
    const kinds: FruitKind[] = ['watermelon', 'orange', 'kiwi'];
    kinds.forEach((kind, index): void => {
      const sprite = fruitSprite(kind, true, save.settings.art);
      for (const side of [-1, 1]) {
        ctx.save(); ctx.translate(94 + index * 155, 85 - index * 15);
        ctx.rotate(-.105 + side * .08); ctx.translate(0, side * 10);
        ctx.beginPath(); ctx.rect(-70, 0, 140, 70 * side); ctx.clip();
        ctx.drawImage(sprite, -58, -58, 116, 116); ctx.restore();
      }
    });
    for (let i = 0; i < 48; i++) {
      drawBladeSegment(ctx, { x:10 + 10*i, y:95 - i }, { x:20 + 10*i, y:94 - i }, blade, .2 + i/60, 1.8);
    }
  }
  dialog.querySelectorAll<HTMLCanvasElement>('.power-effect').forEach(canvas => {
    const art = canvas.getContext('2d'); if (!art) return;
    const effect = canvas.dataset.effect as PowerUp;
    // 用真实的完整果实示意减速轨迹及密集出果。
    const fruit = (kind: FruitKind, x: number, y: number, size: number): void => {
      art.drawImage(fruitSprite(kind, false, save.settings.art), x-size/2, y-size/2, size, size);
    };
    art.fillStyle = POWER_UPS[effect].color;
    if (effect === 'freeze') {
      for (let i = 0; i < 4; i++) {
        art.globalAlpha = (i+1)/4;
        fruit('orange', [34, 100, 144, 166][i], 82-i*11, 76);
      }
    } else if (effect === 'double') {
      art.font = 'bold 39px sans-serif'; art.fillText('10 → 20', 26, 73);
    } else {
      fruit('plum', 37, 68, 75); fruit('kiwi', 78, 35, 70); fruit('orange', 120, 74, 91);
      fruit('apple', 163, 32, 70); fruit('watermelon', 184, 76, 68);
    }
  });
}

/** 优先调用浏览器安装提示，否则给出平台对应操作说明。 */
async function installGame(): Promise<void> {
  if (installing) return;
  if (installPrompt) {
    const prompt = installPrompt; const request = ++viewRevision;
    installPrompt = null; installing = true;
    try { await prompt.prompt(); await prompt.userChoice; return; }
    catch (error) {
      console.warn('[install] Browser install prompt failed.', error);
      if (request !== viewRevision) return;
    } finally { installing = false; }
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

/** 底栏与当前关卡或自由模式保持相同的战绩口径。 */
function updateBestPreview(): void {
  const level = save.journey[selectedLevel.id];
  const record = save.records[selectedMode];
  element('#best-preview').textContent = menuView === 'journey'
    ? level?.attempts ? `本关最佳 ${level.score} 分` : '本关未挑战'
    : record.rounds ? `${record.score} 分` : '未留纪录';
}

/** 更新选中模式的菜单最佳纪录。 */
function updateBest(): void {
  updateBestPreview();
  for (const mode of Object.keys(MODES) as Mode[]) {
    const entry = save.records[mode]; element(`#record-${mode}`).textContent = entry.rounds ? `最佳 ${entry.score} 分` : '等待你的第一刀';
  }
  const completed = achievements(save).filter((item): boolean => item.value >= item.target).length;
  element('#achievement-count').textContent = `${completed} / 6`;
  element('#journey-progress').textContent = `${Object.values(save.journey).filter((record): boolean => record.stars > 0).length} / 12`;
  element('#journey-stars').textContent = `${Object.values(save.journey).reduce((sum, record): number => sum + record.stars, 0)} / 36 星`;
  const blade = BLADES.find((item): boolean => item.id === save.settings.blade) ?? BLADES[0];
  element('#equipped-name').textContent = blade.name;
  paintBladePreview(element<HTMLCanvasElement>('#equipped-trail'), blade, save.settings.art);
  element('#mode-features').innerHTML = selectedMode === 'arcade'
    ? (Object.keys(POWER_UPS) as PowerUp[]).map((power): string => `<span class="power-${power}"><b>${POWER_UPS[power].mark}</b>${POWER_UPS[power].name}特殊果</span>`).join('')
    : selectedMode === 'classic' ? '<span>3 次漏果机会</span><span>避开炸弹</span><span>挑战最高分</span>'
      : '<span>没有炸弹</span><span>不罚漏果</span><span>放松 90 秒</span>';
}

/** 存储失败时提示当前会话仍可继续游玩。 */
async function persist(change: (latest: SaveData) => void): Promise<boolean> {
  pendingSaves++; app.setAttribute('aria-busy', 'true');
  try {
    const saved = await updateSave(save, change);
    storageWarning = !saved ? '存档失败，进度可能不完整。更改暂存于本次会话。'
      : hasPendingLegacy(save) ? '本机存档已保存，旧战绩暂时无法读取。' : '';
    syncStorageWarning();
    if (!saved) toast('当前浏览器无法保存记录，本次仍可正常游玩。', true);
    else if (hasPendingLegacy(save)) toast('本机存档已保存。旧战绩暂时无法读取，恢复后会自动合并。', true);
    updateSound(); updateBest();
    // 最后一笔保存合并其他标签页的偏好后再回显，避免覆盖仍在排队的操作。
    if (modalKind === 'settings' && pendingSaves === 1) {
      for (const key of ['sound', 'particles', 'vibration'] as const) {
        element<HTMLInputElement>(`#setting-${key}`).checked = save.settings[key];
      }
    }
    if (!element('#menu').hidden) renderJourney();
    void syncArt();
    return saved;
  } finally { pendingSaves--; app.setAttribute('aria-busy', String(pendingSaves > 0)); }
}

/** 显示短暂且可被读屏读取的反馈。 */
function toast(message: string, storage = false): void {
  window.clearTimeout(toastTimer); const target = element('#toast'); target.textContent = message;
  target.dataset.storage = storage ? 'true' : '';
  target.hidden = storage && dialog.open && Boolean(dialog.querySelector('.storage-warning:not([hidden])'));
  toastTimer = window.setTimeout((): void => { target.hidden = true; }, 4000);
}

registerSW({
  /** 保留当前对局，避免自动更新刷新页面导致未结算成绩丢失。 */
  onNeedReload(): void { toast('新版本已就绪，重新打开游戏后生效。'); },
  onOfflineReady(): void { element('#offline-status').textContent = '离线就绪 · 放心畅玩'; },
  onRegisterError(error: unknown): void { console.warn('[offline] Offline registration failed.', error); },
});
if (import.meta.hot) import.meta.hot.dispose((): void => { cancelResume(); cancelLevelReady(); game.destroy(); portrait.removeEventListener('change', syncOrientation); window.removeEventListener('blur', interruptResume); });
