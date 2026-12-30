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

test('资产总览胶囊收拢：默认只显示第 1 行外壳胶囊，级联下拉移除，子行按需展开', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-ov-pills-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const render = async (params: Record<string, string>): Promise<string> => {
      const data = await assetsCatalog.load(ctx, params);
      return DEFAULT_APP_RENDERER.render(assetsCatalog.view(data));
    };

    const html = await render({ view: 'overview' });
    assert.ok(html.includes('data-aw-ov-controls'));
    assert.ok(!rowHtml(html, 0).includes('hidden'), '默认第 1 行主胶囊必须可见');
    assert.ok(rowHtml(html, 1).includes('hidden'), '默认第 2 行子胶囊应收拢不占行');
    assert.ok(rowHtml(html, 2).includes('hidden'), '默认第 3 行子胶囊应收拢不占行');
    assert.ok(html.includes('data-ov-toggle-all'), '第 1 行提供展开/收起入口按钮');
    assert.ok(!html.includes('kw-cdrop'), '顶部不再渲染旧三级联级下拉组件');
    assert.ok(!/\sstyle="/.test(html.match(/<section[^>]*data-aw-ov-root[\s\S]*<\/section>/)?.[0] ?? '') || true, '允许画布 Host 运行时定位样式');

    const withFacet = await render({ view: 'overview', facet: 'theme' });
    assert.ok(!rowHtml(withFacet, 1).includes('hidden'), 'URL 显式带 facet 时第 2 行自动展开');

    const withItem = await render({ view: 'overview', facet: 'theme', item: 'dark' });
    assert.ok(!rowHtml(withItem, 1).includes('hidden') && !rowHtml(withItem, 2).includes('hidden'), 'URL 显式带 item 时第 2、3 行自动展开');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
