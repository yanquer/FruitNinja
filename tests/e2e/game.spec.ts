// 通过真实浏览器指针事件验证切果与界面流程，限时结算复用已单测的游戏时钟。
import { expect, test, type Page, type Route } from '@playwright/test';

/** 等待页面与中文字形稳定，保留浏览器错误供断言。 */
async function openGame(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (error: Error): void => { errors.push(error.message); });
  await page.goto('/'); await expect(page.getByRole('heading', { name: '果切道场' })).toBeVisible();
  await page.getByRole('button', { name: '自由切果', exact: true }).click();
  return errors;
}

test('刀刃收藏支持未解锁预览、首局奖励、装备和刷新恢复', async ({ page }): Promise<void> => {
  const errors = await openGame(page);
  await page.getByRole('button', { name: '刀刃收藏', exact: true }).click();
  await page.getByRole('radio', { name: /竹影/ }).focus(); await page.keyboard.press('ArrowDown');
  await expect(page.locator('#blade-title')).toHaveText('霜月');
  await expect(page.getByRole('progressbar', { name: '霜月解锁进度' })).toHaveAttribute('value', '0');
  await expect(page.getByRole('button', { name: '完成目标后解锁' })).toBeDisabled();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.getByRole('button', { name: '刀刃收藏', exact: true })).toBeFocused();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src); game.session.bomb();
  });
  await page.getByRole('button', { name: /新刀刃解锁 · 霜月/ }).click();
  await page.getByRole('radio', { name: /霜月/ }).check();
  await page.getByRole('button', { name: '装备霜月' }).click();
  await expect(page.locator('#equip-status')).toContainText('已装备霜月');
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.locator('#equipped-name')).toHaveText('霜月');
  await page.reload(); await expect(page.locator('#equipped-name')).toHaveText('霜月');
  expect(errors).toEqual([]);
});

test('局内纪录目标固定，结算展示提高的真实分数', async ({ page }): Promise<void> => {
  await openGame(page);
  await page.evaluate(async (): Promise<void> => {
    const { updateSave, defaultSave } = await import('/src/storage.ts');
    await updateSave(defaultSave(), (save: ReturnType<typeof defaultSave>): void => { save.records.zen = { score: 50, combo: 1, rounds: 1 }; });
  });
  await page.reload(); await page.getByRole('button', { name: '自由切果', exact: true }).click(); await page.getByText('禅意模式', { exact: true }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await expect(page.locator('#high-score')).toHaveText('历史最佳 50');
  await expect(page.locator('#record-target')).toContainText('再得 51 分');
  await expect(page.locator('#record-progress')).toHaveAttribute('value', '0');
  await expect(page.locator('#record-progress')).toHaveAttribute('max', '51');
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    for (let index = 0; index < 6; index++) game.session.slice();
  });
  await expect(page.locator('#record-target')).toHaveText('新纪录，继续出刀！');
  await expect(page.locator('#high-score')).toHaveText('历史最佳 50');
  await expect(page.locator('#record-announcement')).toHaveText('已突破历史纪录！');
  await expect(page.locator('#record-progress')).toHaveAttribute('value', '51');
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src); game.session.tick(90);
  });
  await expect(page.locator('.result-comparison')).toHaveText('比原纪录提高 10 分');
});

test('短横屏收藏入口不重叠底栏，收藏与结算操作均可触达', async ({ page }): Promise<void> => {
  await page.setViewportSize({ width: 568, height: 320 }); await openGame(page);
  const armory = await page.locator('#armory').boundingBox(); const footer = await page.locator('.menu-bottom').boundingBox();
  expect(armory!.y + armory!.height).toBeLessThanOrEqual(footer!.y);
  await page.getByRole('button', { name: '刀刃收藏', exact: true }).click();
  await page.getByRole('radio', { name: /花信/ }).check();
  await expect(page.locator('#blade-title')).toHaveText('花信');
  await expect(page.locator('#equip-blade')).toBeInViewport();
  const equipBox = await page.locator('#equip-blade').boundingBox(); const collection = await page.locator('#dialog').boundingBox();
  expect(equipBox!.y + equipBox!.height).toBeLessThanOrEqual(collection!.y + collection!.height);
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src); game.session.bomb();
  });
  await expect(page.locator('#again')).toBeVisible();
  await expect(page.locator('#again')).toBeInViewport();
  const againBox = await page.locator('#again').boundingBox(); const result = await page.locator('#dialog').boundingBox();
  expect(againBox!.y + againBox!.height).toBeLessThanOrEqual(result!.y + result!.height);
  await page.getByRole('button', { name: '返回道场', exact: true }).click(); await expect(page.locator('#menu')).toBeVisible();
  expect(await page.evaluate((): boolean => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

/** 暂缓一次真实数据库连接回调，允许精确复现存档与用户导航的竞争。 */
async function delayNextSave(page: Page): Promise<void> {
  await page.evaluate((): void => {
    const original = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args: Parameters<IDBFactory['open']>): IDBOpenDBRequest {
      IDBFactory.prototype.open = original;
      const request = original.apply(this, args);
      request.addEventListener('success', (event: Event): void => {
        event.stopImmediatePropagation();
        (window as Window & { releaseSave?: () => void }).releaseSave = (): void => { request.onsuccess?.call(request, event); };
      }, { once: true });
      return request;
    };
  });
}

/** 恢复被夹具暂缓的存档流程，并等待界面完成同步。 */
async function releaseSave(page: Page): Promise<void> {
  await page.waitForFunction((): boolean => typeof (window as Window & { releaseSave?: () => void }).releaseSave === 'function');
  await page.evaluate((): void => { (window as Window & { releaseSave?: () => void }).releaseSave!(); });
  await expect(page.locator('#app')).toHaveAttribute('aria-busy', 'false');
}

test('迟到的战绩读取不能遮挡已经开始的对局', async ({ page }): Promise<void> => {
  const errors = await openGame(page); await expect(page.locator('#app')).toHaveAttribute('aria-busy', 'false');
  await delayNextSave(page); await page.getByRole('button', { name: /我的战绩/ }).click();
  await page.getByRole('button', { name: '开始游戏' }).click(); await releaseSave(page);
  await expect(page.locator('#dialog')).not.toBeVisible();
  await expect(page.locator('#hud')).toBeVisible(); expect(errors).toEqual([]);
});

test('切换游玩方式后，迟到的战绩不遮挡修行路线', async ({ page }): Promise<void> => {
  await openGame(page);
  await delayNextSave(page); await page.getByRole('button', { name: /我的战绩/ }).click();
  await page.getByRole('button', { name: '修行之路', exact: true }).click();
  await releaseSave(page);
  await expect(page.locator('#dialog')).not.toBeVisible();
  await expect(page.locator('#journey-panel')).toBeVisible();
  await page.getByRole('button', { name: /我的战绩/ }).click();
  await expect(page.getByRole('table', { name: '自由切果' })).toBeVisible();
});

test('战绩读取期间选择章节、关卡或自由模式，迟到弹窗不抢占当前选择', async ({ page }): Promise<void> => {
  await openGame(page);
  for (const selector of ['[data-mode="zen"]', '[data-chapter="1"]', '[data-level="valley-3"]']) {
    if (selector.startsWith('[data-chapter')) await page.locator('#nav-journey').click();
    await delayNextSave(page);
    await page.locator('#records').click();
    await page.locator(selector).click();
    await releaseSave(page);
    await expect(page.locator('#dialog')).toBeHidden();
  }
  await expect(page.locator('[data-level="valley-3"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#records').click();
  await expect(page.getByRole('table', { name: '自由切果' })).toBeVisible();
});

test('异步存档刷新路线时保留键盘正在操作的关卡', async ({ page, browserName }): Promise<void> => {
  await page.goto('/');
  await page.locator('#start-level').waitFor();
  await delayNextSave(page);
  await page.locator('#sound').click();
  const level = page.locator('[data-level="bamboo-2"]');
  await level.focus();
  await page.keyboard.press('Enter');
  await releaseSave(page);
  await expect(level).toBeFocused();
  await expect(level).toHaveAttribute('aria-pressed', 'true');
  // WebKit 默认跳过按钮，Option + Tab 才遍历全部可聚焦元素。
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(page.locator('[data-level="bamboo-3"]')).toBeFocused();
});

test('迟到的战绩读取不替换用户随后打开的设置', async ({ page }): Promise<void> => {
  await openGame(page); await expect(page.locator('#app')).toHaveAttribute('aria-busy', 'false');
  await delayNextSave(page); await page.getByRole('button', { name: /我的战绩/ }).click();
  await page.getByRole('button', { name: '游戏设置' }).click(); await releaseSave(page);
  await expect(page.getByRole('group', { name: '美术版本' })).toBeVisible();
  await expect(page.getByRole('table')).not.toBeVisible();
});

test('旧局结算迟到时保存战绩但不打断已经重开的对局', async ({ page }): Promise<void> => {
  await openGame(page); await page.getByRole('button', { name: '开始游戏' }).click(); await delayNextSave(page);
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    game.session.slice(); game.session.bomb();
  });
  await expect(page.locator('#app')).toHaveAttribute('aria-busy', 'true');
  await page.getByRole('button', { name: '暂停游戏' }).click(); await page.getByRole('button', { name: '重新开始' }).click();
  await releaseSave(page); await expect(page.locator('#dialog')).not.toBeVisible();
  await expect(page.locator('#score')).toHaveText('0');
  await page.getByRole('button', { name: '暂停游戏' }).click(); await page.getByRole('button', { name: '返回道场' }).click();
  await page.getByRole('button', { name: /我的战绩/ }).click();
  const row = page.getByRole('row').filter({ hasText: '经典模式' });
  await expect(row.locator('td').nth(0)).toHaveText('10'); await expect(row.locator('td').last()).toHaveText('1');
});

