import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAssetPreviewCatalog } from '../../public/contracts/asset-preview/src/index.ts';
import { renderShowcasePreview, showcaseCatalogViews } from '../../app/showcase/index.ts';
import { createAppServer } from '../../app/hosts/node-http/server.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const FRONTEND = path.join(REPO_ROOT, 'platform/frontend');
const CONSOLE_DIR = path.join(FRONTEND, 'shells/implementations/console');

test('资产预览契约校验 Console stories，且静态示例页已退出入口', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(CONSOLE_DIR, 'manifest.json'), 'utf8')) as { version: string; preview?: { stories?: string } };
  assert.equal(manifest.preview?.stories, 'stories/console-shell.json');
  const raw = JSON.parse(fs.readFileSync(path.join(CONSOLE_DIR, 'stories/console-shell.json'), 'utf8')) as { version?: string };
  const result = validateAssetPreviewCatalog(raw);
  assert.deepEqual(result, { ok: true, errors: [] });
  assert.equal(raw.version, undefined, '资产版本只在 manifest 声明一次，stories 不再重复');
  assert.equal(fs.existsSync(path.join(CONSOLE_DIR, 'examples/cockpit-shell.html')), false, '不应再维护静态示例 HTML');
  assert.equal(fs.existsSync(path.join(CONSOLE_DIR, 'preview/index.html')), false, '不应再维护静态预览 HTML');
});

test('资产体验中心按 manifest.preview 自动发现 Console 故事并生成预览路由', () => {
  const views = showcaseCatalogViews(FRONTEND);
  const consoleView = views.find((item) => item.asset === 'console');
  assert.ok(consoleView, '应发现 console 资产');
  assert.equal(consoleView.renderable, true);
  assert.equal(consoleView.kind, 'layout');
  assert.equal(consoleView.category, 'app-shell');
  assert.deepEqual(consoleView.stories.map((story) => story.id), ['overview', 'navigation-states', 'mobile-drawer']);
  const overview = consoleView.stories[0]!;
  assert.deepEqual(overview.ends.map((end) => end.id), ['desktop', 'tablet', 'mobile']);
  assert.equal(overview.defaultEnd, 'desktop');
  assert.equal(overview.previewUrl, '/assets/preview/console?story=overview&theme=light&end=desktop');
  assert.equal(overview.previewUrls.dark.desktop, '/assets/preview/console?story=overview&theme=dark&end=desktop');
  assert.equal(overview.previewUrls.light.mobile, '/assets/preview/console?story=overview&theme=light&end=mobile');
  const states = consoleView.stories[1]!;
  assert.deepEqual(states.ends.map((end) => end.id), ['desktop', 'tablet']);
  const drawer = consoleView.stories[2]!;
  assert.deepEqual(drawer.ends.map((end) => end.id), ['mobile']);
  assert.equal(drawer.defaultEnd, 'mobile');
});

test('资产体验中心自动发现已注册的 topnav 布局资产并生成三端故事路由', () => {
  const views = showcaseCatalogViews(FRONTEND);
  const topnavView = views.find((item) => item.asset === 'topnav');
  assert.ok(topnavView, '应发现 topnav 布局资产');
  assert.equal(topnavView.renderable, true);
  assert.equal(topnavView.kind, 'layout');
  assert.equal(topnavView.category, 'app-shell');
  assert.deepEqual(topnavView.stories.map((story) => story.id), ['overview', 'navigation-menu', 'mobile-drawer']);
  const overview = topnavView.stories[0]!;
  assert.deepEqual(overview.ends.map((end) => end.id), ['desktop', 'tablet', 'mobile']);
  assert.equal(overview.defaultEnd, 'desktop');
  assert.equal(overview.previewUrl, '/assets/preview/topnav?story=overview&theme=light&end=desktop');
  assert.equal(overview.previewUrls.dark.desktop, '/assets/preview/topnav?story=overview&theme=dark&end=desktop');
  assert.equal(overview.previewUrls.light.mobile, '/assets/preview/topnav?story=overview&theme=light&end=mobile');
  assert.ok(overview.slots.includes('primary-nav') && overview.slots.includes('main'));
});

