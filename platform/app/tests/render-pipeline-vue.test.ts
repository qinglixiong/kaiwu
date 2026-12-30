/**
 * 数学定律与唯一 Render Pipeline 的结构验证：
 * 1. 模型同源：`L(Model, Params, Theme)` 的布局模型装配在 React 与 Vue 之间完全一致（View = f 同输入）；
 * 2. 同一管线出 Vue 可用产物：`AppShape(framework='vue')` 的 SSR 文档、导航片段、页面片段与客户端包真实可跑；
 * 3. 异步 `load`：页面声明 `load` 返回 Promise 时，管线等待求值后再把数据交给 `view`。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { h } from 'vue';
import { loadAppContext } from '../context.ts';
import { configureAppModules, renderRoute } from '../registry.ts';
import { renderNavigationUpdate, renderShellDocument } from '../render.ts';
import { renderPageHtml } from '../page-html.ts';
import { resolveAppShape } from '../app-shapes/index.ts';
import { reactAppRenderer } from '../renderers/react/app-renderer.ts';
import { vueAppRenderer } from '../renderers/vue/app-renderer.ts';
import type { KaiwuModule } from '../types.ts';
import type { NavigationResolution, NavigationTarget } from '../../public/contracts/navigation/src/index.ts';

const vueModule: KaiwuModule = {
  registration: {
    id: 'vue-probe',
    titleKey: 'nav.vue-probe',
    slots: ['primary-nav', 'main'],
    routes: [{ id: 'workbench.home', path: '/', titleKey: 'page.vueProbe', iconId: 'home', tab: 'single' }],
    navigation: [
      {
        id: 'workspace',
        labelKey: '工作',
        role: 'primary',
        order: 10,
        items: [{ id: 'nav.vue-probe', kind: 'page', labelKey: 'Vue 验证页', iconId: 'box', order: 10, target: { routeId: 'workbench.home' } }],
      },
    ],
  },
  pages: {
    'workbench.home': {
      title: 'Vue 验证页',
      async load(_ctx, params) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return { greeting: `你好 Vue ${params?.name ?? 'world'}`, count: 3 };
      },
      view(data: { greeting: string; count: number }) {
        return h('section', { class: 'vue-probe-card', 'data-count': String(data.count) }, [
          h('h2', { class: 'vue-probe-title' }, data.greeting),
        ]);
      },
    },
  },
};

configureAppModules([vueModule]);

test('数学定律·模型同源：同一 ShellModelInput 在 React 与 Vue 绑定下产出完全相同的布局模型', async () => {
  const ctx = await loadAppContext({ workspace: '/tmp/kaiwu-vue-model-test-no-ws', cwd: '/tmp' });
  const { appNavigation, appRegistry, bottomStatus } = await import('../registry.ts');
  const navView = appNavigation(ctx, { routeId: 'workbench.home' });
  const navHref = (t: NavigationTarget) => `/${t.routeId.split('.').join('/')}`;
  const input = {
    brand: ctx.projection.brand,
    workspaceName: '本地',
    projectCount: 0,
    nav: navView,
    hrefFor: navHref,
    routeHref: '/',
    routeId: 'workbench.home',
    routeIconId: 'home',
    pageTitle: 'Vue 验证页',
    pageNode: null,
    summaryItems: bottomStatus(ctx).items.map((item) => ({ level: item.level, stale: item.stale, iconId: item.iconId, label: item.label, detail: item.detail })),
  };
  for (const layoutId of ['console', 'topnav']) {
    const reactModel = reactAppRenderer.layout(layoutId).shellModel(input);
    const vueModelOut = vueAppRenderer.layout(layoutId).shellModel(input);
    assert.deepEqual(vueModelOut, reactModel, `${layoutId} 模型装配不得随框架分叉`);
    const reactNav = reactAppRenderer.layout(layoutId).navigationModel(navView as NavigationResolution, navHref);
    const vueNav = vueAppRenderer.layout(layoutId).navigationModel(navView as NavigationResolution, navHref);
    assert.deepEqual(vueNav, reactNav, `${layoutId} 导航模型不得随框架分叉`);
  }
  assert.ok(appRegistry().routes.has('workbench.home'));
});

test('Render Pipeline + Vue 绑定：ssr 下 console 与 topnav 产出真实 Vue 首屏文档（含异步 load 数据）', async () => {
  const ctx = await loadAppContext({ framework: 'vue', renderMode: 'ssr', workspace: '/tmp/kaiwu-vue-ssr-no-ws', cwd: '/tmp' });
  assert.equal(ctx.renderer?.framework, 'vue');
  for (const layoutId of ['console', 'topnav']) {
    const html = await renderShellDocument(ctx, { routeId: 'workbench.home', layoutId });
    assert.match(html, /<!doctype html>/);
    assert.ok(html.includes('id="shell"'), `${layoutId} 应有壳根节点`);
    assert.ok(html.includes('class="vue-probe-card"'), `${layoutId} 首屏应包含 Vue SSR 页面节点`);
    assert.ok(html.includes('<h2 class="vue-probe-title">你好 Vue world</h2>'), `${layoutId} 应渲染 await load() 之后的标题数据`);
    assert.ok(html.includes('window.__KAIWU_APP__ = '), `${layoutId} 应内联客户端水合载荷`);
    if (layoutId === 'topnav') assert.ok(html.includes('data-shell-layout="topnav"'));
  }
});

test('Render Pipeline + Vue 绑定：导航片段与页面片段由 Vue 渲染器输出', async () => {
  const ctx = await loadAppContext({ framework: 'vue', workspace: '/tmp/kaiwu-vue-nav-no-ws', cwd: '/tmp' });
  const consoleNav = await renderNavigationUpdate(ctx, 'console', 'workbench.home', undefined);
  assert.ok(consoleNav.primaryHtml.includes('kw-nav'), consoleNav.primaryHtml.slice(0, 200));
  assert.equal(consoleNav.navSections !== undefined, true);

  const topnavNav = await renderNavigationUpdate(ctx, 'topnav', 'workbench.home', undefined);
  assert.ok(topnavNav.primaryHtml.includes('tn-nav') || topnavNav.primaryHtml.includes('kw-nav-row'), topnavNav.primaryHtml.slice(0, 200));
  assert.ok(topnavNav.drawerHtml.includes('tn-drawer'), 'topnav 抽屉导航片段应由 Vue 绑定产出');

  const page = await renderRoute(ctx, 'workbench.home', { name: '管线' });
  assert.equal(page.title, 'Vue 验证页');
  const html = await renderPageHtml(ctx, page);
  assert.equal(html.includes('<h2 class="vue-probe-title">你好 Vue 管线</h2>'), true, html);
});

test('AppShape 多组合：Vue 的 ssr / csr / static 全部 available，csr 首屏不出页面内容但带客户端载荷', async () => {
  for (const renderMode of ['ssr', 'csr', 'static'] as const) {
    const shape = resolveAppShape(renderMode, 'vue');
    assert.equal(shape.renderer.framework, 'vue');
    assert.equal(shape.client.framework, 'vue');
    assert.equal(shape.renderer.status, 'available');
    assert.equal(shape.client.status, 'available');
  }
  const ctx = await loadAppContext({ framework: 'vue', renderMode: 'csr', workspace: '/tmp/kaiwu-vue-csr-no-ws', cwd: '/tmp' });
  const html = await renderShellDocument(ctx, { routeId: 'workbench.home', layoutId: 'console' });
  assert.ok(!html.includes('vue-probe-card'), 'csr 首屏不输出服务端页面内容');
  assert.ok(html.includes('window.__KAIWU_APP__ = '), 'csr 首屏仍需壳水合载荷');
});

test('Vue 客户端薄绑定可通过 esbuild 打成浏览器 IIFE 包（含 Vue 运行时且不含 react-dom）', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-vue-client-'));
  try {
    const outfile = path.join(dir, 'client.vue.js');
    const { buildAppClient } = await import('../../tools/build-app-client.ts');
    const repoRoot = path.resolve(import.meta.dirname, '../../..');
    const result = await buildAppClient({ repoRoot, entry: vueAppRenderer.clientEntry, outfile });
    assert.ok(result.bytes > 50_000, `Vue 客户端包体积应包含 Vue 运行时，实际 ${result.bytes}`);
    const code = fs.readFileSync(outfile, 'utf8');
    assert.ok(!code.includes('react-dom/client'), '纯 Vue 客户端包不应打入 react-dom/client');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
