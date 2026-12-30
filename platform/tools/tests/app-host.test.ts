import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAppContext } from '../../app/context.ts';
import { createAppDocumentHost } from '../../app/host.ts';
import { appModules, appRegistry, configureAppModules } from '../../app/registry.ts';
import { KAIWU_MODULES } from '../../app/platform-modules.ts';
import { LAYOUT_STYLESHEETS } from '../../app/assets.ts';
import { installPlatformPorts } from '../../../tooling/workspace/manager/adapters/platform.ts';
import type { KaiwuModule } from '../../app/types.ts';
import * as React from 'react';

installPlatformPorts();

async function withTemp(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-host-')));
  try {
    await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('宿主入口：命中出文档、缺尾斜杠 301、未命中 404、布局不可用 400', async () => {
  await withTemp(async (dir) => {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-workspace'), cwd: dir });
    const host = createAppDocumentHost(ctx, { layouts: LAYOUT_STYLESHEETS });

    const home = host.resolve(new URL('http://localhost/'));
    assert.equal(home.kind, 'document');
    assert.equal(home.kind === 'document' && home.status, 200);
    assert.ok(home.kind === 'document' && home.html.startsWith('<!doctype html'), '命中路由必须出完整文档');

    const noSlash = host.resolve(new URL('http://localhost/assets/catalog?asset=console'));
    assert.deepEqual(noSlash, { kind: 'redirect', status: 301, location: '/assets/catalog/?asset=console' });

    const missing = host.resolve(new URL('http://localhost/no-such-route/'));
    assert.equal(missing.kind === 'document' && missing.status, 404, '未命中路由必须是 404，不能静默给 200 文档');

    const badLayout = host.resolve(new URL('http://localhost/?layout=nope'));
    assert.equal(badLayout.kind === 'document' && badLayout.status, 400);
  });
});

test('应用清单可注入：路由表与清单同源，注入后不残留平台路由', async () => {
  assert.deepEqual(appModules().map((mod) => mod.registration.id), KAIWU_MODULES.map((mod) => mod.registration.id), '测试前置装配的应用清单就是控制台清单');
  const baseline = appRegistry().routes.size;
  assert.ok(baseline > 0);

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
        load: () => ({ greeting: '你好' }),
        view: (data) => React.createElement('h1', null, (data as { greeting: string }).greeting),
      },
    },
  };

  try {
    configureAppModules([productModule]);
    assert.deepEqual([...appRegistry().routes.keys()], ['product.home'], '注入清单后路由表只应含该应用的页面');
  } finally {
    configureAppModules(KAIWU_MODULES);
  }
  assert.equal(appRegistry().routes.size, baseline, '恢复清单后路由表必须回到控制台');
  assert.throws(() => configureAppModules([]), /应用清单不能为空/);
});

test('路由级 renderMode 优先于应用形态：csr 页不出首屏标记', async () => {
  const { createPageResolver, definePage } = await import('../../app/page-definition.ts');
  const resolver = createPageResolver(
    [
      definePage({ path: '/', load: () => ({ n: 1 }), view: (data: { n: number }) => `<p>${data.n}</p>`, title: '首页' }),
      definePage({ path: '/app', load: () => ({ n: 2 }), view: () => '<p>不该被服务端渲染</p>', title: '应用页', renderMode: 'csr' as const }),
    ],
    { render: (node) => String(node) },
  );
  const home = await resolver(new URL('/?x=1', 'https://example.com'));
  assert.equal(home?.markup, '<p>1</p>', '默认页按应用形态出标记');
  assert.equal(home?.renderMode, undefined, '未声明时不带路由级形态');
  const app = await resolver(new URL('/app', 'https://example.com'));
  assert.equal(app?.markup, '', 'csr 页服务端不出首屏标记，交给浏览器求值');
  assert.equal(app?.renderMode, 'csr');
  assert.equal(await resolver(new URL('/nope', 'https://example.com')), null, '未命中必须交给宿主 404');
});

test('平台数据接口：按路径取同一份 load 结果，未知路径 404', async () => {
  const { createServer } = await import('node:http');
  const { mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createProductAppHost } = await import('../../app/product-host.ts');
  const distDir = await mkdtemp(join(tmpdir(), 'kw-data-'));
  const resolver = async (url: URL) => (url.pathname === '/' ? { title: '首页', markup: '<main>ok</main>', data: { greeting: '你好', n: 1 } } : null);
  const server = createServer(createProductAppHost({ distDir, renderPage: resolver, pageResolver: resolver }));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  try {
    const ok = await fetch(`http://127.0.0.1:${port}/api/data?path=/`);
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { data: { greeting: '你好', n: 1 } });
    const missing = await fetch(`http://127.0.0.1:${port}/api/data?path=/nope`);
    assert.equal(missing.status, 404, '未知路径必须 404，不返回空数据充数');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('未命中给可读 404 页，文档不缓存、资源可短缓存', async () => {
  const { createServer } = await import('node:http');
  const { mkdtemp, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createProductAppHost } = await import('../../app/product-host.ts');
  const distDir = await mkdtemp(join(tmpdir(), 'kw-404-'));
  await writeFile(join(distDir, 'app.js'), 'console.log(1);', 'utf8');
  const resolver = async (url: URL) => (url.pathname === '/' ? { title: '首页', markup: '<main>ok</main>', data: {} } : null);
  const server = createServer(createProductAppHost({ distDir, renderPage: resolver, pageResolver: resolver }));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  try {
    const home = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(home.headers.get('cache-control'), 'no-cache', '文档必须不缓存');
    const missing = await fetch(`http://127.0.0.1:${port}/nope`);
    assert.equal(missing.status, 404);
    assert.match(missing.headers.get('content-type') ?? '', /text\/html/, '404 必须是可读页面，不是裸文本');
    assert.match(await missing.text(), /找不到页面/);
    const asset = await fetch(`http://127.0.0.1:${port}/app.js`);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('cache-control') ?? '', /max-age=3600/, '静态资源给短缓存');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
