import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateShellForm } from '../../public/contracts/shell-slots/src/index.ts';
import { renderShowcasePreview, showcaseCatalogViews } from '../../app/showcase/index.ts';
import { createAppServer } from '../../app/hosts/node-http/server.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const FRONTEND = path.join(REPO_ROOT, 'platform/frontend');
const FORMS_DIR = path.join(FRONTEND, 'shells/forms');

/** 六族外壳：一个族一个资产目录，目录名就是资产 id。 */
const FORM_IDS = ['region-1', 'region-2', 'region-3', 'region-4', 'region-5', 'region-6'] as const;

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

test('六族外壳各自是资产：声明通过外壳契约，渲染归属只写一处，目录里没有静态示例页', () => {
  const dirs = fs.readdirSync(FORMS_DIR, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name).sort();
  assert.deepEqual(dirs, [...FORM_IDS].sort(), '形态目录就是六族，不多不少');
  for (const id of FORM_IDS) {
    const base = path.join(FORMS_DIR, id);
    const form = readJson<{ declaration?: Record<string, unknown> }>(path.join(base, 'form.json'));
    const validation = validateShellForm(form.declaration);
    assert.deepEqual(validation, { ok: true, errors: [] }, `${id} 的形态声明应通过 kaiwu.shell-slots 校验`);
    const manifest = readJson<{ version: string; preview?: { renderer?: string; views?: string } }>(path.join(base, 'manifest.json'));
    assert.ok(manifest.preview?.renderer, `${id} 必须说清由谁渲染`);
    assert.equal(manifest.preview.views, undefined, `${id} 不编视图清单：它自己就是唯一视图，由宿主派生`);
    assert.ok(fs.existsSync(path.join(base, 'manifest.json')), `${id} 要有能力描述`);
    assert.equal(fs.existsSync(path.join(base, 'examples')), false, `${id} 不应再维护静态示例 HTML`);
    assert.equal(fs.existsSync(path.join(base, 'preview')), false, `${id} 不应再维护静态预览 HTML`);
    assert.equal(fs.existsSync(path.join(base, 'views')), false, `${id} 不另建视图目录`);
  }
  // 实现在仓库里只是渲染器：不再自带资产预览声明，因此不出现在资产中心。
  for (const impl of ['partition', 'console', 'topnav']) {
    const manifest = readJson<{ preview?: unknown }>(path.join(FRONTEND, 'shells/implementations', impl, 'manifest.json'));
    assert.equal(manifest.preview, undefined, `${impl} 是实现库，不再声明资产预览`);
    assert.equal(fs.existsSync(path.join(FRONTEND, 'shells/implementations', impl, 'views')), false, `${impl} 不再持有视图清单目录`);
  }
});

test('资产体验中心把六族列成资产，各一个默认视图，桌面/平板/手机三端路由齐备', () => {
  const catalog = showcaseCatalogViews(FRONTEND);
  const layouts = catalog.filter((item) => item.kind === 'layout' && item.category === 'app-shell');
  assert.deepEqual(layouts.map((item) => item.asset).sort(), [...FORM_IDS].sort(), '布局维度只列六族资产');
  for (const layout of layouts) {
    assert.equal(layout.renderable, true, `${layout.asset} 应能直接渲染`);
    assert.deepEqual(layout.views.map((view) => view.id), ['default'], `${layout.asset} 只有一个视图——它自己`);
    const view = layout.views[0]!;
    assert.deepEqual(view.ends.map((end) => end.id), ['desktop', 'tablet', 'mobile'], `${layout.asset} 三端齐全`);
    assert.equal(view.previewUrl, `/assets/preview/${layout.asset}?view=default&theme=light&end=desktop`);
    assert.equal(view.previewUrls.dark.mobile, `/assets/preview/${layout.asset}?view=default&theme=dark&end=mobile`);
    assert.equal(view.themes.length, 2, `${layout.asset} 明暗两套`);
  }
  // 实现库与形态资产不再重复出现在目录里。
  assert.equal(catalog.some((item) => item.asset === 'console' || item.asset === 'topnav' || item.asset === 'partition'), false, '实现不再作为资产出现');
});