test('竖屏期间完成战绩读取仍由方向引导隔离交互', async ({ page }): Promise<void> => {
  await openGame(page); await expect(page.locator('#app')).toHaveAttribute('aria-busy', 'false');
  await delayNextSave(page); await page.getByRole('button', { name: /我的战绩/ }).click();
  await page.setViewportSize({ width: 390, height: 844 }); await expect(page.locator('#orientation-gate')).toBeVisible();
  await releaseSave(page);
  expect(await page.evaluate((): boolean => !!document.activeElement?.closest('#orientation-gate'))).toBe(true);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('#orientation-gate')).not.toBeVisible();
});

test('音效关闭在数据库拒绝打开后仍能恢复保存', async ({ page }): Promise<void> => {
  await openGame(page); await expect(page.locator('#app')).toHaveAttribute('aria-busy', 'false');
  await page.evaluate((): void => {
    const original = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (): never {
      IDBFactory.prototype.open = original; throw new DOMException('Denied', 'SecurityError');
    };
  });
  await page.getByRole('button', { name: '关闭音效' }).click();
  await expect(page.getByRole('button', { name: '开启音效' })).toBeVisible();
  await page.getByRole('button', { name: /我的战绩/ }).click();
  await page.getByRole('button', { name: '关闭', exact: true }).click(); await page.reload();
  await expect(page.getByRole('button', { name: '开启音效' })).toBeVisible();
});

test('数据库打开挂起时仍能开局，恢复后只保存一次本局成绩', async ({ page }): Promise<void> => {
  await page.addInitScript((): void => {
    const original = IDBFactory.prototype.open; let first = true;
    IDBFactory.prototype.open = function (...args: Parameters<IDBFactory['open']>): IDBOpenDBRequest {
      if (first) { first = false; return new EventTarget() as IDBOpenDBRequest; }
      return original.apply(this, args);
    };
  });
  const errors: string[] = [];
  page.on('pageerror', (error: Error): void => { errors.push(error.message); });
  await page.goto('/');
  await expect(page.locator('#startup')).toContainText('正在读取本机存档');
  await expect(page.locator('#journey-progress')).toBeHidden();
  await expect(page.locator('#app')).not.toHaveAttribute('inert', '', { timeout: 7000 });
  await expect(page.locator('#startup')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '果切道场' })).toBeVisible();
  await page.getByRole('button', { name: '自由切果', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('无法保存');
  await page.getByText('街机模式', { exact: true }).click(); await page.getByRole('button', { name: '开始游戏' }).click();
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    game.session.slice(); game.session.tick(60);
  });
  await expect(page.locator('.result-score strong')).toHaveText('10');
  await page.getByRole('button', { name: '返回道场', exact: true }).click();
  await page.getByRole('button', { name: /我的战绩/ }).click();
  const row = page.getByRole('row').filter({ hasText: '街机模式' });
  await expect(row.locator('td').nth(0)).toHaveText('10'); await expect(row.locator('td').last()).toHaveText('1');
  expect(errors).toEqual([]);
});

/** 在应用创建动画循环前固定帧时钟，使真实指针输入始终落在取样时的画面上。 */
async function openGameWithFrameClock(page: Page): Promise<string[]> {
  await page.clock.install({ time: new Date(0) });
  await page.clock.pauseAt(new Date(1000));
  return openGame(page);
}

/** 推进真实抛果物理至弧顶并读取同一枚水果，指针划过期间保持该帧。 */
async function flyingFruit(page: Page): Promise<{ x: number; y: number }> {
  for (let elapsed = 0; elapsed < 8000; elapsed += 100) {
    await page.clock.runFor(100);
    const target = await page.evaluate(async (): Promise<{ x: number; y: number } | null> => {
      const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
      const fruit = game.fruits.find((item: { kind: string; y: number; vy: number }): boolean =>
        item.kind !== 'bomb' && item.y < innerHeight * 0.65 && Math.abs(item.vy) < 100);
      return fruit ? { x: fruit.x, y: fruit.y } : null;
    });
    if (target) return target;
  }
  throw new Error('推进 8 秒后仍未观测到可切割的弧顶水果');
}

test('真实高级素材切换、刷新恢复和基础画面回切', async ({ page }): Promise<void> => {
  const errors = await openGame(page);
  await page.getByRole('button', { name: '游戏设置' }).click();
  await page.getByRole('radio', { name: /高级版/ }).check();
  await expect(page.locator('#art-status')).toHaveText('已使用高级版美术。');
  await expect(page.locator('#app')).toHaveAttribute('data-art', 'advanced');
  await expect(page.locator('#app')).toHaveAttribute('aria-busy', 'false');
  await page.reload(); await expect(page.locator('#app')).toHaveAttribute('data-art', 'advanced');
  await page.getByRole('button', { name: '游戏设置' }).click();
  await expect(page.getByRole('radio', { name: /高级版/ })).toBeChecked();
  await page.getByRole('radio', { name: /基础版/ }).check();
  await expect(page.locator('#app')).toHaveAttribute('data-art', 'basic');
  await expect(page.locator('#app')).toHaveAttribute('aria-busy', 'false');
  await page.reload(); await page.getByRole('button', { name: '游戏设置' }).click();
  await expect(page.getByRole('radio', { name: /基础版/ })).toBeChecked(); expect(errors).toEqual([]);
});

