/**
 * 布局维度接进页面：?view=layout 要真的画出矩阵，且外壳接线事实来自装配处而非视图自己读盘。
 * 这条测试同时守住上一批的坑：页面模块一旦自己去读文件，客户端入口会 500。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_APP_RENDERER } from '../../../app/renderers/index.ts';
import { loadAppContext } from '../../../app/context.ts';
import { assetsCatalog } from '../page.ts';

test('?view=layout 渲染布局矩阵：三套分区 × 各外壳三态，接线事实由装配处提供', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-layout-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    assert.ok(ctx.layoutCarriage, '装配处必须提供布局矩阵');
    assert.deepEqual([...ctx.layoutCarriage.shellIds].sort(), ['console', 'topnav'], '外壳清单来自绑定登记');

    const data = await assetsCatalog.load(ctx, { view: 'layout' });
    assert.equal(data.kind, 'layout');
    const html = await DEFAULT_APP_RENDERER.render(assetsCatalog.view(data));
    for (const marker of ['aw-layout-table', 'data-layout="split-detail"', 'data-layout="two-column"', '不退区']) {
      assert.ok(html.includes(marker), `矩阵页缺少 ${marker}`);
    }
    // 两套外壳的绑定都已消费轨道，矩阵里就不该再出现「待接线」——状态跟实现走，不跟历史走。
    assert.equal((html.match(/data-state="ready"/g) ?? []).length, 6, '三行 × 两套外壳都应为可装');
    assert.ok(!html.includes('data-state="contract-only"'), '两套都已接线，不该再有待接线格子');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