test('通用预览宿主按形态渲染真界面：区结构、主题、样式入口都对得上', () => {
  const full = renderShowcasePreview('region-1', { theme: 'light', end: 'desktop' }, FRONTEND);
  assert.equal(full.status, 200);
  assert.match(full.html, /<html lang="zh-CN" data-theme="cockpit">/);
  assert.ok(full.html.includes('/assets/partition-shell.css'), '全画布形态由分区实现渲染');
  assert.ok(!full.html.includes('kw-tabbar') && !full.html.includes('kw-bottom-wrap'), '全画布形态没有页签带与底栏');

  const five = renderShowcasePreview('region-5', { theme: 'dark', end: 'tablet' }, FRONTEND);
  assert.equal(five.status, 200);
  assert.match(five.html, /data-theme="cockpit-dark"/);
  assert.ok(five.html.includes('/assets/partition-shell.css'), '五区形态由分区实现渲染');
  for (const marker of ['data-kw-partition="region-5"', 'data-kw-region="side"', 'data-kw-region="header"', 'data-kw-region="tabstrip"', 'data-kw-region="bottom"']) {
    assert.ok(five.html.includes(marker), '五区形态缺少结构：' + marker);
  }

  // 点名一套布局：同一外壳换档，画出来的就是那档的栅格。
  const fiveVs = renderShowcasePreview('region-5', { theme: 'light', end: 'desktop', algorithm: 'vs-code' }, FRONTEND);
  assert.equal(fiveVs.status, 200);
  assert.match(fiveVs.html, /grid-template-columns:48px 300px/, '点名 vs-code 档就该按 48 图标条 + 300 侧栏排');
  assert.equal(renderShowcasePreview('region-5', { theme: 'light', end: 'desktop', algorithm: 'nope' }, FRONTEND).status, 400, '没挂在这套外壳下的档名要 400，不静默回默认');
  const railPanel = renderShowcasePreview('region-3', { theme: 'light', end: 'desktop', algorithm: 'vs-code' }, FRONTEND);
  assert.equal(railPanel.status, 200);
  assert.match(railPanel.html, /grid-template-columns:48px 300px/, 'vs-code 档是 48 图标条 + 300 面板');
  // 行业口径：图标条接一级入口（图标），旁边的侧栏接当前模块的二级导航与搜索，
  // 树不再挤进 48px。——48 宽的条装不下树，先前的「侧栏承载主导航」是把它硬塞错位。
  assert.match(railPanel.html, /data-kw-region="rail"[\s\S]*?data-kw-slot="primary-nav"/, '图标条承载一级导航');
  assert.match(railPanel.html, /data-kw-region="side"[\s\S]*?data-kw-slot="secondary-nav"/, '图标条右侧的侧栏承载二级导航');

  const three = renderShowcasePreview('region-6', { theme: 'light', end: 'mobile' }, FRONTEND);
  assert.equal(three.status, 200, '三层上带形态在手机端也要能出图');

  const badTheme = renderShowcasePreview('region-1', { theme: 'blue', end: 'desktop' }, FRONTEND);
  assert.equal(badTheme.status, 400);
  assert.ok(badTheme.html.includes('不支持主题'));
  const badEnd = renderShowcasePreview('region-1', { theme: 'light', end: 'watch' }, FRONTEND);
  assert.equal(badEnd.status, 400);
  assert.ok(badEnd.html.includes('不支持端'));
  assert.equal(renderShowcasePreview('no-such-form', { theme: 'light', end: 'desktop' }, FRONTEND).status, 404);
});

test('基础组件按同一契约声明活样例，十个组件都能在预览宿主里跑起来', () => {
  const views = showcaseCatalogViews(FRONTEND);
  const components = views.filter((item) => item.kind === 'component');
  assert.deepEqual(components.map((item) => item.asset).sort(), ['button', 'cascade-dropdown', 'checkbox', 'dialog', 'input', 'select', 'switch', 'table', 'tabs', 'toast']);
  for (const view of components) {
    assert.equal(view.renderable, true, `${view.asset} 应登记平台侧渲染适配器`);
    assert.ok(view.views.length >= 2, `${view.asset} 至少声明两个视图`);
    for (const assetView of view.views) {
      const preview = renderShowcasePreview(view.asset, { view: assetView.id, theme: 'light', end: assetView.ends[0]!.id }, FRONTEND);
      assert.equal(preview.status, 200, `${view.asset} · ${assetView.id} 应能直接渲染`);
      assert.ok(preview.html.includes('class="demo-page"'), `${view.asset} 预览应带平台示例版式`);
      assert.ok(preview.html.includes('<link rel="stylesheet" href="/assets/'), `${view.asset} 预览应走统一资产路由`);
    }
  }
  const tabsLevels = renderShowcasePreview('tabs', { view: 'levels', theme: 'light', end: 'desktop' }, FRONTEND);
  assert.match(tabsLevels.html, /data-kw-mount="tabs"/, '页签样例由绑定挂载');
  assert.ok(tabsLevels.html.includes('/preview-client.js'), '组件预览与外壳预览共用同一个预览客户端');
  const button = renderShowcasePreview('button', { view: 'variants', theme: 'light', end: 'desktop' }, FRONTEND);
  assert.match(button.html, /class="button[^"]*"/, '按钮预览应渲染真实组件类名');
  assert.match(button.html, /class="demo-group"/, '按钮预览应按场景分组，而不是一根长列表');
});