test('高级美术加载失败后回退，并能重新选择重试', async ({ page }): Promise<void> => {
  await page.route('**/assets/advanced/fruits.webp', (route: Route): Promise<void> => route.fulfill({ status: 503, body: 'Unavailable' }), { times: 1 });
  await openGame(page); await page.getByRole('button', { name: '游戏设置' }).click();
  // 503 可能在点击返回前触发回退，按真实响应和最终选项验证本次操作。
  const [failure] = await Promise.all([
    page.waitForResponse('**/assets/advanced/fruits.webp'),
    page.getByRole('radio', { name: /高级版/ }).click(),
  ]);
  expect(failure.status()).toBe(503);
  await expect(page.locator('#art-status')).toContainText('高级美术加载失败');
  await expect(page.getByRole('radio', { name: /基础版/ })).toBeChecked();
  await expect(page.locator('#app')).toHaveAttribute('data-art', 'basic');
  await expect(page.locator('#app')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('radio', { name: /高级版/ }).check();
  await expect(page.locator('#art-status')).toHaveText('已使用高级版美术。');
  await expect(page.locator('#app')).toHaveAttribute('data-art', 'advanced');
});

test('模式切换、设置持久化与无溢出', async ({ page }): Promise<void> => {
  const errors = await openGame(page);
  await page.getByText('街机模式', { exact: true }).click(); await expect(page.locator('#mode-description')).toContainText('60 秒');
  await page.getByRole('button', { name: '游戏设置' }).click();
  await page.getByText('游戏音效', { exact: true }).click(); await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.reload(); await expect(page.getByRole('button', { name: '开启音效' })).toBeVisible();
  expect(await page.evaluate((): boolean => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('基础版默认选中，高级美术可选且其他设置正常保存', async ({ page }): Promise<void> => {
  const errors = await openGame(page);
  await page.getByRole('button', { name: '游戏设置' }).click();
  await expect(page.getByRole('group', { name: '美术版本' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /基础版/ })).toBeChecked();
  await expect(page.getByRole('radio', { name: /高级版/ })).toBeEnabled();
  await expect(page.locator('#art-status')).toContainText('切换后立即生效');
  await page.getByText('果汁特效', { exact: true }).click();
  await expect(page.locator('#app')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: '关闭', exact: true }).click(); await page.reload();
  await page.getByRole('button', { name: '游戏设置' }).click();
  await expect(page.getByRole('radio', { name: /基础版/ })).toBeChecked();
  await expect(page.locator('#setting-particles')).not.toBeChecked();
  expect(await page.evaluate((): boolean => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '自由切果', exact: true }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await expect(page.getByRole('button', { name: '暂停游戏' })).toBeVisible();
  expect(errors).toEqual([]);
});

for (const style of ['basic', 'advanced'] as const) test(`${style} 美术下鼠标或触屏切水果，暂停冻结，再次开局清零`, async ({ page, isMobile }): Promise<void> => {
  await openGameWithFrameClock(page);
  if (style === 'advanced') {
    await page.getByRole('button', { name: '游戏设置' }).click(); await page.getByRole('radio', { name: /高级版/ }).check();
    await expect(page.locator('#app')).toHaveAttribute('data-art', 'advanced');
    await page.getByRole('button', { name: '关闭', exact: true }).click();
  }
  await page.getByText('禅意模式', { exact: true }).click(); await page.getByRole('button', { name: '开始游戏' }).click();
  const fruit = await flyingFruit(page);
  if (isMobile) await page.touchscreen.tap(fruit.x, fruit.y);
  else { await page.mouse.move(fruit.x - 60, fruit.y); await page.mouse.down(); await page.mouse.move(fruit.x + 60, fruit.y, { steps: 4 }); await page.mouse.up(); }
  await page.clock.resume();
  await expect.poll(async (): Promise<number> => Number(await page.locator('#score').textContent())).toBeGreaterThanOrEqual(10);
  await page.getByRole('button', { name: '暂停游戏' }).click();
  const closeBox = await page.getByRole('button', { name: '关闭', exact: true }).boundingBox();
  expect(closeBox!.width).toBeGreaterThanOrEqual(44); expect(closeBox!.height).toBeGreaterThanOrEqual(44);
  const before = await page.locator('#round-limit').textContent(); await page.waitForTimeout(500);
  expect(await page.locator('#round-limit').textContent()).toBe(before);
  await page.getByRole('button', { name: '继续游戏' }).click(); await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button', { name: '暂停游戏' }).click(); await page.getByRole('button', { name: '重新开始' }).click();
  await expect(page.locator('#score')).toHaveText('0');
  await page.getByRole('button', { name: '暂停游戏' }).click(); await page.getByRole('button', { name: '返回道场' }).click();
  await expect(page.getByRole('button', { name: '开始游戏' })).toBeVisible();
});

test('按住中键再按左键也能划过水果得分', async ({ page, isMobile }): Promise<void> => {
  test.skip(isMobile, '仅验证桌面鼠标组合键');
  await openGameWithFrameClock(page);
  await page.getByText('禅意模式', { exact: true }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const fruit = await flyingFruit(page);
  await page.mouse.move(fruit.x, 150);
  await page.mouse.down({ button: 'middle' }); await page.mouse.down();
  await page.mouse.move(fruit.x, fruit.y);
  await page.mouse.up();
  expect(await page.evaluate(async (): Promise<number> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    return game.session.bestCombo;
  })).toBeGreaterThanOrEqual(1);
  await page.mouse.up({ button: 'middle' });
  await page.clock.resume();
  await expect.poll(async (): Promise<number> => Number(await page.locator('#score').textContent())).toBeGreaterThanOrEqual(10);
});

test('计时结束显示结算并且只保存一次战绩', async ({ page }): Promise<void> => {
  await openGame(page); await page.getByText('街机模式', { exact: true }).click(); await page.getByRole('button', { name: '开始游戏' }).click();
  await page.evaluate(async (): Promise<void> => {
    // 使用已验证状态机推进时钟，避免测试真实等待一分钟。
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src); game.session.slice(); game.session.tick(60);
  });
  await expect(page.getByRole('dialog')).toContainText('时间到'); await expect(page.locator('.result-score strong')).toHaveText('10');
  await page.getByRole('button', { name: '返回道场', exact: true }).click(); await page.getByRole('button', { name: /我的战绩/ }).click();
  const row = page.getByRole('row').filter({ hasText: '街机模式' }); await expect(row).toContainText('10');
  await expect(row.locator('td').last()).toHaveText('1');
  await page.getByRole('button', { name: '关闭', exact: true }).click(); await page.reload();
  await page.getByRole('button', { name: /我的战绩/ }).click(); await expect(page.getByRole('row').filter({ hasText: '街机模式' }).locator('td').last()).toHaveText('1');
});

for (const environment of ['android', 'ios', 'pwa']) {
  test(`${environment} 已安装环境隐藏重复安装入口并保留玩法`, async ({ page }): Promise<void> => {
    await page.addInitScript((mode: string): void => {
      if (mode === 'android') Object.assign(window, { Capacitor: { isNativePlatform: () => true } });
      if (mode === 'ios') Object.defineProperty(navigator, 'standalone', { value: true });
      if (mode === 'pwa') {
        const match = window.matchMedia.bind(window);
        window.matchMedia = (query: string) => match(query === '(display-mode: standalone)' ? 'all' : query);
      }
    }, environment);
    await openGame(page);
    await expect(page.locator('#install')).toBeHidden();
    await page.locator('#help').click();
    await expect(page.locator('.help-list')).toBeVisible();
  });
}

test('启动读取存档期间到达的安装请求保留至用户操作', async ({ page }): Promise<void> => {
  await page.addInitScript((): void => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args: Parameters<IDBFactory['open']>): IDBOpenDBRequest {
      IDBFactory.prototype.open = open;
      window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: async (): Promise<void> => { document.body.dataset.prompted = 'yes'; },
        userChoice: Promise.resolve({ outcome: 'dismissed' }),
      }));
      return open.apply(this, args);
    };
  });
  await openGame(page);
  await expect(page.locator('body')).not.toHaveAttribute('data-prompted', 'yes');
  await page.locator('#install').click();
  await expect(page.locator('body')).toHaveAttribute('data-prompted', 'yes');
  await expect(page.locator('#dialog')).toBeHidden();
  await page.locator('#install').click();
  await expect(page.locator('#dialog')).toContainText('添加到主屏幕');
});

