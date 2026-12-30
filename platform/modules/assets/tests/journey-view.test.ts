import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_APP_RENDERER } from '../../../app/renderers/index.ts';
import { loadAppContext } from '../../../app/context.ts';
import { assetsCatalog } from '../page.ts';
import { assetNavigation } from '../index.ts';

test('D7a 资产中心路由：?view=journey 渲染 6 步开发主线；默认总览与原有深链参数完全不变', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-journey-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const data = await assetsCatalog.load(ctx, { view: 'journey' });
    assert.equal(data.kind, 'journey');
    const html = await DEFAULT_APP_RENDERER.render(assetsCatalog.view(data));
    assert.ok(html.includes('data-aw-journey'));
    for (const id of ['appearance', 'skeleton', 'interaction-and-framework', 'data-and-backend', 'runtime-and-cloud', 'package-and-release']) {
      assert.ok(html.includes(`data-journey-stage="${id}"`), `缺少阶段 ${id}`);
    }
    assert.ok(html.includes('component=') && html.includes('theme-id='));

    assert.equal((await assetsCatalog.load(ctx, {})).kind, 'overview');
    assert.equal((await assetsCatalog.load(ctx, { view: 'overview' })).kind, 'overview');
    assert.equal((await assetsCatalog.load(ctx, { component: 'button' })).kind, 'component');

    const items = assetNavigation(ctx)[0]!.items.find((n) => n.id === 'nav.assets')?.children ?? [];
    // 入口收敛：左侧导航合并为一个「模型与配置」入口（assets.models），不再单列 assets.journey；?view=journey 深链保持可用
    const modelNav = items.find((n) => n.id === 'assets.models');
    assert.ok(modelNav && modelNav.labelKey === '模型与配置');
    assert.ok(!items.some((n) => n.id === 'assets.journey'));
    const modelsData = await assetsCatalog.load(ctx, { view: 'models' });
    const modelsHtml = await DEFAULT_APP_RENDERER.render(assetsCatalog.view(modelsData));
    assert.ok(modelsHtml.includes('view=journey'), '工作台内提供新手六步导览跳转链接');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
