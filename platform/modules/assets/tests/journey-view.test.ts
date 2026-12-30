import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadAppContext } from '../../../app/context.ts';
import { assetsCatalog } from '../page.ts';
import { assetNavigation } from '../index.ts';

test('D7a 资产中心路由：?view=journey 渲染 6 步开发主线；默认总览与原有深链参数完全不变', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-journey-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const data = assetsCatalog.load(ctx, { view: 'journey' });
    assert.equal(data.kind, 'journey');
    const html = renderToStaticMarkup(assetsCatalog.view(data));
    assert.ok(html.includes('data-aw-journey'));
    for (const id of ['appearance', 'skeleton', 'interaction-and-framework', 'data-and-backend', 'runtime-and-cloud', 'package-and-release']) {
      assert.ok(html.includes(`data-journey-stage="${id}"`), `缺少阶段 ${id}`);
    }
    assert.ok(html.includes('component=') && html.includes('theme-id='));

    assert.equal(assetsCatalog.load(ctx, {}).kind, 'overview');
    assert.equal(assetsCatalog.load(ctx, { view: 'overview' }).kind, 'overview');
    assert.equal(assetsCatalog.load(ctx, { component: 'button' }).kind, 'component');

    const items = assetNavigation(ctx)[0]!.items.find((n) => n.id === 'nav.assets')?.children ?? [];
    assert.ok(items.some((n) => n.id === 'assets.journey'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