test('通用预览宿主渲染 topnav 整页：顶栏结构、主题与图标规格，不包含侧栏/标签带/底栏', () => {
  const light = renderShowcasePreview('topnav', { story: 'overview', theme: 'light', end: 'desktop' }, FRONTEND);
  assert.equal(light.status, 200);
  const html = light.html;
  assert.match(html, /<html lang="zh-CN" data-theme="cockpit">/);
  for (const marker of ['data-shell-layout="topnav"', 'data-region="header"', 'data-region="content"', 'data-region="drawer"', 'data-region="overlay"', 'id="nav-main"', 'id="nav-drawer"', 'id="overlay"', 'id="project-switcher-btn"', 'id="account-trigger"']) {
    assert.ok(html.includes(marker), '预览缺少结构：' + marker);
  }
  assert.ok(!html.includes('kw-rail'), 'topnav 预览不应出现侧栏');
  assert.ok(!html.includes('kw-tabbar'), 'topnav 预览不应出现标签带');
  assert.ok(!html.includes('kw-bottom-wrap'), 'topnav 预览不应出现底栏');
  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(links.length, 23, '预览应加载完整 23 份驾驶舱资产样式（令牌 + 原语 + 全部组件皮肤 + 列表页模板 + 3 套主题外观）');
  assert.ok(links.every((href) => href?.startsWith('/assets/')));
  assert.ok(links.includes('/assets/topnav-shell.css'));
  assert.ok(!links.includes('/assets/shell.css'));
  const dark = renderShowcasePreview('topnav', { story: 'overview', theme: 'dark', end: 'tablet' }, FRONTEND);
  assert.equal(dark.status, 200);
  assert.match(dark.html, /<html lang="zh-CN" data-theme="cockpit-dark">/);
  assert.match(dark.html, /data-top-action="theme"[^>]*aria-pressed="true"/);
  const states = renderShowcasePreview('topnav', { story: 'navigation-menu', theme: 'light', end: 'desktop' }, FRONTEND);
  assert.equal(states.status, 200);
  assert.match(states.html, /aria-expanded="true"[\s\S]*?class="tn-menu-panel kw-panel" role="menu">/);
  assert.match(states.html, /is-planned/);
  assert.match(states.html, /is-disabled/);
  const drawer = renderShowcasePreview('topnav', { story: 'mobile-drawer', theme: 'light', end: 'mobile' }, FRONTEND);
  assert.equal(drawer.status, 200);
  assert.match(drawer.html, /id="nav-drawer"[^>]*data-open="true"/, '手机抽屉故事由模型声明默认展开抽屉');
  const unsupported = renderShowcasePreview('topnav', { story: 'navigation-menu', theme: 'light', end: 'mobile' }, FRONTEND);
  assert.equal(unsupported.status, 400);
  assert.match(unsupported.html, /不支持端/);
});

