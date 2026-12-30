import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_APP_RENDERER } from '../../renderers/index.ts';
import { loadAppContext } from '../../context.ts';
import { assetsCatalog } from '../../../modules/assets/page.ts';

function tabsGroupText(html: string, tabsKey: string): string {
  const start = html.indexOf(`data-kw-tabs="${tabsKey}"`);
  assert.ok(start >= 0, `应渲染 tabsKey=${tabsKey} 的标准页签组`);
  const rest = html.slice(start);
  const end = rest.indexOf('</div></div>');
  return rest.slice(0, end > 0 ? end : 2000);
}

test('资产总览行业标准层级：外壳（含区域）/槽位/模板/区块/组件/契约并列，主题移入画布工具条', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-ov-std-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const render = async (params: Record<string, string>): Promise<string> => {
      const data = await assetsCatalog.load(ctx, params);
      return DEFAULT_APP_RENDERER.render(assetsCatalog.view(data));
    };

    const html = await render({ view: 'overview' });
    assert.ok(html.includes('data-aw-ov-top="layout"'));
    assert.ok(html.includes('data-ov-sub-row'));
    assert.ok(!html.includes('kw-cdrop'));

    const topStart = html.indexOf('data-kw-tabs="ov-top"');
    const topEnd = html.indexOf('data-kw-tabs="ov-shell"');
    const topGroup = html.slice(topStart, topEnd);
    const labels = ['外壳', '槽位', '模板', '区块', '组件', '契约'];
    const positions = labels.map((label) => topGroup.indexOf(`>${label}<`));
    assert.ok(positions.every((pos) => pos >= 0), '6 个一级资产大类标签齐全');
    assert.ok(positions.every((pos, i) => i === 0 || pos > (positions[i - 1] ?? -1)), '一级顺序正确');
    assert.ok(!topGroup.includes('布局区域'), '布局区域不单独作一级按钮');
    assert.ok(!topGroup.includes('>主题<'), '主题不单独作一级按钮');

    assert.ok(tabsGroupText(html, 'ov-shell').includes('顶栏导航外壳'));
    assert.ok(tabsGroupText(html, 'ov-shell').includes('侧边导航外壳'));
    assert.ok(!html.includes('data-kw-tabs="ov-region-tab"'), '区域不再单独占一行胶囊');
    assert.ok(html.includes('data-ov-pick-region="side"') && html.includes('aw-ov-region-chips'), '右侧直接展示各分区槽位标签');
    const sideDetail = await render({ view: 'overview', region: 'side' });
    assert.ok(sideDetail.includes('data-ov-slot-item="primary-nav"') && sideDetail.includes('aw-ov-slot-detail-list'), '选中分区后右侧信息主体切换为槽位明细列表');
    assert.ok(!sideDetail.includes('data-ov-slot-item="tabs"'), '侧边分区明细只含本分区的槽位');
    assert.ok(tabsGroupText(html, 'ov-theme').includes('深色'), '画布工具条提供全局主题切换');

    const slotHtml = await render({ view: 'overview', facet: 'slot' });
    assert.ok(slotHtml.includes('data-aw-ov-top="slot"'));
    assert.ok(tabsGroupText(slotHtml, 'ov-item').includes('主导航'), '槽位一级展示槽位清单');

    const legacy = await render({ view: 'overview', facet: 'region' });
    assert.ok(legacy.includes('data-aw-ov-top="layout"'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
