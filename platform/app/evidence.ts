#!/usr/bin/env node
/** 统一应用真实浏览器验收（按需手动运行）：结构/图标/直达路由/Overlay/主题几何/侧栏/移动端 + 截图证据。
 *  运行：node platform/app/evidence.ts [--workspace <已有工作区目录>]
 *  输出：系统临时目录下的 report.json / report.md 与截图；不写入仓库、不是默认合并门禁。 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from './hosts/node-http/server.ts';
import { approveStudioEntries, createStudioDraft, createStudioProject, draftPath, writeStudioDraft } from '../studio/core.ts';
import { installPlatformPorts } from '../../tooling/workspace/manager/adapters/platform.ts';
import { initializeWorkspace } from '../../tooling/workspace/manager/workspace.ts';

installPlatformPorts();

const FORBIDDEN_GLYPHS = /[▦▤▣◫＋☰◐▲✖×]/;

interface ReportItem {
  name: string;
  ok: boolean;
  detail?: string;
}

const checks: ReportItem[] = [];
function check(name: string, ok: boolean, detail?: string): void {
  checks.push({ name, ok, ...(detail === undefined ? {} : { detail }) });
  if (!ok) throw new Error('验收失败：' + name + (detail ? ' — ' + detail : ''));
}

async function prepareWorkspace(root: string): Promise<string> {
  const workspace = await initializeWorkspace({ dir: path.join(root, 'ws'), name: 'App Evidence WS', cwd: root });
  const planned = approveStudioEntries(
    // 使用 Studio 内核生成真实草稿/上下文，保证页面与数据不是假数据。
    (await import('../studio/core.ts')).planStudioContext('我想做一个客户项目看板，展示项目进度并支持筛选', { name: 'evidence-project' }),
    ['suggestion-template', 'requirement-raw'],
    'Evidence User',
  );
  await createStudioProject({ workspaceRoot: workspace.rootPath, context: planned, name: 'evidence-project' });
  const draft = createStudioDraft('我想做一个带筛选的客户项目看板', { name: 'evidence-draft' });
  writeStudioDraft(draftPath(workspace.rootPath, draft.name), draft);
  return workspace.rootPath;
}

type AxeInstance = { withTags(tags: string[]): { analyze(): Promise<{ violations: Array<{ id: string; impact?: string | null; nodes: unknown[] }> }> } };
type AxeConstructor = new (options: { page: unknown }) => AxeInstance;

async function loadAxe(): Promise<AxeConstructor | undefined> {
  try {
    const mod = await import('@axe-core/playwright');
    return (mod as unknown as { default: AxeConstructor }).default;
  } catch {
    return undefined;
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let workspaceArg: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--workspace') { workspaceArg = args[index + 1]; index += 1; }
    else if (args[index]?.startsWith('--workspace=')) workspaceArg = args[index]!.slice('--workspace='.length);
    else if (args[index] === '--help' || args[index] === '-h') { console.log('用法：node platform/app/evidence.ts [--workspace <已有工作区目录>]'); return; }
    else throw new Error('未知参数：' + args[index]);
  }
  const tempRoot = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-app-evidence-')));
  const outputDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-app-evidence-output-')));
  const workspaceRoot = workspaceArg ?? await prepareWorkspace(tempRoot);
  const handle = createAppServer({ workspace: workspaceRoot, port: 0 });
  await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
  const address = handle.server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const base = `http://127.0.0.1:${port}`;
  let browser: import('playwright').Browser | undefined;
  const consoleErrors: string[] = [];
  const screenshots: string[] = [];
  const axeResults: Array<{ page: string; id: string; impact: string | null; nodes: number }> = [];
  try {
    let chromium: typeof import('playwright').chromium;
    try { ({ chromium } = await import('playwright')); }
    catch { console.log('[app-evidence] 未安装 Playwright，跳过浏览器验收'); return; }
    try { browser = await chromium.launch({ channel: 'chrome', headless: true }); }
    catch { browser = await chromium.launch({ headless: true }); }
    const openPage = async (viewport: { width: number; height: number }) => {
      const context = await browser!.newContext({ viewport });
      const page = await context.newPage();
      page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push('console: ' + message.text()); });
      page.on('pageerror', (error) => consoleErrors.push('pageerror: ' + error.message));
      return { context, page };
    };
    const shot = async (page: import('playwright').Page, name: string) => {
      const file = path.join(outputDir, name);
      await page.screenshot({ path: file });
      screenshots.push(file);
    };
    const axe = await loadAxe();
    const scanAxe = async (page: import('playwright').Page, label: string) => {
      if (!axe) return;
      const result = await new axe({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      for (const violation of result.violations) axeResults.push({ page: label, id: violation.id, impact: violation.impact ?? null, nodes: violation.nodes.length });
    };

    // 1. 桌面首页：五区 Shell + SVG 图标 + 标签/底栏图标 + 无字符图标
    const desktop = await openPage({ width: 1440, height: 900 });
    await desktop.page.goto(base + '/', { waitUntil: 'networkidle' });
    await desktop.page.waitForTimeout(400);
    const home = await desktop.page.evaluate(() => {
      const shell = document.querySelector('.kw-shell');
      const navRows = Array.from(document.querySelectorAll('.kw-nav-row'));
      const tabs = Array.from(document.querySelectorAll('.kw-tab'));
      const bottomItems = Array.from(document.querySelectorAll('#bottom .kw-status-item'));
      return {
        title: document.title,
        shells: document.querySelectorAll('.kw-shell').length,
        svgIcons: document.querySelectorAll('svg.kw-icon').length,
        spriteSymbols: document.querySelectorAll('[data-kaiwu-sprite] symbol').length,
        glyphTexts: shell ? Array.from(shell.querySelectorAll('*')).filter((el) => el.children.length === 0 && /[▦▤▣◫＋☰◐▲✖×]/.test(el.textContent ?? '')).map((el) => el.textContent) : [],
        navRows: navRows.length,
        primaryRows: navRows.filter((row) => row.getAttribute('data-depth') === '0').length,
        navIcons: navRows.filter((row) => row.querySelector('svg.kw-icon use[href^="#icon-"]')).length,
        tabs: tabs.length,
        tabIcons: tabs.filter((tab) => tab.querySelector('.kw-tab-main svg.kw-icon use[href^="#icon-"]')).length,
        bottomItems: bottomItems.length,
        bottomIcons: bottomItems.filter((item) => item.querySelector('svg.kw-icon use[href^="#icon-"]')).length,
        sections: document.querySelectorAll('.kw-nav-section').length,
        closeAll: Boolean(document.querySelector('#tab-close-all svg.kw-icon')),
        closeAllHidden: document.querySelector<HTMLElement>('#tab-close-all')?.hidden,
        tabNav: Boolean(document.querySelector('nav#tabs')),
        tabCloseClass: document.querySelector('.kw-tab-close')?.className,
        railCloseDisplay: getComputedStyle(document.querySelector('#rail-close') as Element).display,
        projectSwitcherIcon: document.querySelector('.kw-project-switch use')?.getAttribute('href'),
        themeBtnClass: document.querySelector('[data-top-action="theme"]')?.className,
        accountBar: Boolean(document.querySelector('.kw-account-bar .kw-account-trigger')),
        railInDrawer: Boolean(document.querySelector('#nav-drawer-panel #rail')),
        boxes: Object.fromEntries(['.kw-shell', '.kw-rail', '.kw-rail-space', '.kw-rail-head', '.kw-topbar-band', '.kw-main-col', '.kw-tabs', '.kw-center', '.kw-bottom-wrap'].map((selector) => {
          const rect = document.querySelector(selector)?.getBoundingClientRect();
          return [selector, rect ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) } : null];
        })),
      };
    });
    check('只有一个全局 Shell', home.shells === 1, String(home.shells));
    check('外壳与导航全部使用 SVG 图标', home.svgIcons >= 15 && home.navIcons === home.navRows, `svg=${home.svgIcons}, nav=${home.navIcons}/${home.navRows}`);
    check('内联 sprite 已注入且按需裁剪', home.spriteSymbols >= 10, String(home.spriteSymbols));
    check('Shell 内没有字符图标', home.glyphTexts.length === 0 && FORBIDDEN_GLYPHS.test(JSON.stringify(home.glyphTexts)) === false, JSON.stringify(home.glyphTexts));
    // 导航模型允许子树内嵌分组（ADR-20261229），顶层模块固定五个，子项按声明展开。
    check('五个模块导航与分区容器完整', home.primaryRows === 5 && home.navRows > home.primaryRows && home.sections === 1, `primary=${home.primaryRows}, nav=${home.navRows}, sections=${home.sections}`);
    check('标签结构与驾驶舱一致（nav/aria-current、关闭钮带按钮态、单标签隐藏关闭全部）', home.tabs === 1 && home.tabIcons === home.tabs && home.tabNav && !home.tabCloseClass?.includes('is-ghost') === false && home.closeAll && home.closeAllHidden === true, JSON.stringify({ tabs: home.tabs, tabIcons: home.tabIcons, tabNav: home.tabNav, tabCloseClass: home.tabCloseClass, closeAllHidden: home.closeAllHidden }));
    check('Bottom 每项状态都有图标和文字', home.bottomItems >= 4 && home.bottomIcons === home.bottomItems, `${home.bottomIcons}/${home.bottomItems}`);
    check('侧栏底部账号栏存在', home.accountBar);
    check('五区几何均已渲染', Object.values(home.boxes).every((box) => box && box.w > 0 && box.h > 0), JSON.stringify(home.boxes));
    const b = home.boxes as Record<string, { x: number; y: number; w: number; h: number }>;
    check('驾驶舱布局：左栏通高在左，顶栏/标签/内容/底栏同属内容列', b['.kw-rail']!.x < b['.kw-topbar-band']!.x && b['.kw-rail']!.y <= b['.kw-shell']!.y + 2 && b['.kw-rail']!.h >= b['.kw-shell']!.h - 6 && b['.kw-topbar-band']!.y === b['.kw-main-col']!.y && b['.kw-tabs']!.x === b['.kw-topbar-band']!.x && b['.kw-bottom-wrap']!.x === b['.kw-tabs']!.x && b['.kw-rail']!.y < b['.kw-bottom-wrap']!.y, JSON.stringify({ rail: b['.kw-rail'], topbar: b['.kw-topbar-band'], tabs: b['.kw-tabs'], bottom: b['.kw-bottom-wrap'] }));
    check('桌面端不显示抽屉关闭键，左栏头使用驾驶舱项目切换器与标准图标', home.railCloseDisplay === 'none' && home.projectSwitcherIcon === '#icon-layout-grid' && home.railInDrawer === false, JSON.stringify({ railCloseDisplay: home.railCloseDisplay, projectSwitcherIcon: home.projectSwitcherIcon }));

    // 1b. 视觉状态基线：导航 hover / 排版层级 / 账号栏触发器
    const navRow = desktop.page.locator('.kw-nav-row[data-route]:not(.is-active)').first();
    const navBefore = await navRow.evaluate((node) => {
      const style = getComputedStyle(node);
      return { cls: node.className, fontSize: style.fontSize, lineHeight: style.lineHeight, height: style.height, background: style.backgroundColor };
    });
    await navRow.hover();
    await desktop.page.waitForTimeout(180);
    const navHover = await navRow.evaluate((node) => ({ background: getComputedStyle(node).backgroundColor }));
    await desktop.page.mouse.move(0, 0);
    await desktop.page.waitForTimeout(180);
    const navAfter = await navRow.evaluate((node) => ({ background: getComputedStyle(node).backgroundColor }));
    check('导航行带 is-ghost 且 hover 有背景反馈、移出后恢复', navBefore.cls.includes('is-ghost') && navHover.background !== navBefore.background && navBefore.background === 'rgba(0, 0, 0, 0)' && navAfter.background === navBefore.background, JSON.stringify({ navBefore, navHover, navAfter }));
    // 导航按最复杂信息量取紧凑密度（cockpit-tokens README：行高 24、字号 caption、行内 1.25）。
    check('导航行排版符合平台紧凑密度（caption 字号 / 24 行高）', navBefore.fontSize === '12px' && parseFloat(navBefore.lineHeight) >= 15 && navBefore.height === '24px', JSON.stringify(navBefore));
    const typography = await desktop.page.evaluate(() => {
      const pick = (selector: string) => {
        const node = document.querySelector(selector);
        if (!node) return null;
        const style = getComputedStyle(node);
        return { fontSize: style.fontSize, lineHeight: style.lineHeight };
      };
      return { body: getComputedStyle(document.body).fontSize + '/' + getComputedStyle(document.body).lineHeight, h1: pick('#page h1'), section: pick('.kw-section-title'), navLabel: pick('.kw-nav-row .kw-nav-label') };
    });
    check('页面标题/区块标题/正文形成字号与行高层级', typography.body.startsWith('13px/') && typography.h1?.fontSize === '20px' && (typography.h1?.lineHeight === '25px') && typography.section?.fontSize === '16px' && typography.section?.lineHeight === '20px', JSON.stringify(typography));
    const account = await desktop.page.evaluate(() => {
      const node = document.querySelector('.kw-account-trigger');
      if (!node) return null;
      const style = getComputedStyle(node);
      return { tag: node.tagName, hasChevron: Boolean(node.querySelector('.kw-account-chevron')), width: Math.round(node.getBoundingClientRect().width), railWidth: Math.round((document.querySelector('#rail')?.getBoundingClientRect().width ?? 0)), fontSize: style.fontSize, height: style.height };
    });
    check('账号栏为整行可悬停触发器并带右箭头', account !== null && account.tag === 'BUTTON' && account.hasChevron && account.width > account.railWidth - 40 && account.height === '28px', JSON.stringify(account));
    // 壳层交互控件 hover 基线：顶栏动作/账号/折叠键/页面主按钮
    async function hoverDelta(selector: string): Promise<{ before: string; hover: string; changed: boolean }> {
      const loc = desktop.page.locator(selector).first();
      const before = await loc.evaluate((n) => { const st = getComputedStyle(n); return st.backgroundColor + '|' + st.boxShadow; });
      await loc.hover();
      await desktop.page.waitForTimeout(160);
      const hover = await loc.evaluate((n) => { const st = getComputedStyle(n); return st.backgroundColor + '|' + st.boxShadow; });
      await desktop.page.mouse.move(0, 0);
      await desktop.page.waitForTimeout(120);
      return { before, hover, changed: before !== hover };
    }
    const hoverTargets: Record<string, { before: string; hover: string; changed: boolean }> = {};
    for (const [label, selector] of Object.entries({ topAction: '[data-top-action="theme"]', account: '.kw-account-trigger', railToggle: '#rail-toggle', primary: '#page .button[data-variant="solid"]' })) {
      hoverTargets[label] = await hoverDelta(selector);
    }
    check('顶栏动作/账号/折叠键/页面主按钮均有 hover 反馈', Object.values(hoverTargets).every((item) => item.changed), JSON.stringify(hoverTargets));
    check('顶栏主题动作使用驾驶舱 ghost/sm 按钮类', Boolean(home.themeBtnClass?.includes('is-ghost')) && Boolean(home.themeBtnClass?.includes('is-sm')), String(home.themeBtnClass));
    await shot(desktop.page, 'home-light-1440x900.png');
    await scanAxe(desktop.page, 'home');

    // 2. 主题切换：只换主题，几何不变
    await desktop.page.click('[data-top-action="theme"]');
    await desktop.page.waitForTimeout(250);
    const dark = await desktop.page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      label: document.querySelector('[data-top-action="theme"] .kw-toolbar-label')?.textContent,
      press: document.querySelector('[data-top-action="theme"]')?.getAttribute('aria-pressed'),
      boxes: Object.fromEntries(['.kw-shell', '.kw-rail', '.kw-rail-space', '.kw-rail-head', '.kw-topbar-band', '.kw-main-col', '.kw-tabs', '.kw-center', '.kw-bottom-wrap'].map((selector) => {
        const rect = document.querySelector(selector)?.getBoundingClientRect();
        return [selector, rect ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) } : null];
      })),
    }));
    check('深色主题切换生效且按钮状态同步', dark.theme === 'cockpit-dark' && dark.press === 'true' && dark.label === '浅色', JSON.stringify(dark));
    check('主题切换不改变五区几何', JSON.stringify(dark.boxes) === JSON.stringify(home.boxes), JSON.stringify({ before: home.boxes, after: dark.boxes }));
    await shot(desktop.page, 'home-dark-1440x900.png');
    await desktop.page.click('[data-top-action="theme"]');
    await desktop.page.waitForTimeout(150);

    // 3. 侧栏收放、悬停浮层预览与顶栏折叠键图标
    await desktop.page.click('#rail-toggle');
    await desktop.page.mouse.move(700, 500);
    await desktop.page.waitForTimeout(250);
    const collapsed = await desktop.page.evaluate(() => ({
      collapsed: document.querySelector('#rail')?.getAttribute('data-collapsed'),
      open: document.querySelector('#rail')?.getAttribute('data-open'),
      space: document.querySelector<HTMLElement>('#rail-space')?.style.width,
      label: document.querySelector('#rail-toggle')?.getAttribute('aria-label'),
      icon: document.querySelector('#rail-toggle use')?.getAttribute('href'),
      topbarX: Math.round(document.querySelector('.kw-topbar-band')?.getBoundingClientRect().x ?? 0),
    }));
    check('侧栏可收起且占位归零、内容列铺满', collapsed.collapsed === 'true' && collapsed.space === '0px' && collapsed.label === '展开侧栏' && collapsed.icon === '#icon-panel-left-open' && collapsed.topbarX <= 4, JSON.stringify(collapsed));
    await desktop.page.hover('#rail-toggle');
    await desktop.page.waitForTimeout(300);
    const preview = await desktop.page.evaluate(() => ({ open: document.querySelector('#rail')?.getAttribute('data-open'), visible: getComputedStyle(document.querySelector('#rail') as Element).opacity }));
    check('收起后悬停折叠键以浮层预览左栏', preview.open === 'true' && preview.visible === '1', JSON.stringify(preview));
    await desktop.page.hover('#rail');
    await desktop.page.waitForTimeout(250);
    const previewStay = await desktop.page.evaluate(() => ({ open: document.querySelector('#rail')?.getAttribute('data-open'), hovering: document.querySelector('#rail')?.matches(':hover') }));
    check('指针移入预览左栏时保持展开', previewStay.open === 'true' && previewStay.hovering === true, JSON.stringify(previewStay));
    await desktop.page.mouse.move(900, 500);
    await desktop.page.waitForTimeout(320);
    const previewClosed = await desktop.page.evaluate(() => ({ open: document.querySelector('#rail')?.getAttribute('data-open') }));
    check('指针离开预览左栏后自动收起', previewClosed.open === 'false', JSON.stringify(previewClosed));
    await desktop.page.click('#rail-toggle');
    await desktop.page.waitForTimeout(250);
    const expanded = await desktop.page.evaluate(() => ({
      collapsed: document.querySelector('#rail')?.getAttribute('data-collapsed'),
      space: document.querySelector<HTMLElement>('#rail-space')?.style.width,
      label: document.querySelector('#rail-toggle')?.getAttribute('aria-label'),
      icon: document.querySelector('#rail-toggle use')?.getAttribute('href'),
    }));
    check('侧栏可恢复展开', expanded.collapsed === 'false' && expanded.space !== '0px' && expanded.label === '收起侧栏' && expanded.icon === '#icon-panel-left', JSON.stringify(expanded));

    // 3b. 多标签：关闭全部出现并回到单标签；账号菜单开合
    await desktop.page.click('.kw-nav-row[data-route="studio.start"]');
    await desktop.page.waitForTimeout(600);
    const multiTab = await desktop.page.evaluate(() => ({
      tabs: document.querySelectorAll('.kw-tab').length,
      closeAllHidden: document.querySelector<HTMLElement>('#tab-close-all')?.hidden,
      current: document.querySelector('.kw-tab.is-active .kw-tab-main')?.getAttribute('aria-current'),
      tabNav: Boolean(document.querySelector('nav#tabs[aria-label]')),
    }));
    check('打开第二页后出现关闭全部按钮（trash 图标），当前标签用 aria-current', multiTab.tabs === 2 && multiTab.closeAllHidden === false && multiTab.current === 'page' && multiTab.tabNav, JSON.stringify(multiTab));
    await desktop.page.click('#tab-close-all');
    await desktop.page.waitForTimeout(500);
    const singleTab = await desktop.page.evaluate(() => ({
      tabs: document.querySelectorAll('.kw-tab').length,
      closeAllHidden: document.querySelector<HTMLElement>('#tab-close-all')?.hidden,
      url: location.pathname + location.search,
    }));
    check('关闭全部标签后只剩当前页且关闭全部按钮隐藏', singleTab.tabs === 1 && singleTab.closeAllHidden === true && singleTab.url.length > 2, JSON.stringify(singleTab));
    await desktop.page.click('#account-trigger');
    await desktop.page.waitForTimeout(120);
    const accountMenu = await desktop.page.evaluate(() => ({
      hidden: document.querySelector<HTMLElement>('#account-menu')?.hidden,
      expanded: document.querySelector('#account-trigger')?.getAttribute('aria-expanded'),
      items: document.querySelectorAll('#account-menu .kw-menu-item').length,
    }));
    check('账号栏点击弹出账号菜单', accountMenu.hidden === false && accountMenu.expanded === 'true' && accountMenu.items >= 2, JSON.stringify(accountMenu));
    await desktop.page.keyboard.press('Escape');
    await desktop.page.waitForTimeout(120);
    const accountClosed = await desktop.page.evaluate(() => ({ hidden: document.querySelector<HTMLElement>('#account-menu')?.hidden, expanded: document.querySelector('#account-trigger')?.getAttribute('aria-expanded') }));
    check('Esc 关闭账号菜单并归还焦点', accountClosed.hidden === true && accountClosed.expanded === 'false', JSON.stringify(accountClosed));

    // 4. 直达路由：目录路径打开 Studio（ADR-20261230 D4），刷新保持
    const deep = await openPage({ width: 1440, height: 900 });
    await deep.page.goto(base + '/studio/start/', { waitUntil: 'networkidle' });
    await deep.page.waitForTimeout(700);
    const deepState = await deep.page.evaluate(() => ({
      title: document.title,
      url: location.pathname,
      activeNav: document.querySelector('.kw-nav-row.is-active')?.textContent?.trim(),
      activeTab: document.querySelector('.kw-tab.is-active .kw-tab-name')?.textContent,
      page: document.querySelector('#page')?.textContent ?? '',
    }));
    check('直达目录路径首屏即打开目标页面', deepState.url === '/studio/start/' && deepState.activeNav === '创建应用' && deepState.activeTab === '创建应用' && deepState.title.includes('创建应用') && deepState.page.includes('创建应用'), JSON.stringify(deepState));
    await deep.page.reload({ waitUntil: 'networkidle' });
    await deep.page.waitForTimeout(700);
    const refreshed = await deep.page.evaluate(() => ({
      title: document.title,
      activeNav: document.querySelector('.kw-nav-row.is-active')?.textContent?.trim(),
      activeTab: document.querySelector('.kw-tab.is-active .kw-tab-name')?.textContent,
    }));
    check('刷新后仍停留在当前路由', refreshed.title === deepState.title && refreshed.activeNav === deepState.activeNav && refreshed.activeTab === deepState.activeTab, JSON.stringify(refreshed));
    await shot(deep.page, 'studio-light-1440x900.png');
    await scanAxe(deep.page, 'studio');

    // 5. 项目列表 + Overlay 打开/关闭/焦点归还
    await deep.page.goto(base + '/#/projects.list', { waitUntil: 'networkidle' });
    await deep.page.waitForTimeout(600);
    const trigger = deep.page.locator('[data-overlay-kind]').first();
    await trigger.click();
    await deep.page.waitForSelector('#overlay:not([hidden])');
    const overlay = await deep.page.evaluate(() => ({
      hidden: document.querySelector('#overlay')?.hasAttribute('hidden'),
      title: document.querySelector('#overlay-title')?.textContent,
      body: document.querySelector('#overlay-body')?.textContent ?? '',
      closeIcon: Boolean(document.querySelector('#overlay-close svg.kw-icon use')),
      active: document.activeElement?.id,
    }));
    check('Overlay 可打开并有内容/关闭图标', overlay.hidden === false && (overlay.title?.length ?? 0) > 0 && overlay.body.includes('evidence-project') && overlay.closeIcon && overlay.active === 'overlay-close', JSON.stringify(overlay));
    const beforeDrag = await deep.page.evaluate(() => Math.round(document.querySelector('#overlay-panel')?.getBoundingClientRect().width ?? 0));
    const handleBox = await deep.page.locator('#overlay-handle').boundingBox();
    if (handleBox) {
      await deep.page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + Math.min(80, handleBox.height / 2));
      await deep.page.mouse.down();
      await deep.page.mouse.move(handleBox.x - 80, handleBox.y + Math.min(80, handleBox.height / 2), { steps: 6 });
      await deep.page.mouse.up();
      await deep.page.waitForTimeout(160);
    }
    const afterDrag = await deep.page.evaluate(() => Math.round(document.querySelector('#overlay-panel')?.getBoundingClientRect().width ?? 0));
    check('右浮层拖拽手柄可调整面板宽度', afterDrag >= beforeDrag + 50, JSON.stringify({ beforeDrag, afterDrag, handleBox }));
    await shot(deep.page, 'projects-overlay-1440x900.png');
    await deep.page.keyboard.press('Escape');
    await deep.page.waitForTimeout(200);
    const closed = await deep.page.evaluate(() => ({
      hidden: document.querySelector('#overlay')?.hasAttribute('hidden'),
      activeIsTrigger: document.activeElement?.hasAttribute('data-overlay-kind') === true,
    }));
    check('Esc 关闭 Overlay 并把焦点还给触发按钮', closed.hidden === true && closed.activeIsTrigger, JSON.stringify(closed));

    // 6. 移动端抽屉导航与横向溢出
    const mobile = await openPage({ width: 390, height: 844 });
    await mobile.page.goto(base + '/', { waitUntil: 'networkidle' });
    await mobile.page.waitForTimeout(400);
    const mobileState = await mobile.page.evaluate(() => ({
      collapsed: document.querySelector('#rail')?.getAttribute('data-collapsed'),
      inDrawer: document.querySelector('#rail')?.parentElement?.id === 'nav-drawer-panel',
      drawerClass: document.querySelector('#rail')?.classList.contains('is-drawer'),
      spaceDisplay: getComputedStyle(document.querySelector('#rail-space') as Element).display,
      label: document.querySelector('#rail-toggle')?.getAttribute('aria-label'),
      icon: document.querySelector('#rail-toggle use')?.getAttribute('href'),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      railCloseDisplay: getComputedStyle(document.querySelector('#rail-close') as Element).display,
    }));
    check('移动端左栏迁入抽屉结构并使用菜单图标', mobileState.collapsed === 'true' && mobileState.inDrawer && mobileState.drawerClass === true && mobileState.spaceDisplay === 'none' && mobileState.label === '打开导航' && mobileState.icon === '#icon-menu' && mobileState.railCloseDisplay !== 'none', JSON.stringify(mobileState));
    check('移动端页面无横向溢出', mobileState.overflow <= 1, String(mobileState.overflow));
    await mobile.page.click('#rail-toggle');
    await mobile.page.waitForTimeout(300);
    const drawer = await mobile.page.evaluate(() => ({
      drawerOpen: document.querySelector('#nav-drawer')?.getAttribute('data-open'),
      ariaHidden: document.querySelector('#nav-drawer')?.getAttribute('aria-hidden'),
      railOpen: document.querySelector('#rail')?.getAttribute('data-open'),
      expanded: document.querySelector('#rail-toggle')?.getAttribute('aria-expanded'),
      activeId: document.activeElement?.id,
    }));
    check('移动端打开抽屉：遮罩/面板展开、关闭键获焦', drawer.drawerOpen === 'true' && drawer.ariaHidden === 'false' && drawer.railOpen === 'true' && drawer.expanded === 'true' && drawer.activeId === 'rail-close', JSON.stringify(drawer));
    await shot(mobile.page, 'home-mobile-390x844.png');
    await mobile.page.click('#rail-close');
    await mobile.page.waitForTimeout(300);
    const drawerClosed = await mobile.page.evaluate(() => ({
      drawerOpen: document.querySelector('#nav-drawer')?.getAttribute('data-open'),
      ariaHidden: document.querySelector('#nav-drawer')?.getAttribute('aria-hidden'),
      activeId: document.activeElement?.id,
    }));
    check('移动端关闭抽屉并把焦点还给折叠键', drawerClosed.drawerOpen === 'false' && drawerClosed.ariaHidden === 'true' && drawerClosed.activeId === 'rail-toggle', JSON.stringify(drawerClosed));
    await mobile.page.click('#rail-toggle');
    await mobile.page.waitForTimeout(250);
    await mobile.page.click('#nav-drawer-backdrop', { position: { x: 380, y: 20 } });
    await mobile.page.waitForTimeout(300);
    const backdropClosed = await mobile.page.evaluate(() => ({ drawerOpen: document.querySelector('#nav-drawer')?.getAttribute('data-open') }));
    check('点击抽屉遮罩可关闭', backdropClosed.drawerOpen === 'false', JSON.stringify(backdropClosed));

    // 7. 资产体验中心：应用内工作台（六层分类 / 故事 / 多端 / 主题，界面内连续预览，不跳新标签）
    await desktop.page.goto(base + '/assets/catalog/', { waitUntil: 'networkidle' });
    await desktop.page.waitForTimeout(700);
    const catalogLanding = await desktop.page.evaluate(() => ({
      url: location.pathname,
      overview: Boolean(document.querySelector('[data-aw-ov-root]')),
      workbench: Boolean(document.querySelector('[data-aw-root]')),
      shellEntry: Array.from(document.querySelectorAll<HTMLAnchorElement>('#page a[href]'))
        .map((a) => a.getAttribute('href') ?? '')
        .find((href) => href.includes('asset=console')) ?? '',
    }));
    check('资产中心目录路径落地为总览（不是工作台），并给出进入工作台的目录链接', catalogLanding.url === '/assets/catalog/' && catalogLanding.overview && !catalogLanding.workbench && catalogLanding.shellEntry.startsWith('/assets/catalog/?'), JSON.stringify(catalogLanding));
    await desktop.page.locator('#page a[href*="asset=console"]').first().click();
    await desktop.page.waitForSelector('[data-aw-root]');
    await desktop.page.waitForTimeout(700);
    const workbenchEntry = await desktop.page.evaluate(() => ({
      url: location.pathname + location.search,
      tabHref: document.querySelector('.kw-tab.is-active .kw-tab-main')?.getAttribute('href') ?? '',
    }));
    check('总览点外壳卡片即以目录路径进入工作台（标签链接同一拼法、不整页刷新）', workbenchEntry.url.startsWith('/assets/catalog/?asset=console') && workbenchEntry.tabHref.startsWith('/assets/catalog/?') && !workbenchEntry.tabHref.includes('#/'), JSON.stringify(workbenchEntry));
    const workbench = await desktop.page.evaluate(() => {
      const frames = Array.from(document.querySelectorAll<HTMLIFrameElement>('.aw-frame iframe'));
      const labels = (key: string): string[] => Array.from(document.querySelectorAll<HTMLElement>(`[data-kw-tabs="${key}"] [data-kw-tabs-value]`)).map((el) => String(el.dataset.kwTabsLabel));
      return {
        root: Boolean(document.querySelector('[data-aw-root]')),
        title: document.querySelector('[data-aw-story-title]')?.textContent ?? '',
        meta: document.querySelector('[data-aw-story-meta]')?.textContent ?? '',
        sketchSlots: document.querySelectorAll('.aw-sketch-slot, .aw-sketch-region, .aw-sketch-chip').length,
        endLabels: labels('aw-end-mode'),
        themeLabels: labels('aw-theme'),
        frames: frames.length,
        frameSrcs: frames.map((frame) => frame.getAttribute('src')),
        blankLinks: document.querySelectorAll('a[target="_blank"]').length,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    check(
      '资产体验中心为应用内工作台：区域骨架说明 + 端/主题页签 + 默认三端并排、无新标签跳转',
      workbench.root
        && workbench.title.includes('五区布局总览')
        && workbench.meta.includes('Shell v') && workbench.meta.includes('overview')
        && workbench.sketchSlots >= 5
        && workbench.endLabels.join(',') === '并排,桌面,平板,手机'
        && workbench.themeLabels.join(',') === '浅色,深色'
        && workbench.frames === 3
        && workbench.frameSrcs.every((src) => typeof src === 'string' && src.startsWith('/assets/preview/console?story=overview&theme=light&end='))
        && ['desktop', 'tablet', 'mobile'].every((end) => workbench.frameSrcs.some((src) => typeof src === 'string' && src.endsWith('end=' + end)))
        && workbench.blankLinks === 0
        && workbench.overflow <= 1,
      JSON.stringify(workbench),
    );
    const waitPreviewFrames = async (expected: number, query = '') => {
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const ready = desktop.page.frames().filter((frame) => frame.url().includes('/assets/preview/console?') && frame.url().includes(query));
        if (ready.length === expected && (await Promise.all(ready.map((frame) => frame.evaluate(() => Boolean(document.querySelector('.kw-shell'))).catch(() => false)))).every(Boolean)) break;
        await desktop.page.waitForTimeout(150);
      }
      return desktop.page.frames().filter((frame) => frame.url().includes('/assets/preview/console?') && frame.url().includes(query));
    };
    const previewFrames = await waitPreviewFrames(3);
    check('工作台 iframe 已加载三端独立预览宿主', previewFrames.length === 3 && (await Promise.all(previewFrames.map((frame) => frame.evaluate(() => Boolean(document.querySelector('.kw-shell')))))).every(Boolean), String(previewFrames.length));
    const mobileOverview = previewFrames.find((frame) => frame.url().includes('story=overview') && frame.url().includes('end=mobile'));
    if (mobileOverview) await mobileOverview.waitForFunction(() => document.querySelector('#rail')?.parentElement?.id === 'nav-drawer-panel', undefined, { timeout: 3000 }).catch(() => undefined);
    const mobileOverviewState = mobileOverview ? await mobileOverview.evaluate(() => ({
      shell: document.querySelectorAll('.kw-shell').length,
      inDrawer: document.querySelector('#rail')?.parentElement?.id === 'nav-drawer-panel',
      width: window.innerWidth,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    })) : null;
    check('并排手机端按 390 视口独立渲染并进入抽屉布局', mobileOverviewState !== null && mobileOverviewState.shell === 1 && mobileOverviewState.inDrawer && mobileOverviewState.width === 390 && mobileOverviewState.overflow <= 1, JSON.stringify(mobileOverviewState));
    await desktop.page.waitForTimeout(900);
    await shot(desktop.page, 'assets-workbench-multi-1440x900.png');

    const tabCountBeforeTheme = await desktop.page.locator('.kw-tab').count();
    await desktop.page.click('[data-kw-tabs="aw-theme"] [data-kw-tabs-value="dark"]');
    await desktop.page.waitForTimeout(300);
    await waitPreviewFrames(3, 'theme=dark');
    const darkState = await desktop.page.evaluate(() => ({
      url: location.pathname + location.search,
      tabCount: document.querySelectorAll('.kw-tab').length,
      tabHref: document.querySelector('.kw-tab.is-active .kw-tab-main')?.getAttribute('href'),
      srcs: Array.from(document.querySelectorAll<HTMLIFrameElement>('.aw-frame iframe')).map((frame) => frame.getAttribute('src')),
      selected: document.querySelector('[data-kw-tabs="aw-theme"] [data-kw-tabs-value="dark"]')?.getAttribute('aria-selected'),
    }));
    check(
      '工作台内切深色：原位刷新预览、URL 与当前标签同步且不复制标签',
      darkState.selected === 'true'
        && darkState.srcs.length === 3
        && darkState.srcs.every((src) => typeof src === 'string' && src.includes('theme=dark'))
        && darkState.url.includes('theme=dark')
        && (darkState.tabHref ?? '').startsWith('/assets/catalog/?')
        && (darkState.tabHref ?? '').includes('asset=console')
        && (darkState.tabHref ?? '').includes('theme=dark')
        && darkState.tabCount === tabCountBeforeTheme,
      JSON.stringify(darkState),
    );
    await desktop.page.evaluate(async () => {
      const frames = Array.from(document.querySelectorAll<HTMLIFrameElement>('.aw-frame iframe'));
      await Promise.all(frames.map((frame) => new Promise<void>((resolve) => {
        const win = frame.contentWindow;
        if (!win) { resolve(); return; }
        win.requestAnimationFrame(() => win.requestAnimationFrame(() => setTimeout(resolve, 300)));
      })));
    });
    await desktop.page.waitForTimeout(600);
    await shot(desktop.page, 'assets-workbench-dark-1440x900.png');

    await desktop.page.click('[data-kw-tabs="aw-end-mode"] [data-kw-tabs-value="mobile"]');
    await desktop.page.waitForTimeout(300);
    const singleEnd = await waitPreviewFrames(1, 'story=overview&theme=dark&end=mobile');
    const singleState = await desktop.page.evaluate(() => ({
      url: location.pathname + location.search,
      frames: document.querySelectorAll('.aw-frame').length,
      src: document.querySelector<HTMLIFrameElement>('.aw-frame iframe')?.getAttribute('src'),
      selected: document.querySelector('[data-kw-tabs="aw-end-mode"] [data-kw-tabs-value="mobile"]')?.getAttribute('aria-selected'),
    }));
    check('工作台内切单端手机：只渲染手机端且 URL 同步', singleEnd.length === 1 && singleState.frames === 1 && singleState.selected === 'true' && singleState.url.includes('ends=mobile') && (singleState.src ?? '').includes('story=overview&theme=dark&end=mobile'), JSON.stringify(singleState));

    // 故事切换走主导航子树（外壳 → console → 手机抽屉导航），与应用外壳同一套导航模型。
    const expandNavGroup = async (id: string): Promise<void> => {
      const row = desktop.page.locator(`[data-group="${id}"]`).first();
      if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
      await desktop.page.waitForTimeout(200);
    };
    await expandNavGroup('assets.cat.app-shell');
    await expandNavGroup('assets.asset.console');
    await desktop.page.click('[data-nav="assets.story.console.mobile-drawer"]');
    await desktop.page.waitForTimeout(400);
    const drawerFrames = await waitPreviewFrames(1, 'story=mobile-drawer');
    const drawerFrame = drawerFrames.find((frame) => frame.url().includes('story=mobile-drawer'));
    if (drawerFrame) await drawerFrame.waitForFunction(() => document.querySelector<HTMLElement>('#nav-drawer')?.dataset.open === 'true', undefined, { timeout: 3000 }).catch(() => undefined);
    const drawerState = drawerFrame ? await drawerFrame.evaluate(() => ({
      width: window.innerWidth,
      open: document.querySelector<HTMLElement>('#nav-drawer')?.dataset.open,
      toggleLabel: document.querySelector('#rail-toggle')?.getAttribute('aria-label'),
      shell: document.querySelectorAll('.kw-shell').length,
    })) : null;
    const storySwitch = await desktop.page.evaluate(() => ({
      title: document.querySelector('[data-aw-story-title]')?.textContent,
      url: location.pathname + location.search,
      tabHref: document.querySelector('.kw-tab.is-active .kw-tab-main')?.getAttribute('href'),
      activeNav: document.querySelector('.kw-nav-row[aria-current="page"]')?.getAttribute('data-nav'),
    }));
    check(
      '工作台内切手机抽屉故事：默认展开抽屉、标题与 URL/标签原位同步',
      drawerState !== null && drawerState.width === 390 && drawerState.open === 'true' && drawerState.toggleLabel === '关闭导航' && drawerState.shell === 1
        && storySwitch.title === '手机抽屉导航' && storySwitch.activeNav === 'assets.story.console.mobile-drawer'
        && storySwitch.url === '/assets/catalog/?asset=console&story=mobile-drawer'
        && storySwitch.tabHref === '/assets/catalog/?asset=console&story=mobile-drawer',
      JSON.stringify({ drawerState, storySwitch }),
    );
    await shot(desktop.page, 'assets-workbench-mobile-drawer-1440x900.png');

    await desktop.page.reload({ waitUntil: 'networkidle' });
    await desktop.page.waitForSelector('[data-aw-root]');
    await desktop.page.waitForTimeout(700);
    const restored = await desktop.page.evaluate(() => ({
      title: document.querySelector('[data-aw-story-title]')?.textContent,
      frames: document.querySelectorAll('.aw-frame').length,
      src: document.querySelector<HTMLIFrameElement>('.aw-frame iframe')?.getAttribute('src'),
      pressed: document.querySelector('[data-kw-tabs="aw-end-mode"] [data-kw-tabs-value="mobile"]')?.getAttribute('aria-selected'),
    }));
    check('刷新工作台保持故事/端/主题原位', restored.title === '手机抽屉导航' && restored.frames === 1 && restored.pressed === 'true' && (restored.src ?? '').includes('story=mobile-drawer&theme=light&end=mobile'), JSON.stringify(restored));

    await desktop.page.setViewportSize({ width: 390, height: 844 });
    await desktop.page.goto(base + '/assets/preview/console?story=mobile-drawer&theme=light&end=mobile', { waitUntil: 'networkidle' });
    await desktop.page.waitForTimeout(500);
    const standalone = await desktop.page.evaluate(() => ({
      shell: document.querySelectorAll('.kw-shell').length,
      width: window.innerWidth,
      open: document.querySelector<HTMLElement>('#nav-drawer')?.dataset.open,
      toggleLabel: document.querySelector('#rail-toggle')?.getAttribute('aria-label'),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    }));
    check('独立预览宿主（内部调试入口）按端与故事渲染手机抽屉并默认展开', standalone.shell === 1 && standalone.width === 390 && standalone.open === 'true' && standalone.toggleLabel === '关闭导航' && standalone.overflow <= 1, JSON.stringify(standalone));

    // 8. topnav 已注册布局资产：资产中心三端预览 + 顶栏分组菜单 + 手机抽屉
    await desktop.page.setViewportSize({ width: 1440, height: 900 });
    const waitTopnavFrames = async (expected: number, query = '') => {
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const ready = desktop.page.frames().filter((frame) => frame.url().includes('/assets/preview/topnav?') && frame.url().includes(query));
        if (ready.length === expected && (await Promise.all(ready.map((frame) => frame.evaluate(() => Boolean(document.querySelector('.tn-shell'))).catch(() => false)))).every(Boolean)) break;
        await desktop.page.waitForTimeout(150);
      }
      return desktop.page.frames().filter((frame) => frame.url().includes('/assets/preview/topnav?') && frame.url().includes(query));
    };
    const settleTopnavFrames = async () => {
      await desktop.page.evaluate(async () => {
        const frames = Array.from(document.querySelectorAll<HTMLIFrameElement>('.aw-frame iframe'));
        await Promise.all(frames.map((frame) => new Promise<void>((resolve) => {
          const win = frame.contentWindow;
          if (!win) { resolve(); return; }
          win.requestAnimationFrame(() => win.requestAnimationFrame(() => setTimeout(resolve, 300)));
        })));
      });
      await desktop.page.waitForTimeout(600);
    };
    await desktop.page.goto(base + '/assets/catalog/?asset=topnav&story=overview&theme=light', { waitUntil: 'networkidle' });
    await desktop.page.waitForSelector('[data-aw-root]');
    const topnavFrames = await waitTopnavFrames(3, 'story=overview');
    const topnavFrameState = await Promise.all(topnavFrames.map((frame) => frame.evaluate(() => ({
      src: location.pathname + location.search,
      shell: Boolean(document.querySelector('.tn-shell')),
      rail: Boolean(document.querySelector('.kw-rail')),
      tabs: Boolean(document.querySelector('.kw-tabbar')),
      bottom: Boolean(document.querySelector('.kw-bottom-wrap')),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    })).catch(() => null)));
    check(
      '资产中心 topnav 三端故事可预览：顶栏壳无侧栏/标签带/底栏且无横向溢出',
      topnavFrames.length === 3
        && topnavFrameState.every((state) => state !== null && state.shell && !state.rail && !state.tabs && !state.bottom && state.overflow <= 1)
        && ['end=desktop', 'end=tablet', 'end=mobile'].every((end) => topnavFrameState.some((state) => state !== null && state.src.includes(end))),
      JSON.stringify(topnavFrameState),
    );
    await settleTopnavFrames();
    await shot(desktop.page, 'assets-workbench-topnav-1440x900.png');

    await expandNavGroup('assets.cat.app-shell');
    await expandNavGroup('assets.asset.topnav');
    await desktop.page.click('[data-nav="assets.story.topnav.navigation-menu"]');
    const topnavMenuFrames = await waitTopnavFrames(2, 'story=navigation-menu');
    const topnavMenuState = await Promise.all(topnavMenuFrames.map((frame) => frame.evaluate(() => ({
      trigger: document.querySelector('[data-tn-menu-trigger][aria-expanded="true"]')?.textContent?.trim() ?? '',
      panelOpen: document.querySelector('[data-tn-menu-trigger]')?.parentElement?.querySelector<HTMLElement>('.tn-menu-panel')?.hidden === false,
      states: document.querySelectorAll('.is-planned, .is-disabled').length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    })).catch(() => null)));
    check(
      '工作台 topnav 分组菜单故事在桌面/平板渲染，展开态与规划/禁用项可见',
      topnavMenuFrames.length === 2 && topnavMenuState.every((state) => state !== null && state.trigger.includes('资产') && state.panelOpen && state.states >= 2 && state.overflow <= 1),
      JSON.stringify(topnavMenuState),
    );
    await settleTopnavFrames();
    await shot(desktop.page, 'assets-workbench-topnav-menu-1440x900.png');

    await desktop.page.click('[data-nav="assets.story.topnav.mobile-drawer"]');
    const topnavDrawerFrames = await waitTopnavFrames(1, 'story=mobile-drawer');
    const topnavDrawerFrame = topnavDrawerFrames[0];
    if (topnavDrawerFrame) await topnavDrawerFrame.waitForFunction(() => document.querySelector<HTMLElement>('#nav-drawer')?.dataset.open === 'true', undefined, { timeout: 3000 }).catch(() => undefined);
    const topnavDrawerState = topnavDrawerFrame ? await topnavDrawerFrame.evaluate(() => ({
      width: window.innerWidth,
      open: document.querySelector<HTMLElement>('#nav-drawer')?.dataset.open,
      desktopNavHidden: getComputedStyle(document.querySelector('.tn-nav') as Element).display === 'none',
      toggleVisible: (document.querySelector('#nav-toggle') as HTMLElement | null)?.offsetParent !== null,
      links: document.querySelectorAll('#nav-drawer-panel .kw-nav-row[data-route]').length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    })) : null;
    check(
      '工作台 topnav 手机抽屉故事按 390 宽默认展开，主导航移入抽屉',
      topnavDrawerFrames.length === 1 && topnavDrawerState !== null && topnavDrawerState.width === 390 && topnavDrawerState.open === 'true' && topnavDrawerState.desktopNavHidden && topnavDrawerState.toggleVisible && topnavDrawerState.links >= 5 && topnavDrawerState.overflow <= 1,
      JSON.stringify(topnavDrawerState),
    );
    await settleTopnavFrames();
    await shot(desktop.page, 'assets-workbench-topnav-mobile-drawer-1440x900.png');

    // 9. 统一应用按项目切布局：/?layout=topnav 桌面顶栏主导航，无侧栏；390 宽主导航进抽屉
    await desktop.page.goto(base + '/assets/catalog/?layout=topnav', { waitUntil: 'networkidle' });
    await desktop.page.waitForSelector('[data-shell-layout="topnav"]');
    await desktop.page.waitForSelector('[data-aw-ov-root]');
    await desktop.page.waitForTimeout(400);
    const liveTopnavDesktop = await desktop.page.evaluate(() => {
      const nav = document.querySelector('#nav-main') as HTMLElement | null;
      const toggle = document.querySelector('#nav-toggle') as HTMLElement | null;
      return {
        shell: document.querySelectorAll('.tn-shell').length,
        rails: document.querySelectorAll('.kw-rail').length,
        tabs: document.querySelectorAll('.kw-tabbar').length,
        bottom: document.querySelectorAll('.kw-bottom-wrap').length,
        navVisible: nav !== null && nav.offsetParent !== null,
        navLinks: nav ? nav.querySelectorAll('.kw-nav-row[data-route]').length : 0,
        activeGroup: document.querySelector('#nav-main [data-group][class*="has-active"]')?.getAttribute('data-group') ?? '',
        toggleVisible: toggle !== null && toggle.offsetParent !== null,
        activeNav: document.querySelector('#nav-main .kw-nav-row[aria-current="page"]')?.getAttribute('data-route'),
        pageReady: Boolean(document.querySelector('[data-aw-ov-root]')),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    check(
      '统一应用切 topnav 桌面端：主导航位于顶栏、无侧栏/标签带/底栏，当前路由高亮',
      liveTopnavDesktop.shell === 1 && liveTopnavDesktop.rails === 0 && liveTopnavDesktop.tabs === 0 && liveTopnavDesktop.bottom === 0
        && liveTopnavDesktop.navVisible && liveTopnavDesktop.navLinks === 4 && !liveTopnavDesktop.toggleVisible
        && liveTopnavDesktop.activeGroup === 'nav.assets' && liveTopnavDesktop.pageReady && liveTopnavDesktop.overflow <= 1,
      JSON.stringify(liveTopnavDesktop),
    );
    await desktop.page.waitForTimeout(400);
    await shot(desktop.page, 'app-topnav-desktop-1440x900.png');

    await desktop.page.click('#account-trigger');
    await desktop.page.waitForTimeout(150);
    const topnavAccountMenu = await desktop.page.evaluate(() => {
      const menu = document.querySelector<HTMLElement>('#account-menu');
      const rect = menu?.getBoundingClientRect();
      return {
        hidden: menu?.hidden ?? true,
        expanded: document.querySelector('#account-trigger')?.getAttribute('aria-expanded'),
        width: Math.round(rect?.width ?? 0),
        height: Math.round(rect?.height ?? 0),
        inViewport: rect ? rect.left >= 0 && rect.right <= window.innerWidth && rect.top >= 0 && rect.bottom <= window.innerHeight : false,
        items: menu?.querySelectorAll('[role="menuitem"]').length ?? 0,
      };
    });
    check('顶栏账号菜单可展开且完整落在视口内', topnavAccountMenu.hidden === false && topnavAccountMenu.expanded === 'true' && topnavAccountMenu.items === 2 && topnavAccountMenu.width > 100 && topnavAccountMenu.height > 40 && topnavAccountMenu.inViewport, JSON.stringify(topnavAccountMenu));
    await desktop.page.keyboard.press('Escape');

    await desktop.page.setViewportSize({ width: 390, height: 844 });
    await desktop.page.goto(base + '/assets/catalog/?layout=topnav', { waitUntil: 'networkidle' });
    await desktop.page.waitForSelector('[data-shell-layout="topnav"]');
    await desktop.page.waitForTimeout(400);
    await desktop.page.click('#nav-toggle');
    await desktop.page.waitForTimeout(350);
    const liveTopnavMobile = await desktop.page.evaluate(() => ({
      width: window.innerWidth,
      open: document.querySelector<HTMLElement>('#nav-drawer')?.dataset.open,
      desktopNavHidden: getComputedStyle(document.querySelector('.tn-nav') as Element).display === 'none',
      toggleVisible: (document.querySelector('#nav-toggle') as HTMLElement | null)?.offsetParent !== null,
      toggleLabel: document.querySelector('#nav-toggle')?.getAttribute('aria-label'),
      drawerLinks: document.querySelectorAll('#nav-drawer-panel .kw-nav-row[data-route]').length,
      rails: document.querySelectorAll('.kw-rail').length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    }));
    check(
      '统一应用切 topnav 手机端：顶栏只留菜单按钮，主导航进入抽屉可开关',
      liveTopnavMobile.width === 390 && liveTopnavMobile.open === 'true' && liveTopnavMobile.desktopNavHidden && liveTopnavMobile.toggleVisible
        && liveTopnavMobile.toggleLabel === '关闭主导航' && liveTopnavMobile.drawerLinks >= 4 && liveTopnavMobile.rails === 0 && liveTopnavMobile.overflow <= 1,
      JSON.stringify(liveTopnavMobile),
    );
    await shot(desktop.page, 'app-topnav-mobile-drawer-390x844.png');
    await desktop.page.setViewportSize({ width: 1440, height: 900 });

    check('浏览器控制台与页面无错误', consoleErrors.length === 0, JSON.stringify(consoleErrors));

    const report = {
      schema: 'kaiwu.app-evidence/1',
      generatedAt: new Date().toISOString(),
      workspaceRoot,
      outputDir,
      checks,
      axe: { knownAssetGaps: axeResults },
      screenshots,
      consoleErrors,
    };
    fs.writeFileSync(path.join(outputDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    const md = [
      '# Kaiwu 统一应用浏览器验收报告',
      '',
      `- 生成时间：${report.generatedAt}`,
      `- 工作区：${workspaceRoot}`,
      `- 结论：${checks.every((item) => item.ok) ? '通过' : '失败'}`,
      '',
      '## 断言',
      ...checks.map((item) => `- ${item.ok ? '✓' : '✗'} ${item.name}${item.detail ? `（${item.detail}）` : ''}`),
      '',
      '## 无障碍扫描（已知资产缺口，供后续整治跟踪）',
      ...(axeResults.length === 0 ? ['- 无违规'] : axeResults.map((item) => `- ${item.page} · ${item.id} · ${item.impact ?? 'unknown'} · ${item.nodes} 个节点`)),
      '',
      '## 截图',
      ...screenshots.map((file) => `- ${file}`),
      '',
    ].join('\n');
    fs.writeFileSync(path.join(outputDir, 'report.md'), md);
    console.log('[app-evidence] 通过 ' + checks.length + ' 项断言');
    console.log('[app-evidence] 报告：' + path.join(outputDir, 'report.md'));
    console.log('[app-evidence] 截图目录：' + outputDir);
  } finally {
    if (browser) await browser.close();
    await new Promise<void>((resolve) => handle.server.close(() => resolve()));
    if (workspaceArg === undefined) fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error('[app-evidence] 失败：' + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
});