test('通用预览宿主渲染 Console 整页：驾驶舱资产栈、五区结构、主题与图标规格', () => {
  const light = renderShowcasePreview('console', { story: 'overview', theme: 'light', end: 'desktop' }, FRONTEND);
  assert.equal(light.status, 200);
  const html = light.html;
  assert.match(html, /<html lang="zh-CN" data-theme="cockpit">/);
  for (const marker of ['class="kw-shell"', 'class="kw-rail kw-panel"', 'class="kw-rail-space"', 'class="kw-main-col"', 'class="kw-topbar-band kw-panel"', 'class="kw-center kw-panel"', 'class="kw-bottom-wrap kw-panel"', 'id="nav-drawer"', 'id="overlay"', 'class="kw-toolbar-float"', 'class="kw-view-toggle"', 'class="kw-save-chip"']) {
    assert.ok(html.includes(marker), '预览缺少结构：' + marker);
  }
  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(links.length, 23, '预览应加载完整 23 份驾驶舱资产样式（令牌 + 原语 + 全部组件皮肤 + 列表页模板 + 3 套主题外观）');
  assert.ok(links.every((href) => href?.startsWith('/assets/')), '预览样式应走统一应用的资产路由');
  assert.ok(!html.includes('design-tokens') && !html.includes('look.css'));
  const withoutSprite = html.replace(/<svg\b[^>]*data-kaiwu-sprite[^>]*>/g, '');
  // 组件图标槽内的 svg 由组件皮肤自己给尺寸（如 button 的 .button__icon > svg）；其余内联 svg 一律必须走 .kw-icon 原语。
  const withoutComponentIcons = withoutSprite.replace(/<span class="button__icon"[^>]*><svg\b[^>]*>[\s\S]*?<\/svg><\/span>/g, '');
  const svgTags = withoutComponentIcons.match(/<svg\b[^>]*>/g) ?? [];
  const untagged = svgTags.filter((tag) => !/class="kw-icon(?:\s|")/.test(tag));
  assert.ok(svgTags.length > 0 && untagged.length === 0, `组件图标槽之外的内联 svg 必须挂 .kw-icon（${untagged.length} 个未挂）`);
  const styleBlock = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(styleBlock), '预览局部样式不得写死颜色');
  assert.ok(!/--(color|space|text|radius|sh)-/.test(styleBlock), '预览局部样式不得消费旧令牌前缀');

  const dark = renderShowcasePreview('console', { story: 'overview', theme: 'dark', end: 'tablet' }, FRONTEND);
  assert.equal(dark.status, 200);
  assert.match(dark.html, /<html lang="zh-CN" data-theme="cockpit-dark">/);
  assert.match(dark.html, /data-top-action="theme"[^>]*aria-pressed="true"/);

  const states = renderShowcasePreview('console', { story: 'navigation-states', theme: 'light', end: 'desktop' }, FRONTEND);
  assert.equal(states.status, 200);
  assert.match(states.html, /is-planned/);
  assert.match(states.html, /is-disabled/);
  assert.match(states.html, /aria-disabled="true"/);

  const drawer = renderShowcasePreview('console', { story: 'mobile-drawer', theme: 'light', end: 'mobile' }, FRONTEND);
  assert.equal(drawer.status, 200);
  assert.ok(drawer.html.includes('data-open="true"'), '手机抽屉故事由模型声明默认展开抽屉');

  const unsupported = renderShowcasePreview('console', { story: 'navigation-states', theme: 'light', end: 'mobile' }, FRONTEND);
  assert.equal(unsupported.status, 400);
  assert.match(unsupported.html, /不支持端/);
});

test('基础组件按同一契约声明活样例，十个组件都能在预览宿主里跑起来', () => {
  const views = showcaseCatalogViews(FRONTEND);
  const components = views.filter((item) => item.kind === 'component');
  assert.deepEqual(components.map((item) => item.asset).sort(), ['button', 'cascade-dropdown', 'checkbox', 'dialog', 'input', 'select', 'switch', 'table', 'tabs', 'toast']);
  for (const view of components) {
    assert.equal(view.renderable, true, `${view.asset} 应登记平台侧渲染适配器`);
    assert.ok(view.stories.length >= 2, `${view.asset} 至少声明两个故事`);
    for (const story of view.stories) {
      const preview = renderShowcasePreview(view.asset, { story: story.id, theme: 'light', end: story.ends[0]!.id }, FRONTEND);
      assert.equal(preview.status, 200, `${view.asset} · ${story.id} 应能直接渲染`);
      assert.ok(preview.html.includes('class="demo-page"'), `${view.asset} 预览应带平台示例版式`);
      assert.ok(preview.html.includes('<link rel="stylesheet" href="/assets/'), `${view.asset} 预览应走统一资产路由`);
    }
  }
  const tabsLevels = renderShowcasePreview('tabs', { story: 'levels', theme: 'light', end: 'desktop' }, FRONTEND);
  assert.match(tabsLevels.html, /data-kw-mount="tabs"/, '页签样例由绑定挂载');
  assert.ok(tabsLevels.html.includes('/preview-client.js'), '组件预览与外壳预览共用同一个预览客户端');
  assert.equal((tabsLevels.html.match(/<script>(?![\s\S]*?preview-client)/g) ?? []).length, 0, '组件预览不再内联任何行为脚本');
  const button = renderShowcasePreview('button', { story: 'variants', theme: 'light', end: 'desktop' }, FRONTEND);
  assert.match(button.html, /class="button[^"]*"/, '按钮预览应渲染真实组件类名');
  assert.match(button.html, /class="demo-group"/, '按钮预览应按场景分组，而不是一根长列表');
  const dialog = renderShowcasePreview('dialog', { story: 'notice', theme: 'light', end: 'desktop' }, FRONTEND);
  assert.match(dialog.html, /class="dialog__header"[\s\S]*class="dialog__close"/, '对话框关闭键应在标题栏内');
  const tableMobile = renderShowcasePreview('table', { story: 'default', theme: 'light', end: 'mobile' }, FRONTEND);
  assert.equal(tableMobile.status, 200);
});