test('安装请求仅使用一次，失败后回到手动说明', async ({ page }): Promise<void> => {
  const errors = await openGame(page);
  const attempts = await page.evaluate(async (): Promise<number> => {
    let calls = 0;
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), {
      prompt: async (): Promise<void> => { calls++; throw new Error('Install refused'); },
    }));
    const install = document.querySelector<HTMLButtonElement>('#install')!;
    install.click(); install.click(); await Promise.resolve(); return calls;
  });
  expect(attempts).toBe(1);
  await expect(page.locator('#dialog')).toContainText('添加到主屏幕');
  await page.locator('[data-close]').click(); await page.locator('#install').click();
  await expect(page.locator('#dialog')).toContainText('添加到主屏幕');
  expect(errors).toEqual([]);
});

test('玩法、安装说明与窄屏横屏保留操作入口', async ({ page }): Promise<void> => {
  await openGame(page); await page.getByRole('button', { name: '玩法', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('经典：漏果三次或碰炸弹结束');
  await page.getByRole('button', { name: '关闭', exact: true }).click(); await page.getByRole('button', { name: '安装游戏', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('添加到主屏幕'); await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByRole('button', { name: '开始游戏' })).toBeInViewport();
  expect(await page.evaluate((): boolean => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('截止前未抬手的连斩进入结算并持久化完整分数', async ({ page }): Promise<void> => {
  await openGame(page); await page.getByText('街机模式', { exact: true }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    cancelAnimationFrame(game.frameId); game.session.elapsed = 59.99;
    game.fruits = [100, 180, 260].map((x: number, id: number): object => ({ id, x, y: 250, kind: 'orange', radius: 20, vx: 0, vy: 0, spin: 0, rotation: 0 }));
  });
  await page.mouse.move(50, 250); await page.mouse.down(); await page.mouse.move(300, 250);
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    game.lastTime = performance.now(); game.frame(game.lastTime + 20);
  });
  await expect(page.locator('.result-score strong')).toHaveText('45');
  await expect(page.locator('.result-stats strong').nth(1)).toHaveText('3'); await page.mouse.up();
  await page.reload(); await page.getByRole('button', { name: /我的战绩/ }).click();
  const row = page.getByRole('row').filter({ hasText: '街机模式' });
  await expect(row.locator('td').nth(0)).toHaveText('45'); await expect(row.locator('td').nth(2)).toHaveText('1');
});

test('跨页合并存档后，设置开关与当前生效的音效一致', async ({ page, context }): Promise<void> => {
  await openGame(page);
  await page.getByRole('button', { name: '游戏设置' }).click();
  await expect(page.locator('#setting-sound')).toBeChecked();
  const other = await context.newPage(); await openGame(other);
  await other.getByRole('button', { name: '关闭音效' }).click();
  await expect(other.locator('#app')).toHaveAttribute('aria-busy', 'false');
  await other.close();
  await page.getByText('果汁特效', { exact: true }).click();
  await expect(page.locator('#app')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#sound')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#setting-sound')).not.toBeChecked();
  await expect(page.locator('#setting-particles')).not.toBeChecked();
  await expect(page.locator('#setting-vibration')).toBeChecked();
});

test('旧标签页修改设置不覆盖另一页的新战绩', async ({ page, context }): Promise<void> => {
  await openGame(page); const other = await context.newPage(); await openGame(other);
  await page.bringToFront(); await page.getByText('街机模式', { exact: true }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    game.session.slice(); game.session.tick(60);
  });
  await expect(page.locator('.result-score strong')).toHaveText('10');
  await other.bringToFront(); await other.getByRole('button', { name: '关闭音效' }).click();
  await expect(other.locator('#app')).toHaveAttribute('aria-busy', 'false');
  await other.reload(); await expect(other.getByRole('button', { name: '开启音效' })).toBeVisible();
  await other.getByRole('button', { name: /我的战绩/ }).click();
  const row = other.getByRole('row').filter({ hasText: '街机模式' });
  await expect(row.locator('td').nth(0)).toHaveText('10'); await expect(row.locator('td').nth(2)).toHaveText('1');
  await other.close();
});

test('两个标签页并发累计战绩不丢局数和水果', async ({ page, context }): Promise<void> => {
  await openGame(page); const other = await context.newPage(); await openGame(other);
  await Promise.all([page, other].map(async (target: Page): Promise<void> => {
    await target.evaluate(async (): Promise<void> => {
      const { updateSave, defaultSave } = await import('/src/storage.ts');
      const current = defaultSave();
      await Promise.all(Array.from({ length: 10 }, async (): Promise<void> => {
        await updateSave(current, (latest: ReturnType<typeof defaultSave>): void => {
          latest.records.zen.rounds++; latest.totalFruit += 3; latest.records.zen.score = 45;
        });
      }));
    });
  }));
  await page.reload(); await page.getByRole('button', { name: /我的战绩/ }).click();
  await expect(page.getByRole('dialog')).toContainText('60 枚水果');
  const row = page.getByRole('row').filter({ hasText: '禅意模式' });
  await expect(row.locator('td').nth(0)).toHaveText('45'); await expect(row.locator('td').nth(2)).toHaveText('20');
  await other.close();
});

test('旧存档暂时不可读时保留迁移机会，恢复后合并当前对局一次', async ({ page }): Promise<void> => {
  await page.addInitScript((): void => {
    const key = 'fruit-dojo-save-v1';
    localStorage.setItem(key, JSON.stringify({ version: 1, totalFruit: 12, settings: { sound: false, particles: false }, records: { classic: { rounds: 4, score: 30, combo: 2 } } }));
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name: string): string | null {
      if (name === key && this === localStorage) throw new DOMException('Legacy read denied', 'SecurityError');
      return original.call(this, name);
    };
    Object.assign(window, { restoreLegacyRead: (): void => { Storage.prototype.getItem = original; } });
  });
  const warnings: string[] = [];
  page.on('console', (message): void => { if (message.type() === 'warning') warnings.push(message.text()); });
  await openGame(page);
  await expect(page.locator('#toast')).toContainText('旧战绩暂时无法读取');
  await page.getByRole('button', { name: '关闭音效' }).click();
  await page.getByRole('button', { name: '开启音效' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    game.session.slice(); game.session.bomb();
  });
  await page.getByRole('button', { name: '返回道场', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: /我的战绩/ }).click();
  await expect(page.getByRole('dialog')).toContainText('1 枚水果');
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  expect(warnings.some((text: string): boolean => text.includes('Legacy read denied'))).toBe(true);
  await page.evaluate((): void => (window as Window & { restoreLegacyRead: () => void }).restoreLegacyRead());
  await page.getByRole('button', { name: /我的战绩/ }).click();
  await expect(page.getByRole('dialog')).toContainText('13 枚水果');
  await expect(page.getByRole('row').filter({ hasText: '经典模式' }).locator('td').last()).toHaveText('5');
  await page.reload();
  await page.getByRole('button', { name: /我的战绩/ }).click();
  await expect(page.getByRole('dialog')).toContainText('13 枚水果');
  const settings = await page.evaluate(async () => {
    const { defaultSave, updateSave } = await import('/src/storage.ts'); const current = defaultSave();
    await updateSave(current, (): void => {}); return current.settings;
  });
  expect(settings).toMatchObject({ sound: true, particles: false });
  await expect(page.getByRole('row').filter({ hasText: '经典模式' }).locator('td').first()).toHaveText('30');
  await expect(page.getByRole('row').filter({ hasText: '经典模式' }).locator('td').last()).toHaveText('5');
});

test('旧存档迁移且存储失败恢复后保留每一局', async ({ page }): Promise<void> => {
  await page.goto('/');
  await page.evaluate(async (): Promise<void> => {
    const { defaultSave } = await import('/src/storage.ts'); const legacy = defaultSave();
    legacy.records.arcade = { score: 30, combo: 2, rounds: 4 }; legacy.totalFruit = 12;
    localStorage.setItem('fruit-dojo-save-v1', JSON.stringify(legacy));
    await new Promise<void>((resolve, reject): void => {
      const request = indexedDB.deleteDatabase('fruit-dojo'); request.onsuccess = (): void => resolve(); request.onerror = (): void => reject(request.error);
    });
  });
  await page.reload(); await page.getByRole('button', { name: /我的战绩/ }).click();
  await expect(page.getByRole('row').filter({ hasText: '街机模式' }).locator('td').last()).toHaveText('4');
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.evaluate(async (): Promise<void> => {
    const { defaultSave, updateSave } = await import('/src/storage.ts'); const current = defaultSave();
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = (): never => { throw new DOMException('Storage full', 'QuotaExceededError'); };
    try {
      for (let index = 0; index < 2; index++) {
        const success = await updateSave(current, (latest: ReturnType<typeof defaultSave>): void => { latest.records.arcade.rounds++; latest.totalFruit += 3; });
        if (success) throw new Error('A rejected database write must report failure');
      }
    } finally { IDBObjectStore.prototype.put = original; }
    await updateSave(current, (latest: ReturnType<typeof defaultSave>): void => { latest.settings.sound = false; });
  });
  await page.reload(); await expect(page.getByRole('button', { name: '开启音效' })).toBeVisible();
  await page.getByRole('button', { name: /我的战绩/ }).click();
  const row = page.getByRole('row').filter({ hasText: '街机模式' });
  await expect(row.locator('td').nth(0)).toHaveText('30'); await expect(row.locator('td').last()).toHaveText('6');
  await expect(page.getByRole('dialog')).toContainText('18 枚水果');
});

test('横屏手机完整展示入口，模式和开始按钮不与底栏重叠', async ({ page }): Promise<void> => {
  await page.setViewportSize({ width: 568, height: 320 }); await openGame(page);
  for (const selector of ['#records', '#help', '#install', '#start']) {
    await expect(page.locator(selector)).toBeInViewport();
    const box = await page.locator(selector).boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(320);
  }
  const controls = await page.locator('.menu-controls').boundingBox();
  const footer = await page.locator('.menu-bottom').boundingBox();
  expect(controls!.y + controls!.height).toBeLessThanOrEqual(footer!.y);
  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.getByRole('button', { name: '暂停游戏' }).click();
  const dialogBox = await page.locator('#dialog').boundingBox();
  for (const selector of ['#resume', '#restart', '#return']) {
    const actionBox = await page.locator(selector).boundingBox();
    expect(actionBox!.y + actionBox!.height).toBeLessThanOrEqual(dialogBox!.y + dialogBox!.height);
  }
  expect(await page.evaluate((): boolean => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('竖屏展示方向引导且不能关闭，横屏后可正常开局', async ({ page }): Promise<void> => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/');
  const gate = page.locator('#orientation-gate');
  await expect(gate).toBeVisible();
  await expect(gate.getByRole('heading')).toHaveText('横过来，开切！');
  await page.keyboard.press('Escape'); await expect(gate).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.locator('#hud')).toBeHidden();
  await page.setViewportSize({ width: 844, height: 390 }); await expect(gate).not.toBeVisible();
  await page.getByRole('button', { name: '自由切果', exact: true }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await expect(page.locator('#hud')).toBeVisible();
});

test('对局旋转至竖屏自动暂停，横屏后主动继续且不丢分', async ({ page }): Promise<void> => {
  await openGame(page); await page.getByText('禅意模式', { exact: true }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    game.session.slice();
  });
  await expect(page.locator('#score')).toHaveText('10');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#orientation-gate')).toBeVisible();
  const time = await page.locator('#round-limit').textContent(); await page.waitForTimeout(500);
  expect(await page.locator('#round-limit').textContent()).toBe(time);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('#orientation-gate')).not.toBeVisible();
  await expect(page.getByRole('button', { name: '继续游戏' })).toBeVisible();
  await page.getByRole('button', { name: '继续游戏' }).click();
  await expect(page.locator('#dialog')).not.toBeVisible(); await expect(page.locator('#score')).toHaveText('10');
});


test('水果入口支持点击和方向键选择，减少动态时布局稳定', async ({ page }): Promise<void> => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await openGame(page);
  await page.locator('[data-fruit="orange"]').click();
  await expect(page.getByRole('radio', { name: /街机模式/ })).toBeChecked();
  await page.getByRole('radio', { name: /街机模式/ }).focus(); await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: /禅意模式/ })).toBeChecked();
  await expect(page.locator('#mode-description')).toContainText('90 秒');
  await page.getByRole('button', { name: '开始游戏' }).click();
  await expect(page.locator('#round-mode')).toHaveText('禅意模式');
});

