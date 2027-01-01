import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAppContext } from '../../app/context.ts';
import { createAppServer } from '../../app/hosts/node-http/server.ts';
import { renderNavigationUpdate, renderShellDocument } from '../../app/render.ts';
import { appNavigation, navigationRegistry } from '../../app/registry.ts';

test('资产中心作为主导航子树消费统一导航模型：Console 与 topnav 共用同一棵树与解析结果，页面不再自绘侧栏', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-nav-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const registry = navigationRegistry(ctx);
    assert.deepEqual(registry.diagnostics, []);
    const view = appNavigation(ctx, { routeId: 'assets.catalog', params: { asset: 'console', story: 'overview' } });
    assert.equal(view.root.mode, 'global');
    assert.ok(view.sections[0]!.items.some((node) => node.id === 'nav.workbench'), '主导航保留常规业务入口');
    assert.ok(view.sections[0]!.items.some((node) => node.id === 'nav.assets'), '资产中心挂在主导航而不是独立局部导航');
    assert.deepEqual(view.breadcrumb.map((item) => item.labelKey), ['资产中心', '布局', '顶栏 + 页签 + 侧栏 + 内容 + 底栏', '五区布局总览']);

    const consoleHtml = await renderShellDocument(ctx, { layoutId: 'console', routeId: 'assets.catalog', params: { asset: 'console', story: 'overview' } });
    assert.equal(consoleHtml.includes('data-nav-context'), false, '主导航未被局部导航替换');
    assert.ok(consoleHtml.includes('data-group="nav.assets"'), 'Console 侧栏直接呈现资产中心子树');
    assert.equal(consoleHtml.includes('<nav class="tn-breadcrumb"'), false, '全局主导航已有侧栏与标签页定位，内容区不再重复显示面包屑');
    assert.ok(/data-nav="assets\.story\.console\.overview"[^>]*aria-current="page"/.test(consoleHtml), '当前故事在局部导航中激活');
    assert.ok(consoleHtml.includes('布局') && consoleHtml.includes('顶栏 + 页签 + 侧栏 + 内容 + 底栏') && consoleHtml.includes('五区布局总览'), '侧栏从「布局」展开到形态与故事，不再有并行的「应用外壳」分类');
    assert.equal(consoleHtml.includes('aw-side'), false, '页面不得再自绘侧栏');
    assert.equal(consoleHtml.includes('aw-tree'), false, '页面不得再自绘导航树');
    assert.ok(consoleHtml.includes('data-nav="nav.workbench"'), '主导航常规入口保持可见');

    const topnavHtml = await renderShellDocument(ctx, { layoutId: 'topnav', routeId: 'assets.catalog', params: { asset: 'console', story: 'overview' } });
    assert.equal(topnavHtml.includes('data-local-nav-trigger'), false, 'topnav 不替换为局部根菜单');
    assert.equal(topnavHtml.includes('tn-drawer-context'), false, 'topnav 抽屉不显示局部根上下文');
    assert.equal(topnavHtml.includes('<nav class="tn-breadcrumb"'), false, '全局主导航下 topnav 内容区不再重复显示面包屑');
    assert.ok(/data-nav="assets\.story\.console\.overview"[^>]*aria-current="page"/.test(topnavHtml), 'topnav 当前故事同样激活');
    assert.ok(topnavHtml.includes('href="/assets/catalog/?asset=console&amp;story=overview"'), '导航链接带稳定参数');
    assert.equal(topnavHtml.includes('aw-side'), false);

    const fragment = await renderNavigationUpdate(ctx, 'topnav', 'assets.catalog', { asset: 'console', story: 'mobile-drawer', ends: 'all', theme: 'dark' });
    assert.equal(fragment.local, false);
    assert.ok(fragment.primaryHtml.includes('assets.story.console.mobile'));
    assert.equal((fragment.primaryHtml.match(/class="[^"]*\b(?:kw-nav-row|kw-menu-item)\b[^"]*\bis-active\b/g) ?? []).length, 1, '局部/主导航树一次只选中一个导航项');
    assert.equal(fragment.drawerHtml.includes('tn-drawer-context'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('统一应用 HTTP 导航接口：页面切换返回导航片段，深链参数与多余上下文参数均稳定匹配', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-nav-http-')));
  const handle = createAppServer({ workspace: path.join(dir, 'no-ws'), port: 0 });
  await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
  const address = handle.server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const base = `http://127.0.0.1:${port}`;
  try {
    const page = await (await fetch(base + '/api/page?route=assets.catalog&asset=console&story=overview&theme=dark&layout=console')).json() as {
      route: string;
      html: string;
      navigation: { primaryHtml: string; breadcrumbHtml: string; local: boolean };
    };
    assert.equal(page.route, 'assets.catalog');
    assert.equal(page.navigation.local, false);
    assert.equal(page.navigation.primaryHtml.includes('data-nav-context'), false);
    assert.ok(/data-nav="assets\.story\.console\.overview"[^>]*aria-current="page"/.test(page.navigation.primaryHtml));
    assert.equal(page.navigation.breadcrumbHtml, '', '全局主导航不输出内容区面包屑');
    assert.equal(page.html.includes('aw-side'), false);

    const nav = await (await fetch(base + '/api/navigation?route=assets.catalog&asset=topnav&story=mobile-drawer&layout=topnav')).json() as {
      primaryHtml: string;
      drawerHtml: string;
      breadcrumbHtml: string;
      local: boolean;
    };
    assert.equal(nav.local, false);
    assert.equal(nav.primaryHtml.includes('data-local-nav-trigger'), false);
    assert.ok(nav.primaryHtml.includes('assets.story.console.mobile'));

    const globalNav = await (await fetch(base + '/api/navigation?route=workbench.home&layout=console')).json() as { local: boolean; primaryHtml: string; breadcrumbHtml: string };
    assert.equal(globalNav.local, false);
    assert.equal(globalNav.primaryHtml.includes('data-nav-context'), false);
    assert.ok(/data-nav="nav\.workbench"[^>]*aria-current="page"/.test(globalNav.primaryHtml));
    assert.equal(globalNav.breadcrumbHtml, '', '主导航页面不输出内容区面包屑');
  } finally {
    await new Promise<void>((resolve) => { handle.server.close(() => resolve()); handle.server.closeAllConnections(); });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});