test('统一应用 HTTP：应用内工作台、多端预览路由、错误处理与 API 上下文', async () => {
  const handle = createAppServer({ workspace: path.join(REPO_ROOT, '.no-such-workspace'), port: 0 });
  await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
  const address = handle.server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const base = `http://127.0.0.1:${port}`;
  try {
    const page = await (await fetch(base + '/api/page?route=assets.catalog&asset=console&story=overview&layout=console')).json() as { html: string; navigation: { primaryHtml: string; breadcrumbHtml: string; local: boolean } };
    assert.ok(page.html.includes('data-aw-root'), '资产页应为应用内工作台');
    assert.equal(page.html.includes('aw-side'), false, '资产页不得再自绘侧栏');
    assert.equal(page.navigation.local, false, '资产中心挂在主导航子树，不替换主导航');
    for (const category of ['slot', 'page-template', 'block', 'component', 'theme', 'contract', 'category']) {
      assert.ok(new RegExp('data-(?:group|nav)="assets\\.cat\\.' + category + '"').test(page.navigation.primaryHtml), '局部导航缺少分类：' + category);
    }
    assert.equal(/data-(?:group|nav)="assets\.cat\.app-shell"/.test(page.navigation.primaryHtml), false, '「应用外壳」不再作为与「布局」并行的分类存在');
    // 13 种形态全部挂在一级「布局」下；有活样例的是可展开分组，没有样例的退成单页节点。
    for (const form of [
      'full-canvas', 'header-content', 'sidebar-content', 'rail-content', 'rail-panel-content',
      'header-sidebar-content', 'header-full-sidebar-content', 'header-sidebar-content-footer',
      'header-tabs-content', 'header-tabs-sidebar-content-footer', 'header-content-bottomnav',
      'sidebar-content-panel-footer', 'header3-sidebar-content-footer',
    ]) {
      assert.ok(
        new RegExp('data-(?:group|nav)="assets\\.form\\.' + form + '"').test(page.navigation.primaryHtml),
        '形态没有挂在一级「布局」下：' + form,
      );
    }
    // 现网驾驶舱实现承载默认形态，它的三个样例挂在那个形态下；顶栏实现已转为保留位，样例不进主导航。
    for (const key of ['console::overview', 'console::navigation-states', 'console::mobile-drawer']) {
      const [asset, story] = key.split('::');
      assert.ok(page.navigation.primaryHtml.includes('data-nav="assets.story.' + asset + '.' + story + '"'), '局部导航缺少故事：' + key);
    }
    assert.equal(page.navigation.breadcrumbHtml, '', '全局主导航页面不输出内容区面包屑');
    assert.equal((page.html.match(/data-aw-frame="/g) ?? []).length, 3, '默认并排展示桌面/平板/手机三端');
    assert.ok(page.html.includes('src="/assets/preview/console?story=overview&amp;theme=light&amp;end=desktop"'));
    assert.ok(page.html.includes('src="/assets/preview/console?story=overview&amp;theme=light&amp;end=mobile"'));
    assert.ok(!page.html.includes('target="_blank"'), '应用内工作台不应再跳新标签');
    assert.ok(!page.html.includes('打开整页预览'), '旧画廊入口应退出');
    assert.ok(page.html.includes('id="aw-config"'), '工作台应内嵌多端预览配置供客户端切换');
    assert.ok(page.html.includes('class="table-shell"'), '资产目录表格保留（由 table 组件产出）');

    const deep = await (await fetch(base + '/api/page?route=assets.catalog&asset=console&story=navigation-states&ends=tablet&theme=dark')).json() as { html: string };
    assert.equal((deep.html.match(/data-aw-frame="/g) ?? []).length, 1, '单端模式只渲染对应端');
    assert.ok(deep.html.includes('data-aw-frame="tablet"'));
    assert.ok(deep.html.includes('src="/assets/preview/console?story=navigation-states&amp;theme=dark&amp;end=tablet"'));
    assert.match(deep.html, /data-aw-story-title(?:="")?>导航状态与分组/, '故事标题由 React 绑定渲染并保留 data 标记');

    const preview = await fetch(base + '/assets/preview/console?story=overview&theme=dark&end=mobile');
    assert.equal(preview.status, 200);
    assert.match(preview.headers.get('content-type') ?? '', /text\/html/);
    const previewHtml = await preview.text();
    assert.match(previewHtml, /data-theme="cockpit-dark"/);
    assert.ok(previewHtml.includes('class="kw-shell"'));

    const mobile = await fetch(base + '/assets/preview/console?story=mobile-drawer&theme=light&end=mobile');
    assert.equal(mobile.status, 200);
    assert.match(await mobile.text(), /window\.__KAIWU_PREVIEW__ = \{/, '预览页应以可序列化载荷交给预览客户端');

    const unsupportedEnd = await fetch(base + '/assets/preview/console?story=navigation-states&theme=light&end=mobile');
    assert.equal(unsupportedEnd.status, 400);
    assert.ok((await unsupportedEnd.text()).includes('不支持端'));

    const badTheme = await fetch(base + '/assets/preview/console?story=overview&theme=blue&end=desktop');
    assert.equal(badTheme.status, 400);
    const badThemeText = await badTheme.text();
    assert.ok(badThemeText.includes('不支持主题'));
    assert.ok(!badThemeText.includes('<script>'));

    assert.equal((await fetch(base + '/assets/preview/console?story=missing')).status, 404);
    assert.equal((await fetch(base + '/assets/preview/no-such-asset')).status, 404);

    const topnavPreview = await fetch(base + '/assets/preview/topnav?story=overview&theme=light&end=mobile');
    assert.equal(topnavPreview.status, 200);
    const topnavHtml = await topnavPreview.text();
    assert.ok(topnavHtml.includes('data-shell-layout="topnav"') && topnavHtml.includes('id="nav-drawer"'));
    assert.ok(!topnavHtml.includes('kw-rail'));
    const topnavCss = await fetch(base + '/assets/topnav-shell.css');
    assert.equal(topnavCss.status, 200);
    assert.match(topnavCss.headers.get('content-type') ?? '', /text\/css/);

    const api = await (await fetch(base + '/api/context')).json() as { counts: { showcase: number; showcaseStories: number } };
    const views = showcaseCatalogViews(FRONTEND);
    assert.equal(api.counts.showcase, views.length, '上下文统计的资产数应与自动发现一致');
    assert.equal(api.counts.showcaseStories, views.reduce((total, view) => total + view.stories.length, 0), '故事数应与各资产声明一致');
  } finally {
    await new Promise<void>((resolve) => { handle.server.close(() => resolve()); handle.server.closeAllConnections(); });
  }
});