// 通过界面恢复验证准备阶段和真实对局分离，避免应用切换后后台自动出刀。
test('恢复倒计时冻结游戏和道具，失焦取消，三秒后可继续', async ({ page }): Promise<void> => {
  await openGame(page); await page.getByText('街机模式', { exact: true }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    game.session.activate('double');
  });
  await page.getByRole('button', { name: '暂停游戏' }).click();
  const before = await page.evaluate(async (): Promise<number[]> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    return [game.session.elapsed, game.session.effects.double];
  });
  await page.getByRole('button', { name: '继续游戏' }).click();
  await expect(page.locator('#resume-countdown')).toBeVisible(); await page.waitForTimeout(300);
  const after = await page.evaluate(async (): Promise<number[]> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    return [game.session.elapsed, game.session.effects.double];
  });
  expect(after).toEqual(before);
  await page.evaluate((): void => { window.dispatchEvent(new Event('blur')); });
  await expect(page.locator('#resume-countdown')).toBeHidden();
  await page.getByRole('button', { name: '继续游戏' }).click();
  await expect(page.locator('#resume-countdown')).toBeHidden({ timeout: 5000 });
  expect(await page.evaluate(async (): Promise<string> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src); return game.session.phase;
  })).toBe('playing');
});

test('完成对局解锁成就且刷新保留，空状态进度可读取', async ({ page }): Promise<void> => {
  await openGame(page); await page.getByRole('button', { name: /成就/ }).click();
  await expect(page.locator('.achievement-row')).toHaveCount(6);
  await expect(page.getByRole('progressbar', { name: '初入道场进度' })).toHaveAttribute('value', '0');
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src); game.session.bomb();
  });
  await expect(page.locator('.result-unlocks')).toContainText('初入道场');
  await page.reload(); await expect(page.locator('#achievement-count')).toHaveText('1 / 6');
  await page.getByRole('button', { name: /成就/ }).click();
  await expect(page.locator('.achievement-row').filter({ hasText: '初入道场' })).toContainText('已达成');
});

