/** 资产总览真实浏览器交互契约（14 条）：按需运行。
 * 覆盖：触发三态（hover→click 升级、pinned 稳定）、五个显式关闭入口、
 * 跨宿主重绘保持、画布 iframe 遮罩、resize 重定位、键盘焦点、小屏下钻与控制台零错误。
 *
 * 运行：node platform/frontend/evidence/browser-contracts/overview.contract.ts
 * 前置：本地预览在 127.0.0.1:4321（固定端口，不新开），系统 Chrome 或 KAIWU_CHROME 可用。
 * 这是受控底座回归：涉及 trigger-contract、cascade-dropdown、tabs 或总览宿主接线的改动，由改动方按需运行。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';

const CHROME = process.env.KAIWU_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TARGET = process.env.KAIWU_PREVIEW_URL ?? 'http://127.0.0.1:4321/#/assets.catalog?view=overview';

if (!fs.existsSync(CHROME)) {
  console.error(`找不到浏览器：${CHROME}（可用 KAIWU_CHROME 指定）`);
  process.exit(1);
}

const results: Array<{ name: string; ok: boolean; error?: string }> = [];

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(6000);
const errors: string[] = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

const reset = async (): Promise<void> => {
  await page.goto('about:blank');
  await page.goto(TARGET, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-aw-ov-root]');
  await page.waitForTimeout(1000);
};

const state = (): Promise<{
  hidden: boolean | null;
  mode: string | null;
  start: string | null;
  drill: string | null;
  shield: boolean;
  intent: unknown;
  url: string;
  rect: { x: number; y: number; w: number; h: number } | null;
}> => page.evaluate(() => {
  const r = document.querySelector('[data-kw-cdrop]') as HTMLElement | null;
  return {
    hidden: r ? r.hidden !== false : null,
    mode: r ? r.getAttribute('data-kw-cdrop-mode') ?? 'closed' : null,
    start: r ? r.getAttribute('data-kw-cdrop-start') : null,
    drill: r ? r.getAttribute('data-kw-cdrop-drill') : null,
    shield: !!document.querySelector('[data-kw-cdrop-shield]'),
    intent: (window as unknown as { __kwCdropIntent?: unknown }).__kwCdropIntent ?? null,
    url: location.hash,
    rect: r && !r.hidden ? (() => { const b = r.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; })() : null,
  };
});

const trigger = (lvl: number) => page.locator(`[data-kw-cdrop-trigger][data-kw-cdrop-level="${lvl}"]`);

const record = async (name: string, fn: () => Promise<void>): Promise<void> => {
  try {
    await fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, error: String(e).slice(0, 400) });
    throw e;
  }
};

try {
  await reset();

  await record('P1 hover→click 同触发器升级 pinned', async () => {
    await trigger(1).hover();
    await page.waitForTimeout(260);
    let s = await state();
    assert.equal(s.hidden, false);
    assert.equal(s.mode, 'hover');
    await trigger(1).click();
    await page.waitForTimeout(150);
    s = await state();
    assert.equal(s.hidden, false, 'hover 已开时点击不应收起');
    assert.equal(s.mode, 'pinned');
  });

  await record('P12 pinned 再点同触发器显式收起', async () => {
    await trigger(1).click();
    await page.waitForTimeout(150);
    const s = await state();
    assert.equal(s.hidden, true);
    assert.equal(s.mode, 'closed');
  });

  await record('P2 点已选页签开关', async () => {
    const tab = page.locator('.aw-ov-row[data-aw-ov-row="1"] .kw-tabs__tab[aria-selected="true"]');
    await tab.click();
    await page.waitForTimeout(150);
    let s = await state();
    assert.equal(s.hidden, false);
    assert.equal(s.mode, 'pinned');
    await tab.click();
    await page.waitForTimeout(150);
    s = await state();
    assert.equal(s.hidden, true);
  });

  await record('P3 点击候选项确认并写 URL', async () => {
    await trigger(1).click();
    await page.waitForTimeout(150);
    await page.locator('[data-kw-cdrop-col="1"] .kw-cdrop__item').nth(1).click();
    await page.waitForTimeout(700);
    const s = await state();
    assert.equal(s.hidden, true);
    assert.match(s.url, /facet=slot/);
  });

  await reset();
  await record('P4 hover 态离开自动收起', async () => {
    await trigger(1).hover();
    await page.waitForTimeout(260);
    assert.equal((await state()).mode, 'hover');
    await page.mouse.move(800, 700);
    await page.waitForTimeout(600);
    assert.equal((await state()).hidden, true);
  });

  await record('P5 pinned 态离开保持打开', async () => {
    await trigger(1).click();
    await page.waitForTimeout(150);
    assert.equal((await state()).mode, 'pinned');
    await page.mouse.move(800, 700);
    await page.waitForTimeout(700);
    const s = await state();
    assert.equal(s.hidden, false);
    assert.equal(s.mode, 'pinned');
  });

  await record('P6 pinned 跨宿主异步重绘保持', async () => {
    const before = await state();
    assert.equal(before.hidden, false);
    const tab = page.locator('.aw-ov-row[data-aw-ov-row="1"] .kw-tabs__tab[aria-selected="false"]').first();
    await tab.click();
    await page.waitForTimeout(700);
    const s = await state();
    assert.equal(s.hidden, false, 'pinned 态切换横向页签不应收起');
    assert.equal(s.mode, 'pinned');
    assert.notEqual(s.url, before.url);
  });

  await record('P7 点击画布 iframe 区域由遮罩关闭', async () => {
    assert.equal((await state()).shield, true);
    await page.mouse.click(800, 700);
    await page.waitForTimeout(200);
    const s = await state();
    assert.equal(s.hidden, true);
    assert.equal(s.shield, false);
  });

  await record('P8 resize 只重定位不收起', async () => {
    await trigger(1).click();
    await page.waitForTimeout(150);
    const before = await state();
    assert.equal(before.hidden, false);
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.waitForTimeout(400);
    const after = await state();
    assert.equal(after.hidden, false);
    assert.equal(after.mode, 'pinned');
    assert.ok(after.rect && after.rect.w <= 1200);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(250);
  });

  await record('P9 Esc 关闭', async () => {
    await trigger(1).click();
    await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    assert.equal((await state()).hidden, true);
  });

  await record('P10 点击浮层外主文档关闭', async () => {
    await trigger(1).click();
    await page.waitForTimeout(150);
    const s = await state();
    assert.ok(s.rect);
    const x = Math.min(1400, s.rect.x + s.rect.w + 60);
    const y = Math.min(880, s.rect.y + s.rect.h + 20);
    await page.mouse.click(x, y);
    await page.waitForTimeout(200);
    assert.equal((await state()).hidden, true);
  });

  await record('P11 hover 态切另一触发器切换并钉住', async () => {
    await trigger(1).hover();
    await page.waitForTimeout(260);
    assert.equal((await state()).mode, 'hover');
    await trigger(0).click();
    await page.waitForTimeout(150);
    const s = await state();
    assert.equal(s.hidden, false);
    assert.equal(s.mode, 'pinned');
    assert.equal(s.start, '0');
  });

  await record('P14 hover 预览只改子列不改 URL', async () => {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    await trigger(1).click();
    await page.waitForTimeout(150);
    const before = await state();
    await page.locator('[data-kw-cdrop-col="1"] .kw-cdrop__item').nth(2).hover();
    await page.waitForTimeout(350);
    const s = await state();
    assert.equal(s.hidden, false);
    assert.equal(s.url, before.url);
    const third = await page.locator('[data-kw-cdrop-col="2"] .kw-cdrop__text').allTextContents();
    assert.ok(third.some((t) => t.includes('侧栏') || t.includes('侧边')), '第三列应随预览切换：' + third.join(','));
  });

  await record('P13 小屏下钻与返回不误关', async () => {
    await page.setViewportSize({ width: 390, height: 900 });
    await reset();
    await trigger(1).click();
    await page.waitForTimeout(200);
    let s = await state();
    assert.equal(s.hidden, false);
    assert.equal(s.drill, '0');
    assert.equal(await page.locator('[data-kw-cdrop-back]').isHidden(), true, 'drill=0 返回按钮应隐藏');
    await page.locator('[data-kw-cdrop-col="1"] .kw-cdrop__item').nth(1).click();
    await page.waitForTimeout(200);
    s = await state();
    assert.equal(s.hidden, false);
    assert.equal(s.drill, '1');
    assert.equal(await page.locator('[data-kw-cdrop-back]').isVisible(), true);
    await page.locator('[data-kw-cdrop-back]').click();
    await page.waitForTimeout(200);
    s = await state();
    assert.equal(s.hidden, false);
    assert.equal(s.drill, '0');
    await page.locator('[data-kw-cdrop-col="1"] .kw-cdrop__item').nth(0).click();
    await page.waitForTimeout(200);
    await page.locator('[data-kw-cdrop-col="2"] .kw-cdrop__item').nth(1).click();
    await page.waitForTimeout(600);
    s = await state();
    assert.equal(s.hidden, true);
    assert.match(s.url, /facet=theme/);
  });

  assert.equal(errors.length, 0, '控制台错误：' + errors.join(' | '));
  console.log(JSON.stringify({ total: results.length, passed: results.filter((r) => r.ok).length, errors }, null, 2));
  await browser.close();
  process.exit(0);
} catch (e) {
  console.error('FAILED', e instanceof Error ? e.message : String(e));
  console.log(JSON.stringify({ total: results.length, passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok), errors }, null, 2));
  await browser.close();
  process.exit(1);
}
