import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAppContext } from '../../app/context.ts';
import { createAppServer } from '../../app/server.ts';
import { renderNavigationUpdate, renderShellDocument } from '../../app/render.ts';
import { appNavigation, navigationRegistry } from '../../app/registry.ts';

test('资产中心成为局部导航真实消费者：Console 与 topnav 共用同一棵树与解析结果，页面不再自绘侧栏', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-nav-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const registry = navigationRegistry(ctx);
    assert.deepEqual(registry.diagnostics, []);
    const view = appNavigation(ctx, { routeId: 'assets.catalog', params: { asset: 'console', story: 'overview' } });
    assert.equal(view.root.mode, 'local');
    assert.deepEqual(view.breadcrumb.map((item) => item.labelKey), ['资产中心', '应用外壳', '驾驶舱 Shell', '五区布局总览']);

    const consoleHtml = renderShellDocument(ctx, { layoutId: 'console', routeId: 'assets.catalog', params: { asset: 'console', story: 'overview' } });
    assert.ok(consoleHtml.includes('data-nav-context'), 'Console 在侧栏顶部呈现局部导航返回与根标题');
    assert.ok(consoleHtml.includes('data-nav-breadcrumb'), 'Console 在内容区顶部呈现平台解析的面包屑');
    assert.ok(/data-nav="assets\.story\.console\.overview"[^>]*aria-current="page"/.test(consoleHtml), '当前故事在局部导航中激活');
    assert.ok(consoleHtml.includes('应用外壳') && consoleHtml.includes('驾驶舱 Shell') && consoleHtml.includes('五区布局总览'));
    assert.equal(consoleHtml.includes('aw-side'), false, '页面不得再自绘侧栏');
    assert.equal(consoleHtml.includes('aw-tree'), false, '页面不得再自绘导航树');
    assert.ok(consoleHtml.includes('href="#/workbench.home"'), '局部导航提供返回工作台入口');

    const topnavHtml = renderShellDocument(ctx, { layoutId: 'topnav', routeId: 'assets.catalog', params: { asset: 'console', story: 'overview' } });
    assert.ok(topnavHtml.includes('data-local-nav-trigger'), 'topnav 以局部导航根菜单承载同一棵树');
    assert.ok(topnavHtml.includes('tn-drawer-context'), 'topnav 手机抽屉提供局部导航返回与根标题');
    assert.ok(topnavHtml.includes('data-nav-breadcrumb') && topnavHtml.includes('五区布局总览'));
    assert.ok(/data-nav="assets\.story\.console\.overview"[^>]*aria-current="page"/.test(topnavHtml), 'topnav 当前故事同样激活');
    assert.ok(topnavHtml.includes('href="#/assets.catalog?asset=console&amp;story=overview"'), '导航链接带稳定参数');
    assert.equal(topnavHtml.includes('aw-side'), false);

    const fragment = renderNavigationUpdate(ctx, 'topnav', 'assets.catalog', { asset: 'console', story: 'mobile-drawer', ends: 'all', theme: 'dark' });
    assert.equal(fragment.local, true);
    assert.ok(fragment.primaryHtml.includes('assets.story.console.mobile'));
    assert.ok(fragment.drawerHtml.includes('tn-drawer-context'));
    assert.ok(fragment.breadcrumbHtml.includes('手机抽屉'));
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
    assert.equal(page.navigation.local, true);
    assert.ok(page.navigation.primaryHtml.includes('data-nav-context'));
    assert.ok(/data-nav="assets\.story\.console\.overview"[^>]*aria-current="page"/.test(page.navigation.primaryHtml));
    assert.ok(page.navigation.breadcrumbHtml.includes('五区布局总览'));
    assert.equal(page.html.includes('aw-side'), false);

    const nav = await (await fetch(base + '/api/navigation?route=assets.catalog&asset=topnav&story=mobile-drawer&layout=topnav')).json() as {
      primaryHtml: string;
      drawerHtml: string;
      breadcrumbHtml: string;
      local: boolean;
    };
    assert.equal(nav.local, true);
    assert.ok(nav.primaryHtml.includes('data-local-nav-trigger'));
    assert.ok(nav.drawerHtml.includes('tn-drawer-context'));
    assert.ok(nav.breadcrumbHtml.includes('手机抽屉'));

    const globalNav = await (await fetch(base + '/api/navigation?route=workbench.home&layout=console')).json() as { local: boolean; primaryHtml: string; breadcrumbHtml: string };
    assert.equal(globalNav.local, false);
    assert.equal(globalNav.primaryHtml.includes('data-nav-context'), false);
    assert.ok(/data-nav="nav\.workbench"[^>]*aria-current="page"/.test(globalNav.primaryHtml));
    assert.equal(globalNav.breadcrumbHtml, '');
  } finally {
    await new Promise<void>((resolve) => handle.server.close(() => resolve()));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});