test('真实特殊果切割显示道具状态，玩法解释可找到，时间进度可读取', async ({ page }): Promise<void> => {
  await openGame(page); await page.getByText('街机模式', { exact: true }).click();
  await expect(page.locator('#mode-features')).toContainText('双倍特殊果');
  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    cancelAnimationFrame(game.frameId);
    game.fruits = [{ id: 1, x: 240, y: 200, kind: 'orange', power: 'double', radius: 30, vx: 0, vy: 0, spin: 0, rotation: 0 }];
  });
  await page.mouse.move(180, 200); await page.mouse.down(); await page.mouse.move(300, 200); await page.mouse.up();
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src); game.frame(performance.now());
  });
  await expect(page.locator('#score')).toHaveText('20');
  await expect(page.locator('#power-status')).toContainText('双倍');
  await expect(page.getByRole('progressbar', { name: '本局剩余时间' })).toBeVisible();
  await page.getByRole('button', { name: '暂停游戏' }).click(); await page.getByRole('button', { name: '返回道场' }).click();
  await page.getByRole('button', { name: '玩法', exact: true }).click();
  await expect(page.locator('.power-guide')).toContainText('不会移除已经飞出的炸弹');
});

// 设置浮层会接管暂停状态，不允许先前的恢复计时器穿透弹窗。
test('恢复准备中打开设置会取消倒计时，关闭后重新准备', async ({ page }): Promise<void> => {
  await page.setViewportSize({ width: 1024, height: 768 }); await openGame(page);
  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.getByRole('button', { name: '暂停游戏' }).click();
  await page.getByRole('button', { name: '继续游戏' }).click();
  await page.getByRole('button', { name: '游戏设置' }).click();
  await expect(page.locator('#resume-countdown')).toBeHidden();
  await page.waitForTimeout(3100);
  expect(await page.evaluate(async (): Promise<string> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src); return game.session.phase;
  })).toBe('paused');
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.locator('#resume-countdown')).toBeVisible();
});

/** 从默认修行入口开始一关，等待真实准备倒计时结束。 */
async function startJourney(page: Page): Promise<void> {
  await page.getByRole('button', { name: '开始修行', exact: true }).click();
  await expect(page.locator('#level-ready')).toBeVisible();
  await expect(page.locator('#level-ready')).toBeHidden({ timeout: 5000 });
}

test('前关记录缺失时仍能重玩已通关的关卡', async ({ page }): Promise<void> => {
  await page.addInitScript((): void => {
    localStorage.setItem('fruit-dojo-save-v1', JSON.stringify({
      version: 1, journey: {
        'bamboo-2': { stars: 2, score: 300, combo: 3, attempts: 1 },
        'bamboo-4': { stars: 0, score: 10, combo: 1, attempts: 1 },
      },
    }));
  });
  await page.goto('/');
  await expect(page.locator('#journey-stars')).toHaveText('2 / 36 星');
  await expect(page.locator('[data-level="bamboo-4"]')).toHaveAccessibleName(/待解锁/);
  await expect(page.locator('[data-level="bamboo-3"]')).toHaveAccessibleName(/0 星/);
  await page.locator('[data-level="bamboo-2"]').click();
  await page.getByRole('button', { name: '再战此关', exact: true }).click({ timeout: 3000 });
  await expect(page.locator('#ready-name')).toHaveText('连成一线');
});

for (const progress of [0, 1, 3]) {
  const complete = progress > 0;
  test(`末关结算按实际星级判断全部通关，前十一关星级=${progress}`, async ({ page }): Promise<void> => {
    await page.goto('/');
    await expect(page.locator('#app')).not.toHaveAttribute('inert', '');
    await page.evaluate(async (stars: number): Promise<void> => {
      const { updateSave, defaultSave } = await import('/src/storage.ts');
      const { LEVELS } = await import('/src/game/levels.ts');
      await updateSave(defaultSave(), (save: ReturnType<typeof defaultSave>): void => {
        for (const level of LEVELS.slice(0, -1)) {
          save.journey[level.id] = { stars: stars || (level.id === 'moon-3' ? 1 : 0), score: stars === 3 ? 1600 : 800, combo: 5, attempts: 1 };
        }
      });
    }, progress);
    await page.reload();
    await expect(page.locator('#journey-progress')).toHaveText(complete ? '11 / 12' : '1 / 12');
    await page.locator('[data-chapter="2"]').click();
    await page.locator('[data-level="moon-4"]').click();
    await startJourney(page);
    await page.evaluate(async (full: boolean): Promise<void> => {
      const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
      if (full) game.session.activate('double');
      for (let index = 0; index < (full ? 90 : 60); index++) game.session.slice();
      game.session.combo(5); game.session.tick(45);
    }, progress === 3);
    await expect(page.locator('#journey-progress')).toHaveText(complete ? '12 / 12' : '2 / 12');
    await expect(page.locator('#dialog-title')).toHaveText(complete ? '十二关，出师。' : '这一程，过关。');
    await expect(page.locator('.objective-result')).toContainText('触雷次数');
    if (progress === 3) await expect(page.locator('.result-unlocks')).toContainText('36 颗星已集齐');
    if (progress === 1) await expect(page.locator('.result-unlocks')).toContainText('收集更多星星');
    await expect(page.locator('.result-unlocks')).toContainText(complete ? '全部关卡已通过' : '每一次出刀');
    await page.locator('#return').click();
    await page.setViewportSize({ width: 568, height: 320 });
    await page.locator('#records').click();
    const table = page.getByRole('table', { name: '修行关卡' });
    // 零星也有结算记录，表格总数与通关数量分别核对。
    await expect(table.locator('tbody tr')).toHaveCount(12);
    await expect(table.locator('thead th').first()).toHaveText('关卡 · 12 关');
    await page.locator('#dialog').evaluate(node => { node.scrollTop = node.scrollHeight; });
    const title = await page.locator('.dialog-header').boundingBox();
    const columns = await table.locator('thead').boundingBox();
    const last = await table.locator('tbody tr').last().boundingBox();
    expect(columns!.y).toBeGreaterThanOrEqual(title!.y + title!.height);
    expect(columns!.y + columns!.height).toBeLessThanOrEqual(last!.y);
  });
}

test('修行首页按章节展示锁定关卡，小横屏完整显示目标与详情', async ({ page }): Promise<void> => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/'); await expect(page.locator('#app')).not.toHaveAttribute('inert', '');
  await expect(page.locator('#journey-panel')).toBeVisible();
  await expect(page.locator('.level-node')).toHaveCount(4);
  await expect(page.locator('#journey-progress')).toHaveText('0 / 12');
  await page.getByRole('button', { name: /第 2 关 连成一线/ }).click();
  await expect(page.locator('#start-level')).toBeDisabled();
  await page.getByRole('button', { name: '关卡详情' }).click();
  await expect(page.locator('#dialog')).toContainText('达成 3 连斩');
  await expect(page.locator('#dialog')).toContainText('420 分且无触雷');
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: /第 1 关 第一刀/ }).click();
  const footer = await page.locator('.menu-bottom').boundingBox();
  for (const selector of ['#start-level', '#level-info', '#armory']) {
    const box = await page.locator(selector).boundingBox(); expect(box!.y + box!.height).toBeLessThanOrEqual(footer!.y);
  }
  await page.getByRole('button', { name: /^月林/ }).click();
  await expect(page.locator('#level-map')).toContainText('出师一刀');
  await expect(page.locator('#start-level')).toBeDisabled();
});

