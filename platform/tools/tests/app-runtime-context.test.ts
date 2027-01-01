import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { createAppDocumentHost } from '../../app/host.ts';
import { createAppContext } from '../../app/app-context.ts';
import { FORM_LAYOUT_STYLESHEETS } from '../../app/assets.ts';
import { appRegistry, configureAppModules } from '../../app/registry.ts';
import { KAIWU_MODULES, installConsoleModules } from '../../app/platform-modules.ts';
import type { KaiwuModule } from '../../app/types.ts';

installConsoleModules();

test('运行时上下文 + 自有清单：不经控制台数据源也能渲染外壳与页面', async () => {
  const productModule: KaiwuModule = {
    registration: {
      id: 'product',
      titleKey: '应用',
      slots: ['primary-nav', 'main'],
      routes: [{ id: 'product.home', path: '/', titleKey: '首页', iconId: 'home', tab: 'single' }],
      navigation: [
        {
          id: 'product',
          labelKey: '应用',
          role: 'primary',
          order: 10,
          items: [{ id: 'nav.product', kind: 'page', labelKey: '首页', iconId: 'home', order: 10, target: { routeId: 'product.home' } }],
        },
      ],
    },
    pages: {
      'product.home': {
        title: '首页',
        load: () => ({ greeting: '你好，产品' }),
        view: (data) => React.createElement('h1', null, (data as { greeting: string }).greeting),
      },
    },
  };
  try {
    configureAppModules([productModule]);
    const ctx = createAppContext({ renderMode: 'ssr', brand: { name: '示例产品' } });
    const host = createAppDocumentHost(ctx, { layouts: { console: FORM_LAYOUT_STYLESHEETS, topnav: FORM_LAYOUT_STYLESHEETS } });
    const outcome = await host.resolve(new URL('http://localhost/'));
    assert.equal(outcome.kind, 'document');
    const html = outcome.kind === 'document' ? outcome.html : '';
    assert.equal(outcome.kind === 'document' && outcome.status, 200);
    assert.ok(html.includes('你好，产品'), '页面视图必须来自注入模块的数据');
    assert.ok(html.includes('示例产品'), '外壳品牌必须来自运行时上下文，而不是平台品牌文件');
    assert.ok(!html.includes('资产中心'), '产品应用不应带出控制台的业务导航');
    assert.deepEqual([...appRegistry().routes.keys()], ['product.home']);
  } finally {
    configureAppModules(KAIWU_MODULES);
  }
});
