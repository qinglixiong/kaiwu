import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_APP_RENDERER } from '../../renderers/index.ts';
import { loadAppContext } from '../../context.ts';
import { assetsCatalog } from '../../../modules/assets/page.ts';

function rowHtml(html: string, index: number): string {
  return html.match(new RegExp(`<div[^>]*data-aw-ov-row="${index}"[^>]*>`))?.[0] ?? '';
}

function tabsGroupText(html: string, tabsKey: string): string {
  const start = html.indexOf(`data-kw-tabs="${tabsKey}"`);
  assert.ok(start >= 0, `应渲染 tabsKey=${tabsKey} 的标准页签组`);
  const rest = html.slice(start);
  const end = rest.indexOf('</div></div>');
  return rest.slice(0, end > 0 ? end : 2000);
}

test('资产总览一级选项各自收拢：外壳/布局区域/槽位/主题/组件顺序与骨架子项联动', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-ov-skel-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const render = async (params: Record<string, string>): Promise<string> => {
      const data = await assetsCatalog.load(ctx, params);
      return DEFAULT_APP_RENDERER.render(assetsCatalog.view(data));
    };

    const html = await render({ view: 'overview' });
    assert.ok(html.includes('data-aw-ov-root'));
    assert.ok(html.includes('data-aw-ov-top="layout"'), '默认展开一级「外壳」分类');
    assert.ok(html.includes('data-ov-sub-row'), '第 2 行是各一级专属的子项面板');
    assert.ok(!rowHtml(html, 1).includes('hidden'), '默认外壳子项行可见');
    assert.ok(!html.includes('kw-cdrop'), '不再渲染旧级联下拉组件');

    // 第 1 行一级胶囊顺序：外壳 → 布局区域 → 槽位 → 主题 → 组件
    const topGroup = html.match(/data-kw-tabs="ov-top"[\s\S]*?data-kw-tabs="ov-shell"/)?.[0] ?? '';
    const order = ['外壳', '布局区域', '槽位', '主题', '组件'].map((label) => topGroup.indexOf(`>${label}<`));
    assert.ok(order.every((pos) => pos >= 0), '一级标签齐全');
    assert.ok(order.every((pos, i) => i === 0 || pos > (order[i - 1] ?? -1)), '一级顺序符合外壳/布局区域/槽位/主题/组件');

    // 外壳子项：各布局胶囊（有 2 套布局）
    const shellSub = tabsGroupText(html, 'ov-shell');
    assert.ok(shellSub.includes('Console 五区布局') && shellSub.includes('顶栏 + 内容区布局'), '外壳一级子项展示布局列表');
    assert.ok(html.includes('data-aw-ov-layer="shell"'), '外壳一级画布走骨架层');

    // 布局区域一级：子项为当前布局的区域胶囊
    const regionHtml = await render({ view: 'overview', facet: 'region' });
    assert.ok(regionHtml.includes('data-aw-ov-top="region"'));
    const regionSub = tabsGroupText(regionHtml, 'ov-region-tab');
    assert.ok(regionSub.includes('侧边分区') && regionSub.includes('顶栏带'), '布局区域子项含当前外壳的区域胶囊');

    // 主题一级：子项为主题模式胶囊，画布层为 theme
    const themeHtml = await render({ view: 'overview', facet: 'theme' });
    assert.ok(themeHtml.includes('data-aw-ov-layer="theme"'));
    assert.ok(tabsGroupText(themeHtml, 'ov-item').includes('浅色') || tabsGroupText(themeHtml, 'ov-item').includes('深色'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