test('统一应用 HTTP：一级「App Shell」下六族可切换、每族内多套布局可切，画布跟着换，预览与错误处理都通', async () => {
  const handle = createAppServer({ workspace: path.join(REPO_ROOT, '.no-such-workspace'), port: 0 });
  await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
  const address = handle.server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const base = `http://127.0.0.1:${port}`;
  try {
    const page = await (await fetch(base + '/api/page?route=assets.catalog&facet=layout')).json() as { html: string; navigation: { primaryHtml: string; breadcrumbHtml: string; local: boolean } };
    assert.ok(page.html.includes('data-aw-ov-canvas'), '资产总览应有固定导航加大画布');
    assert.ok(page.html.includes('data-aw-ov-controls'), '画布上方应有布局等维度控件');
    assert.ok(page.html.includes('data-aw-ov-iframe'), '画布用 iframe 跑真界面预览');
    assert.equal(page.html.includes('aw-side'), false, '资产页不得再自绘侧栏');
    assert.equal(page.navigation.local, false, '资产中心挂在主导航子树，不替换主导航');
    for (const category of ['app-shell', 'slots', 'blocks', 'components', 'themes', 'contracts', 'patterns']) {
      assert.ok(new RegExp('data-(?:group|nav)="assets\\.cat\\.' + category + '"').test(page.navigation.primaryHtml), '局部导航缺少分类：' + category);
    }
    // 13 种形态直接挂在一级「布局」下，且不再挂视图子节点（形态只有一种样子）。
    for (const form of FORM_IDS) {
      assert.ok(new RegExp('data-(?:group|nav)="assets\\.form\\.' + form + '"').test(page.navigation.primaryHtml), '形态没有挂在一级「布局」下：' + form);
    }
    assert.equal(new RegExp('assets\\.view\\.(?:' + FORM_IDS.join('|') + ')\\.').test(page.navigation.primaryHtml), false, '形态不出视图子节点');
    assert.ok(page.html.includes('src="/assets/preview/'), '画布跑真界面预览');

    for (const form of FORM_IDS) {
      const selected = await (await fetch(`${base}/api/page?route=assets.catalog&facet=app&shell=${form}`)).json() as { html: string };
      assert.ok(selected.html.includes(`src="/assets/preview/${form}?view=default&amp;theme=light&amp;end=desktop&amp;algorithm=`), '点外壳后画布应切到该外壳：' + form);
    }
    // 同一外壳换布局：地址带 algorithm，画布跟着换档。
    const jira = await (await fetch(`${base}/api/page?route=assets.catalog&facet=app&shell=region-2&algorithm=jira`)).json() as { html: string };
    assert.ok(jira.html.includes('algorithm=jira'), '点名哪套布局，画布地址就带哪套');
    for (const form of FORM_IDS) {
      assert.ok(page.html.includes(form), '总览的画布应能点到每种形态：' + form);
    }

    const preview = await fetch(base + '/assets/preview/region-3?theme=dark&end=mobile');
    assert.equal(preview.status, 200);
    assert.match(preview.headers.get('content-type') ?? '', /text\/html/);
    assert.match(await preview.text(), /data-theme="cockpit-dark"/);

    // 预览默认只有这套界面本身：调试结论不进默认路径，要看得显式点名，且是浮层（不改外壳几何）。
    const plain = await (await fetch(base + '/assets/preview/region-5?view=default&end=desktop&algorithm=standard')).text();
    assert.equal(plain.includes('<section class="kw-pt-trail"'), false, '默认不叠调试表');
    const withTrail = await (await fetch(base + '/assets/preview/region-5?view=default&end=desktop&algorithm=standard&trail=1')).text();
    assert.ok(withTrail.includes('<section class="kw-pt-trail"'), 'trail=1 时才叠');
    assert.match(withTrail, /\.kw-pt-trail \{\s*position: fixed/, '调试表是浮层，不能挤占外壳几何');

    const unsupportedEnd = await fetch(base + '/assets/preview/region-1?theme=light&end=watch');
    assert.equal(unsupportedEnd.status, 400);
    assert.ok((await unsupportedEnd.text()).includes('不支持端'));

    assert.equal((await fetch(base + '/assets/preview/no-such-form')).status, 404);

    const api = await (await fetch(base + '/api/context')).json() as { counts: { showcase: number; showcaseStories: number } };
    const views = showcaseCatalogViews(FRONTEND);
    assert.equal(api.counts.showcase, views.length, '上下文统计的资产数应与自动发现一致');
    assert.equal(api.counts.showcaseStories, views.reduce((total, item) => total + item.views.length, 0), '视图数应与各资产声明一致');
  } finally {
    await new Promise<void>((resolve) => { handle.server.close(() => resolve()); handle.server.closeAllConnections(); });
  }
});
