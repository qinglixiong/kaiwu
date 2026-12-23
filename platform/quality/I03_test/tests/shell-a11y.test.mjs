// I03 跨层契约测试 · 壳可访问性（A11y）：同一 fixture 在全部已登记壳下的地标 / 跳转主内容 / 当前页 /
// 全局入口可访问名 / 装饰图标语义 / 样式与几何声明，对齐 WCAG 2.2 AA 与 shell-contract baseline.duties[a11y]。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPageModel, h } from '#a01';
import { renderVNodeToString } from '#a08';
import { renderShellWithPort } from '#c05';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../..');
const A10 = path.join(skeletonRoot, 'design-system/A10_design_system');
const shellsDir = path.join(A10, 'shells');

const SHELLS = fs.readdirSync(shellsDir, { withFileTypes: true })
  .filter((e) => e.isDirectory() && fs.existsSync(path.join(shellsDir, e.name, 'passport.json')))
  .map((e) => e.name).sort();

/* 各壳 main 地标 id 与跳转链接类名（与 C05 适配器 DOM 契约一致）。 */
const SHELL_A11Y = {
  console: { mainId: 'hs-main', skipClass: 'hs-skip' },
  cooladmin: { mainId: 'ca-main', skipClass: 'ca-skip' },
  retiehe: { mainId: 'rt-main', skipClass: 'rt-skip' },
};

const ROUTE = '/demo/business/demo/page';
const session = { user: { name: '管理员', username: 'admin' }, csrf: 'test-csrf' };

const sampleProject = (shell) => ({
  id: 'demo',
  title: '演示项目',
  shell,
  theme: shell === 'cooladmin' ? 'admin-blue' : 'standard',
  runtime: 'host',
  sections: ['business'],
  modules: [{ section: 'business', title: '业务模块', icon: 'folder', pages: [{ title: '示例页', route: ROUTE, icon: 'file' }] }],
});

function renderFor(shell, pageModel) {
  const project = sampleProject(shell);
  return renderShellWithPort({
    platformDir: skeletonRoot,
    pageModel,
    currentProject: project,
    currentPage: project.modules[0].pages[0],
    mounted: [project, { id: 'console', title: '验收台', runtime: 'standalone', entry: '/console/' }],
    title: '示例页',
    session,
    profileName: 'dev',
    defaultShell: 'console',
    defaultTheme: 'standard',
  });
}

const fixtureModel = () => createPageModel({
  id: 'ledger',
  title: '流水台账',
  description: '先选项目，再按类别、状态或关键词查找流水。',
  requiredSlots: ['main', 'overlay'],
  actions: [h('a', { class: 'button', 'data-testid': 'ledger-action', href: '#create' }, '登记一条')],
  content: [h('section', { 'data-testid': 'ledger-table' }, [h('p', {}, '流水表格占位')])],
  slots: { overlay: [h('div', { 'data-testid': 'ledger-dialog' }, '登记流水对话框')] },
});

const openTags = (html, tag) => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'g'))].map((m) => m[0]);
const attrOf = (open, name) => (open.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];

test('地标结构：每壳恰好 1 个 main（id + tabindex=-1 + data-slot），存在 aria-label=主导航 的主导航', () => {
  for (const shell of SHELLS) {
    const cfg = SHELL_A11Y[shell];
    const html = renderVNodeToString(renderFor(shell, fixtureModel()));
    const mains = openTags(html, 'main');
    assert.equal(mains.length, 1, `${shell} 应有且仅有 1 个 main 地标`);
    const main = mains[0];
    assert.equal(attrOf(main, 'id'), cfg.mainId, `${shell} main 地标 id 应为 ${cfg.mainId}`);
    assert.equal(attrOf(main, 'tabindex'), '-1', `${shell} main 地标应 tabindex="-1"`);
    assert.ok(main.includes('data-slot="main"'), `${shell} main 地标应带 data-slot="main"`);
    const primaryNav = openTags(html, 'nav').find((n) => attrOf(n, 'aria-label') === '主导航');
    assert.ok(primaryNav, `${shell} 缺 aria-label="主导航" 的主导航地标`);
  }
});

test('跳转主内容：根首部跳链 class/href 指向 main id，文本「跳到主内容」', () => {
  for (const shell of SHELLS) {
    const cfg = SHELL_A11Y[shell];
    const html = renderVNodeToString(renderFor(shell, fixtureModel()));
    const skip = openTags(html, 'a').find((t) => (attrOf(t, 'class') || '').split(/\s+/).includes(cfg.skipClass));
    assert.ok(skip, `${shell} 缺跳转主内容链接 .${cfg.skipClass}`);
    assert.equal(attrOf(skip, 'href'), `#${cfg.mainId}`, `${shell} 跳链 href 应指向 #${cfg.mainId}`);
    assert.ok(html.includes('跳到主内容'), `${shell} 跳链缺文本「跳到主内容」`);
  }
});

test('当前页：主导航内当前页链接 aria-current="page" 且 href 为当前页 route', () => {
  for (const shell of SHELLS) {
    const html = renderVNodeToString(renderFor(shell, fixtureModel()));
    const current = openTags(html, 'a').filter((t) => attrOf(t, 'aria-current') === 'page');
    assert.ok(current.some((t) => attrOf(t, 'href') === ROUTE), `${shell} 导航缺当前页 aria-current=page 链接（${ROUTE}）`);
  }
});