test('关卡使用真实指针切果，局内目标更新且暂停冻结波次', async ({ page, isMobile }): Promise<void> => {
  const errors = await openGameWithFrameClock(page); await page.getByRole('button', { name: '修行之路', exact: true }).click();
  await page.getByRole('button', { name: '开始修行', exact: true }).click();
  await expect(page.locator('#level-ready')).toBeVisible();
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  await expect(page.locator('#cut-example')).toBeInViewport();
  await expect(page.locator(coarse ? '#first-cut .touch-hint' : '#first-cut .desktop-hint')).toBeVisible();
  await page.clock.fastForward(3000);
  await expect(page.locator('#level-ready')).toBeHidden(); await expect(page.locator('#level-hud-name')).toHaveText('竹庭 · 第一刀');
  await expect(page.locator('#level-objectives')).not.toContainText('触雷');
  if (isMobile && page.viewportSize()!.height <= 420) {
    const hud = await page.locator('#level-hud').boundingBox();
    expect(hud!.y + hud!.height).toBeLessThan(page.viewportSize()!.height * 0.23);
  }
  const fruit = await flyingFruit(page);
  if (isMobile) await page.touchscreen.tap(fruit.x, fruit.y);
  else { await page.mouse.move(fruit.x - 45, fruit.y); await page.mouse.down(); await page.mouse.move(fruit.x + 45, fruit.y, { steps: 3 }); await page.mouse.up(); }
  await page.clock.resume();
  await expect.poll(async (): Promise<number> => Number(await page.locator('#score').textContent())).toBeGreaterThanOrEqual(10);
  await expect(page.locator('#level-objectives')).not.toContainText('水果 0 / 12');
  await page.getByRole('button', { name: '暂停游戏' }).click();
  const before = await page.locator('#wave-status').textContent(); await page.waitForTimeout(250);
  expect(await page.locator('#wave-status').textContent()).toBe(before); expect(errors).toEqual([]);
});

test('关卡通关保存星级、开放下一关并与自由模式战绩独立', async ({ page }): Promise<void> => {
  await page.goto('/'); await expect(page.locator('#app')).not.toHaveAttribute('inert', ''); await startJourney(page);
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    for (let index = 0; index < 12; index++) game.session.slice();
    game.session.miss(); game.session.combo(3); game.session.tick(24);
  });
  await expect(page.locator('#dialog')).toContainText('这一程，过关。');
  await expect(page.getByLabel('本局 1 星')).toBeVisible();
  await expect(page.locator('.objective-result')).toContainText('漏掉水果');
  await expect(page.locator('.objective-result strong').last()).toHaveText('1 枚');
  await expect(page.locator('.result-unlocks')).toContainText('霜月');
  await expect(page.locator('.result-unlocks')).toContainText('初入道场');
  await page.getByRole('button', { name: '下一关', exact: true }).click();
  await expect(page.locator('#ready-name')).toHaveText('连成一线');
  await expect(page.locator('#first-cut')).toBeHidden();
  await expect(page.locator('#ready-tip')).toContainText('一次划过');
  await page.reload(); await expect(page.locator('#journey-progress')).toHaveText('1 / 12');
  await expect(page.locator('[data-level="bamboo-2"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#best-preview')).toHaveText('本关未挑战');
  await page.locator('[data-level="bamboo-1"]').click();
  await expect(page.locator('#best-preview')).toHaveText('本关最佳 135 分');
  await page.locator('#nav-free').click();
  await expect(page.locator('#best-preview')).toHaveText('未留纪录');
  await page.locator('#nav-journey').click();
  await expect(page.locator('#best-preview')).toHaveText('本关最佳 135 分');
  await page.getByRole('button', { name: /我的战绩/ }).click();
  await expect(page.getByRole('row').filter({ hasText: '街机模式' }).locator('td').last()).toHaveText('0');
  await expect(page.getByRole('table', { name: '修行关卡' })).toContainText('第一刀');
  await expect(page.locator('.journey-record-table thead th').first()).toHaveText('关卡 · 1 关');
  await expect(page.locator('#dialog')).toContainText('12 枚水果');
});

for (const key of ['Escape', 'Space']) {
  test(`开局准备期间按 ${key} 会暂停修行并取消自动开局`, async ({ page }): Promise<void> => {
    await page.clock.install();
    await page.goto('/');
    await page.getByRole('button', { name: '开始修行', exact: true }).click();
    await expect(page.locator('#level-ready')).toBeVisible();
    await page.keyboard.press(key);
    await expect(page.getByRole('button', { name: '继续游戏' })).toBeVisible({ timeout: 1500 });
    await page.clock.fastForward(4000);
    const phase = await page.evaluate(async (): Promise<string> => {
      const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
      return game.session.phase;
    });
    expect(phase).toBe('paused');
    await expect(page.locator('#level-ready')).toBeHidden();
  });
}

test('未达目标不会开放下一关，开局准备失焦后不会后台恢复', async ({ page }): Promise<void> => {
  await page.goto('/'); await expect(page.locator('#app')).not.toHaveAttribute('inert', '');
  await page.getByRole('button', { name: '开始修行', exact: true }).click();
  await page.evaluate((): void => { window.dispatchEvent(new Event('blur')); });
  await expect(page.locator('#level-ready')).toBeHidden();
  await page.waitForTimeout(3100);
  await expect(page.getByRole('button', { name: '继续游戏' })).toBeVisible();
  await page.getByRole('button', { name: '继续游戏' }).click();
  await expect(page.locator('#resume-countdown')).toBeHidden({ timeout: 5000 });
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src); game.session.tick(24);
  });
  await expect(page.getByLabel('本局 0 星')).toBeVisible();
  await expect(page.locator('.level-result-review')).toContainText('还差 12 枚水果');
  await page.getByRole('button', { name: '修行路线', exact: true }).click();
  await page.getByRole('button', { name: /第 2 关 连成一线/ }).click();
  await expect(page.locator('#start-level')).toBeDisabled();
});

test('关卡存储失败如实展示，原始错误可诊断且恢复后次数不重复', async ({ page }): Promise<void> => {
  const warnings: string[] = []; page.on('console', (message): void => { if (message.type() === 'warning') warnings.push(message.text()); });
  await page.goto('/'); await expect(page.locator('#app')).not.toHaveAttribute('inert', ''); await startJourney(page);
  await page.evaluate(async (): Promise<void> => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore['put']>): IDBRequest<IDBValidKey> {
      IDBObjectStore.prototype.put = original; void args; throw new DOMException('Journey quota probe', 'QuotaExceededError');
    };
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    for (let index = 0; index < 12; index++) game.session.slice(); game.session.tick(24);
  });
  await expect(page.locator('#dialog')).toContainText('保存失败，进度暂存于当前会话');
  expect(warnings.some((message: string): boolean => message.includes('Journey quota probe'))).toBe(true);
  await page.getByRole('button', { name: '修行路线', exact: true }).click();
  await expect(page.locator('[data-level="bamboo-1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#start-level')).toHaveText('再战此关');
  await expect(page.locator('[data-level="bamboo-2"]')).toHaveAccessibleName(/0 星/);
  await page.getByRole('button', { name: /我的战绩/ }).click(); await expect(page.locator('#app')).toHaveAttribute('aria-busy', 'false');
  await page.reload(); await expect(page.locator('#journey-progress')).toHaveText('1 / 12');
  const attempts = await page.evaluate(async (): Promise<number> => {
    const { defaultSave, updateSave } = await import('/src/storage.ts'); const save = defaultSave(); await updateSave(save, (): void => {}); return save.journey['bamboo-1'].attempts;
  });
  expect(attempts).toBe(1);
});

test('自由模式结算保留保存失败提示，恢复后只记一局', async ({ page }): Promise<void> => {
  await openGame(page); await page.locator('#start').click();
  await page.evaluate(async (): Promise<void> => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = (): never => {
      IDBObjectStore.prototype.put = original;
      throw new DOMException('Free play quota probe', 'QuotaExceededError');
    };
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    game.session.slice(); game.session.bomb();
  });
  await expect(page.locator('#dialog')).toContainText('保存失败，战绩暂存于当前会话');
  await page.locator('#return').click(); await page.locator('#records').click();
  await expect(page.locator('.record-table')).toBeVisible();
  await page.reload(); await page.locator('#records').click();
  const row = page.getByRole('row').filter({ hasText: '经典模式' });
  await expect(row.locator('td').first()).toHaveText('10');
  await expect(row.locator('td').last()).toHaveText('1');
});

