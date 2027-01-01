import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAppContext } from '../../app/context.ts';
import { createAppDocumentHost } from '../../app/host.ts';
import { appModules, appRegistry, configureAppModules } from '../../app/registry.ts';
import { KAIWU_MODULES } from '../../app/platform-modules.ts';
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
    const host = createAppDocumentHost(ctx, {
      // 宿主只认「外壳 → 它登记的算法档」这份清单：`?algorithm=` 的合法集合就是它。
      layouts: { 'region-5': ['standard', 'compact'], 'region-2': ['mui-drawer', 'jira'] },
    });

    const home = await host.resolve(new URL('http://localhost/'));
    assert.equal(home.kind, 'document');
    assert.equal(home.kind === 'document' && home.status, 200);
    assert.ok(home.kind === 'document' && home.html.startsWith('<!doctype html'), '命中路由必须出完整文档');

    const noSlash = await host.resolve(new URL('http://localhost/assets/catalog?asset=console'));
    assert.deepEqual(noSlash, { kind: 'redirect', status: 301, location: '/assets/catalog/?asset=console' });

    const missing = await host.resolve(new URL('http://localhost/no-such-route/'));
    assert.equal(missing.kind === 'document' && missing.status, 404, '未命中路由必须是 404，不能静默给 200 文档');

    const badLayout = await host.resolve(new URL('http://localhost/?layout=nope'));
    assert.equal(badLayout.kind === 'document' && badLayout.status, 400);
  });
});

test('算法档：默认档、指定档、不存在的档三种请求各走各的', async () => {
  await withTemp(async (dir) => {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-workspace'), cwd: dir });
    const host = createAppDocumentHost(ctx, { layouts: { 'region-5': ['standard', 'compact'] } });

    const standard = await host.resolve(new URL('http://localhost/?layout=region-5'));
    assert.equal(standard.kind === 'document' && standard.status, 200);
    const standardHtml = standard.kind === 'document' ? standard.html : '';
    assert.ok(standardHtml.includes('232px'), '默认档用外壳声明的 standard：侧栏 232');

    const compact = await host.resolve(new URL('http://localhost/?layout=region-5&algorithm=compact'));
    assert.equal(compact.kind === 'document' && compact.status, 200);
    const compactHtml = compact.kind === 'document' ? compact.html : '';
    assert.ok(compactHtml.includes('192px'), '指定 compact 档必须真的按 192 排，不能悄悄落回默认档');

    const unknown = await host.resolve(new URL('http://localhost/?layout=region-5&algorithm=nope'));
    assert.equal(unknown.kind === 'document' && unknown.status, 400, '没登记的算法档必须 400，不静默回默认');
    assert.ok(unknown.kind === 'document' && unknown.html.includes('可用算法'));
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