test('全局入口可访问名：主题切换按钮有 aria-label；项目切换与用户菜单含可读文本', () => {
  for (const shell of SHELLS) {
    const html = renderVNodeToString(renderFor(shell, fixtureModel()));
    const themeBtn = openTags(html, 'button').find((b) => attrOf(b, 'data-shell-action') === 'theme-toggle');
    assert.ok(themeBtn, `${shell} 缺主题切换按钮`);
    assert.ok(attrOf(themeBtn, 'aria-label'), `${shell} 主题切换按钮缺 aria-label`);
    assert.ok(html.includes('演示项目'), `${shell} 项目切换缺项目名可读文本`);
    assert.ok(/管理员|登录/.test(html), `${shell} 用户菜单缺用户名或「登录」可读文本`);
  }
});

test('装饰图标语义：全部 svg 图标 aria-hidden="true"，不进入可访问名树', () => {
  for (const shell of SHELLS) {
    const html = renderVNodeToString(renderFor(shell, fixtureModel()));
    const svgs = openTags(html, 'svg');
    assert.ok(svgs.length > 0, `${shell} 应渲染装饰图标`);
    for (const s of svgs) assert.equal(attrOf(s, 'aria-hidden'), 'true', `${shell} 装饰图标应 aria-hidden="true"`);
  }
});

test('样式与几何声明：look.css 含 reduced-motion 与 :focus-visible；geometry.mjs 存在；motion-reduce 为 provided', () => {
  for (const shell of SHELLS) {
    const look = fs.readFileSync(path.join(shellsDir, shell, 'look.css'), 'utf8');
    assert.ok(look.includes('@media (prefers-reduced-motion'), `${shell} look.css 缺 prefers-reduced-motion 媒体查询`);
    assert.ok(look.includes(':focus-visible'), `${shell} look.css 缺 :focus-visible 焦点可见样式`);
    assert.ok(fs.existsSync(path.join(shellsDir, shell, 'src/geometry.mjs')), `${shell} 缺 src/geometry.mjs 断点/几何声明`);
    const cap = JSON.parse(fs.readFileSync(path.join(shellsDir, shell, 'capabilities.json'), 'utf8'));
    assert.equal(cap.features['motion-reduce']?.state, 'provided', `${shell} 须声明 motion-reduce: provided`);
  }
});



test('设置中心可访问性：模态框 role=dialog/aria-modal/aria-labelledby 指向标题；左侧分类列表 role=tablist + tab（aria-selected/aria-controls）与右侧 tabpanel（aria-labelledby）成对；关闭按钮有 aria-label；偏好分组用 fieldset+legend；默认 hidden', () => {
  for (const shell of SHELLS) {
    const html = renderVNodeToString(renderFor(shell, fixtureModel()));
    const layer = openTags(html, 'div').find((t) => /\bdata-settings-layer\b/.test(t));
    assert.ok(layer, `${shell} 缺设置中心层`);
    assert.ok(/\bhidden\b/.test(layer), `${shell} 设置中心层应默认 hidden`);
    const dialog = openTags(html, 'div').find((t) => /\bdata-settings-dialog\b/.test(t));
    assert.ok(dialog, `${shell} 缺设置对话框`);
    assert.equal(attrOf(dialog, 'role'), 'dialog', `${shell} 应 role=dialog`);
    assert.equal(attrOf(dialog, 'aria-modal'), 'true', `${shell} 应 aria-modal=true`);
    const titleId = attrOf(dialog, 'aria-labelledby');
    assert.ok(titleId && html.includes(`id="${titleId}"`), `${shell} aria-labelledby 应指向存在的标题 id`);
    const tablist = openTags(html, 'nav').find((t) => attrOf(t, 'role') === 'tablist');
    assert.ok(tablist && attrOf(tablist, 'aria-orientation') === 'vertical' && attrOf(tablist, 'aria-label'), `${shell} 缺左侧分类 tablist（垂直 + 可访问名）`);
    const tabs = openTags(html, 'button').filter((b) => attrOf(b, 'role') === 'tab');
    assert.ok(tabs.length >= 2, `${shell} 分类列表应至少含 2 个分类`);
    for (const tab of tabs) {
      const controls = attrOf(tab, 'aria-controls');
      assert.ok(controls && html.includes(`id="${controls}"`), `${shell} tab 的 aria-controls 应指向存在的面板`);
      assert.ok(attrOf(tab, 'aria-selected') === 'true' || attrOf(tab, 'aria-selected') === 'false', `${shell} tab 应有 aria-selected`);
    }
    const panels = openTags(html, 'section').filter((t) => attrOf(t, 'role') === 'tabpanel');
    assert.ok(panels.length >= 2, `${shell} 应至少渲染 2 个分类面板`);
    for (const panel of panels) {
      const labelled = attrOf(panel, 'aria-labelledby');
      assert.ok(labelled && html.includes(`id="${labelled}"`), `${shell} tabpanel 的 aria-labelledby 应指向存在的 tab`);
    }
    assert.equal(panels.filter((t) => /\bhidden\b/.test(t)).length, panels.length - 1, `${shell} 默认仅首个面板可见、其余 hidden`);
    const closeBtn = openTags(html, 'button').find((b) => attrOf(b, 'data-settings-action') === 'close');
    assert.ok(closeBtn && attrOf(closeBtn, 'aria-label'), `${shell} 关闭按钮缺 aria-label`);
    const legends = [...html.matchAll(/<legend[^>]*>([^<]*)<\/legend>/g)].map((m) => m[1]);
    for (const need of ['外壳', '主题套', '深浅色']) assert.ok(legends.some((l) => l.includes(need)), `${shell} 缺 legend「${need}」`);
  }
});