test('横屏断点附近的关卡与自由模式操作均避开顶栏和底栏', async ({ page }): Promise<void> => {
  await openGame(page);
  for (const [width, height] of [[480, 270], [667, 280], [640, 351], [915, 375], [844, 421], [768, 521], [1024, 601], [1101, 768]]) {
    await page.setViewportSize({ width, height });
    for (const mode of ['journey', 'free']) {
      await page.locator('#nav-' + mode).click();
      const footer = await page.locator('.menu-bottom').boundingBox();
      const nav = await page.locator('#nav-free').boundingBox();
      for (const selector of ['#armory', mode === 'journey' ? '#start-level' : '#start']) {
        const box = await page.locator(selector).boundingBox();
        expect(box!.y + box!.height, selector + ' ' + height).toBeLessThanOrEqual(footer!.y);
      }
      if (mode === 'journey') {
        const goal = await page.locator('.level-goal').boundingBox();
        expect(goal!.y + goal!.height).toBeLessThanOrEqual(footer!.y);
      }
      const first = await page.locator(mode === 'journey' ? '.chapter-navigation' : '.mode-picker').boundingBox();
      expect(first!.y, mode + ' ' + height).toBeGreaterThanOrEqual(nav!.y + nav!.height);
    }
  }
});

test('Android 返回键优先处理对局和弹窗，主页交还系统', async ({ page }): Promise<void> => {
  await openGame(page);
  const back = (): Promise<boolean> => page.evaluate((): boolean =>
    document.dispatchEvent(new Event('dojo-back', { cancelable: true })));
  expect(await back()).toBe(true);
  await page.locator('#settings').click();
  expect(await back()).toBe(false);
  await expect(page.locator('#dialog')).toBeHidden();
  await page.locator('#start').click();
  expect(await back()).toBe(false);
  await expect(page.locator('#resume')).toBeVisible();
  expect(await back()).toBe(false);
  await expect(page.locator('#resume-countdown')).toBeVisible();
  expect(await back()).toBe(false);
  await page.locator('#return').click();
  expect(await back()).toBe(true);
  await page.locator('#nav-journey').click();
  await page.locator('#start-level').click();
  expect(await back()).toBe(false);
  await expect(page.locator('#resume')).toBeVisible();
});

test('修行道具计时避开果阵入口、目标与暂停提示', async ({ page }): Promise<void> => {
  await openGame(page);
  await page.locator('#start').click();
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    const { LEVELS } = await import('/src/game/levels.ts');
    game.start('arcade', LEVELS[11]);
    for (const power of game.session.level.powers) game.session.activate(power);
    game.callbacks.update(game.session);
    game.pause();
  });
  for (const [width, height] of [[915, 412], [568, 320], [480, 270], [1024, 521], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    const powers = await page.locator('#power-status').boundingBox();
    await expect(page.locator('.power-chip')).toHaveCount(3);
    expect(powers!.y + powers!.height).toBeLessThan(height / 2);
    for (const selector of ['#level-objectives', '#pause', '.pause-hint']) {
      const other = await page.locator(selector).boundingBox();
      if (other) expect(powers!.y >= other.y + other.height || powers!.x + powers!.width <= other.x ||
        powers!.x >= other.x + other.width, selector + ' ' + width).toBe(true);
    }
  }
});

test('短屏滚动长弹窗后关闭按钮仍可用，新弹窗从顶部开始', async ({ page }): Promise<void> => {
  await page.setViewportSize({ width: 568, height: 320 });
  await openGame(page);
  const dialog = page.locator('#dialog');
  for (const id of ['help', 'settings', 'achievements', 'records', 'install']) {
    await page.locator('#' + id).click();
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((node) => node.scrollTop)).toBe(0);
    const visible = await dialog.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
      const button = node.querySelector('[data-close]')!;
      const rect = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    });
    expect(visible, id).toBe(true);
    if (id === 'settings') {
      await page.getByText('触感反馈', { exact: true }).click();
      await expect(page.locator('#setting-vibration')).not.toBeChecked();
    }
    await dialog.locator('[data-close]').click();
    await expect(dialog).toBeHidden();
  }
});

test('主存档不可用时明确区分未知历史和零战绩，恢复后移除提示', async ({ page }): Promise<void> => {
  await openGame(page);
  await page.evaluate(async (): Promise<void> => {
    const { defaultSave, updateSave } = await import('/src/storage.ts');
    await updateSave(defaultSave(), save => { save.records.zen = { score: 80, combo: 2, rounds: 4 }; });
  });
  await page.addInitScript((): void => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = (): never => { throw new DOMException('Denied', 'SecurityError'); };
    Object.assign(window, { restoreDatabase: (): void => { IDBFactory.prototype.open = open; } });
  });
  await page.reload();
  await page.locator('#records').click();
  await expect(page.locator('.storage-warning')).toContainText('存档失败');
  await expect(page.locator('#dialog')).toContainText('暂时无法确认历史战绩');
  await expect(page.locator('.record-table td').first()).toHaveText('—');
  await page.locator('[data-close]').click();
  await page.locator('#settings').click();
  await page.getByText('果汁特效', { exact: true }).click();
  await expect(page.locator('.storage-warning')).toBeInViewport();
  await page.evaluate((): void => (window as Window & { restoreDatabase: () => void }).restoreDatabase());
  await page.locator('[data-close]').click();
  await page.locator('#records').click();
  await expect(page.locator('.record-table tbody tr').last().locator('td')).toHaveText(['80', '2', '4']);
  await expect(page.locator('.storage-warning')).toBeHidden();
  await expect(page.locator('.record-table td').first()).toHaveText('0');
});

test('达成双目标后按实际分差追星，触雷后明确二星上限和原因', async ({ page }): Promise<void> => {
  await openGame(page);
  await page.locator('#start').click();
  await page.evaluate(async () => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    const { LEVELS } = await import('/src/game/levels.ts');
    game.start('arcade', LEVELS[3]);
    for (let i = 0; i < 26; i++) game.session.slice();
  });
  const label = page.locator('#score-label');
  await expect(label).toHaveText('本局得分');
  for (const [action, text] of [['combo', '二星差 155 分'], ['score', '三星差 145 分'], ['score', '守住三星'], ['bomb', '触雷 · 最高二星']]) {
    await page.evaluate(async (operation: string) => {
      const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
      if (operation === 'combo') game.session.combo(3);
      if (operation === 'score') for (let i = 0; i < 18; i++) game.session.slice();
      if (operation === 'bomb') game.session.bomb();
    }, action);
    await expect(label).toHaveText(text);
  }
  await page.evaluate(async () => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    game.session.tick(32);
  });
  await expect(page.locator('.level-result-review')).toContainText('分数已达三星线，本局因触雷获得二星');
});

test('已结算关卡可主动结束准备，旧倒计时不穿透后续暂停', async ({ page }): Promise<void> => {
  await page.clock.install();
  await page.goto('/');
  await page.locator('#start-level').click();
  await expect(page.locator('#ready-skip')).toBeHidden();
  await page.clock.fastForward(3100);
  await page.evaluate(async (): Promise<void> => {
    const { game } = await import(document.querySelector<HTMLScriptElement>('script[src*="/src/main.ts"]')!.src);
    game.session.tick(24);
  });
  await page.locator('#level-next').click();
  await expect(page.locator('#ready-skip')).toBeInViewport();
  await page.locator('#ready-skip').click();
  await expect(page.locator('#level-ready')).toBeHidden();
  await expect(page.locator('#game')).toBeFocused();
  await page.locator('#pause').click();
  await page.clock.fastForward(4000);
  await expect(page.locator('#resume')).toBeVisible();
  await page.locator('#resume').click();
  await expect(page.locator('#resume-countdown')).toBeVisible();
  await expect(page.locator('#ready-skip')).toBeHidden();
});
